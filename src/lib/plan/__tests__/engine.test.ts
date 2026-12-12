import { describe, expect, it } from "vitest";
import { buildPlan, impactPct, maxAmountForImpact, scheduleTranches } from "../engine";
import type { PlanInput } from "../types";
import { NOW, candles, market, pool } from "./fixtures";

const input = (over: Partial<PlanInput> = {}): PlanInput => ({
  mint: "TKNmint111111111111111111111111111111111111",
  amount: 1000,
  maxImpactPct: 1.5,
  maxHours: 24,
  outputToken: "USDC",
  ...over,
});

describe("impact math", () => {
  it("is zero for nothing and grows with size", () => {
    expect(impactPct(0, 100)).toBe(0);
    expect(impactPct(100, 100)).toBeCloseTo(50);
    expect(impactPct(10, 100)).toBeLessThan(impactPct(20, 100));
  });
  it("inverts cleanly", () => {
    const a = maxAmountForImpact(2, 1000);
    expect(impactPct(a, 1000)).toBeCloseTo(2, 6);
  });
});

describe("buildPlan", () => {
  it("tiny amount: one tranche, almost no impact, no savings", () => {
    const plan = buildPlan(input({ amount: 10 }), market());
    expect(plan.ladder.tranches).toHaveLength(1);
    expect(plan.ladder.limitedBy).toBe("whole-amount");
    expect(plan.dumpAll.impactPct).toBeLessThan(0.02);
    expect(plan.savedUsd).toBeCloseTo(0, 6);
    expect(plan.flags.find((f) => f.severity === "high")).toBeUndefined();
  });

  it("splits a larger sell and saves money versus dumping", () => {
    const plan = buildPlan(input({ amount: 20_000 }), market());
    expect(plan.ladder.tranches.length).toBeGreaterThan(1);
    expect(plan.ladder.lossUsd).toBeLessThan(plan.dumpAll.lossUsd);
    expect(plan.savedUsd).toBeGreaterThan(0);
    const total = plan.ladder.tranches.reduce((s, t) => s + t.amount, 0);
    expect(total).toBeCloseTo(20_000, 6);
    for (const t of plan.ladder.tranches) expect(t.impactPct).toBeLessThanOrEqual(1.5 + 1e-9);
  });

  it("sells in one go when that already stays inside the impact limit", () => {
    // 1000 tokens into 100k of liquidity is ~1% impact, under the 10% limit, even though it's above 10% of hourly volume.
    const plan = buildPlan(input({ amount: 1000, maxImpactPct: 10 }), market());
    expect(plan.ladder.tranches).toHaveLength(1);
    expect(plan.ladder.limitedBy).toBe("whole-amount");
    expect(plan.ladder.fitsWindow).toBe(true);
    expect(plan.tradeoff).toBeNull();
  });

  it("spreads further toward 10% of hourly volume, but only inside the window", () => {
    // Impact alone needs 2 tranches; volume would want 200, the 24h window allows 96.
    const plan = buildPlan(input({ amount: 20_000, maxImpactPct: 10 }), market());
    expect(plan.ladder.limitedBy).toBe("volume");
    expect(plan.ladder.tranches).toHaveLength(96);
    expect(plan.ladder.fitsWindow).toBe(true);
    expect(plan.tradeoff).toBeNull();
  });

  it("never splits below $100 a tranche", () => {
    // Almost no sell volume, so the volume share alone would make tiny tranches.
    const thin = pool({}, { sell_volume_usd: { m5: "0", h1: "1", h6: "6", h24: "24" } });
    const plan = buildPlan(input({ amount: 1500, maxImpactPct: 1 }), market({ pools: [thin] }));
    expect(plan.ladder.tranches).toHaveLength(15);
    expect(plan.ladder.trancheAmount * plan.priceUsd).toBeCloseTo(100, 6);
    expect(plan.ladder.fitsWindow).toBe(true);
  });

  it("amount larger than liquidity: flags it and offers a tradeoff when it won't fit", () => {
    const plan = buildPlan(input({ amount: 500_000, maxHours: 6 }), market());
    expect(plan.dumpAll.impactPct).toBeGreaterThan(80);
    expect(plan.ladder.fitsWindow).toBe(false);
    expect(plan.tradeoff).not.toBeNull();
    expect(plan.tradeoff!.hoursNeededAtMaxImpact).toBeGreaterThan(6);
    expect(plan.ladder.tranches).toHaveLength(6 * 4);
    expect(plan.flags.map((f) => f.id)).toContain("volume-below-sale");
  });

  it("missing OHLCV: still plans, no waiting risk, flags thin history", () => {
    const plan = buildPlan(input({ amount: 5000 }), market({ candles: [] }));
    expect(plan.ladder.tranches.length).toBeGreaterThan(0);
    expect(plan.waitingRisk.hourlyVolatilityPct).toBeNull();
    expect(plan.waitingRisk.oneSigmaUsd).toBeNull();
    expect(plan.flags.map((f) => f.id)).toContain("no-price-history");
  });

  it("single pool without composition: uses half the reserve", () => {
    const p = pool({}, { base_token_liquidity_usd: undefined, quote_token_liquidity_usd: undefined, reserve_in_usd: "80000" });
    const plan = buildPlan(input(), market({ pools: [p] }));
    expect(plan.liquidity.tokenSideUsd).toBeCloseTo(40_000);
    expect(plan.liquidity.activePools).toBe(1);
  });

  it("ignores pools with no trades in 24h and sums the rest", () => {
    const dead = pool(
      { address: "Dead111111111111111111111111111111111111111" },
      { transactions: { m5: { buys: 0, sells: 0, buyers: 0, sellers: 0 }, h1: { buys: 0, sells: 0, buyers: 0, sellers: 0 }, h6: { buys: 0, sells: 0, buyers: 0, sellers: 0 }, h24: { buys: 0, sells: 0, buyers: 0, sellers: 0 } } },
    );
    const second = pool({ address: "Pool2222222222222222222222222222222222222222", side: "quote" });
    const plan = buildPlan(input(), market({ pools: [pool(), dead, second] }));
    expect(plan.liquidity.activePools).toBe(2);
    expect(plan.liquidity.tokenSideUsd).toBeCloseTo(200_000);
  });

  it("raises red flags for risky tokens", () => {
    const risky = pool(
      {},
      {
        reserve_in_usd: "20000",
        base_token_liquidity_usd: "10000",
        locked_liquidity_percentage: "5",
        pool_created_at: new Date((NOW - 2 * 86400) * 1000).toISOString(),
      },
    );
    const plan = buildPlan(
      input({ amount: 100 }),
      market({ pools: [risky], info: { gtScore: 10, top10HoldersPct: 80, mintAuthority: "SomeAuth", freezeAuthority: "no" } }),
    );
    const ids = plan.flags.map((f) => f.id);
    expect(ids).toEqual(expect.arrayContaining(["low-liquidity", "liquidity-not-locked", "young-pool", "mint-authority", "concentrated-holders"]));
    expect(ids).not.toContain("freeze-authority");
    expect(plan.flags[0].severity).toBe("high");
  });

  it("every number has a source", () => {
    const plan = buildPlan(input(), market());
    for (const key of ["priceUsd", "liquidity", "sellVolume", "volumeProfile", "volatility", "flags"]) {
      expect(plan.sources[key]).toMatch(/CoinGecko/);
    }
  });

  it("rejects a token with no price", () => {
    expect(() => buildPlan(input(), market({ priceUsd: 0 }))).toThrow(/price/);
  });
});

describe("scheduleTranches", () => {
  const profile = Array.from({ length: 24 }, (_, h) => ({ hourUtc: h, avgVolumeUsd: h === 15 ? 9000 : h === 14 ? 8000 : 1000 }));

  it("starts now and prefers the busiest hours", () => {
    const times = scheduleTranches(3, NOW, 24, profile);
    expect(times[0]).toBe(NOW);
    const hours = times.slice(1).map((t) => new Date(t * 1000).getUTCHours());
    expect(hours).toEqual(expect.arrayContaining([14, 15]));
  });

  it("keeps 15 minutes between sells when now is just before the hour", () => {
    const now = NOW + 44 * 60; // 12:44
    const times = scheduleTranches(96, now, 24, profile);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(15 * 60);
  });

  it("keeps tranches at least 15 minutes apart and inside the window", () => {
    const times = scheduleTranches(40, NOW, 12, profile);
    expect(times).toHaveLength(40);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(15 * 60);
    expect(times.at(-1)! - NOW).toBeLessThan(12 * 3600);
  });

  it("waiting risk grows with time", () => {
    const plan = buildPlan(input({ amount: 20_000 }), market({ candles: candles() }));
    expect(plan.waitingRisk.oneSigmaUsd).toBeGreaterThan(0);
  });
});
