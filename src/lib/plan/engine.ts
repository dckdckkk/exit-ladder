import { num } from "../num";
import type { Flag, MarketInput, Plan, PlanInput, PoolInput, Tranche } from "./types";

/** Hard limits that keep the plan sane. */
export const LIMITS = {
  /** Aim for tranches no bigger than this share of the average hourly sell volume (soft: only within the window). */
  volumeShare: 0.1,
  /** Never split into tranches smaller than this, in USD (network fees and effort aren't worth it). */
  minTrancheUsd: 100,
  /** At most this many tranches per hour (15 minutes apart). */
  maxPerHour: 4,
  /** Pools with no trade in 24h are ignored. */
  minTx24h: 1,
  lowLiquidityUsd: 50_000,
  youngPoolDays: 7,
  staleTradeHours: 1,
  concentratedHoldersPct: 50,
  lowLockedPct: 50,
};

/** Concentrated-liquidity DEX ids, where the constant-product estimate is only a rough guide. */
const CLMM_DEX = /(clmm|whirlpool|dlmm|concentrated|orca)/i;

/** Constant-product price impact of selling `amount` into token-side liquidity `liquidity`, in percent. */
export function impactPct(amount: number, liquidity: number): number {
  if (amount <= 0) return 0;
  if (liquidity <= 0) return 100;
  return (amount / (liquidity + amount)) * 100;
}

/** Largest amount whose impact stays at or below `maxPct`. */
export function maxAmountForImpact(maxPct: number, liquidity: number): number {
  const m = Math.min(Math.max(maxPct, 0), 99.9) / 100;
  return (m * liquidity) / (1 - m);
}

function poolTokenSideUsd(p: PoolInput): number {
  const a = p.attributes;
  const composed = num(p.side === "base" ? a.base_token_liquidity_usd : a.quote_token_liquidity_usd);
  if (composed !== null) return composed;
  // Without composition data, assume a balanced pool: half the reserve is the token we sell.
  return (num(a.reserve_in_usd) ?? 0) / 2;
}

function poolTx24h(p: PoolInput): number {
  const t = p.attributes.transactions?.h24;
  return (t?.buys ?? 0) + (t?.sells ?? 0);
}

/** USD the market sells of this token per 24h in this pool (selling the token = the token's sell side). */
function poolSellVolume24h(p: PoolInput): number | null {
  const a = p.attributes;
  // For a base-side token, "sell volume" is people selling it. For a quote-side token it's the buy side of the pool.
  const v = num(p.side === "base" ? a.sell_volume_usd?.h24 : a.buy_volume_usd?.h24);
  if (v !== null) return v;
  const total = num(a.volume_usd?.h24);
  return total !== null ? total / 2 : null;
}

function hourlyVolatility(candles: MarketInput["candles"]): number | null {
  const closes = candles.map((c) => c[4]).filter((c) => c > 0);
  if (closes.length < 12) return null;
  const rets: number[] = [];
  for (let i = 1; i < closes.length; i++) rets.push(Math.log(closes[i] / closes[i - 1]));
  const mean = rets.reduce((s, r) => s + r, 0) / rets.length;
  const variance = rets.reduce((s, r) => s + (r - mean) ** 2, 0) / (rets.length - 1);
  return Math.sqrt(variance);
}

function volumeProfile(candles: MarketInput["candles"]) {
  const sums = new Array(24).fill(0);
  const counts = new Array(24).fill(0);
  for (const c of candles) {
    const h = new Date(c[0] * 1000).getUTCHours();
    sums[h] += c[5] || 0;
    counts[h] += 1;
  }
  return sums.map((s, h) => ({ hourUtc: h, avgVolumeUsd: counts[h] ? s / counts[h] : 0 }));
}

/**
 * Pick tranche times inside the window, favouring the hours that usually trade the most.
 * Returns unix seconds, ascending.
 */
export function scheduleTranches(
  n: number,
  nowSec: number,
  maxHours: number,
  profile: { hourUtc: number; avgVolumeUsd: number }[],
): number[] {
  if (n <= 0) return [];
  if (n === 1) return [nowSec];
  const hours = Math.max(1, Math.floor(maxHours));
  const startHour = Math.floor(nowSec / 3600) * 3600 + 3600; // next full hour, strictly after now
  // Candidate hour slots: the current moment first, then each full hour in the window.
  const slots = [nowSec, ...Array.from({ length: hours - 1 }, (_, i) => startHour + i * 3600)];
  const score = (t: number) => profile[new Date(t * 1000).getUTCHours()]?.avgVolumeUsd ?? 0;

  const perHour = Math.min(LIMITS.maxPerHour, Math.ceil(n / slots.length));
  const neededSlots = Math.ceil(n / perHour);
  // Always start now (slot 0), then take the busiest hours.
  const rest = slots
    .slice(1)
    .map((t, i) => ({ t, s: score(t), i }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, neededSlots - 1)
    .map((x) => x.t);
  const chosen = [nowSec, ...rest].sort((a, b) => a - b);

  const times: number[] = [];
  for (const t of chosen) {
    for (let k = 0; k < perHour && times.length < n; k++) times.push(t + k * 15 * 60);
  }
  const sorted = times.slice(0, n).sort((a, b) => a - b);
  // Keep every sell at least 15 minutes after the one before (the first slot is "now", not on the hour).
  for (let i = 1; i < sorted.length; i++) sorted[i] = Math.max(sorted[i], sorted[i - 1] + 15 * 60);
  return sorted;
}

export function buildPlan(input: PlanInput, market: MarketInput): Plan {
  const price = market.priceUsd;
  if (!(price > 0)) throw new Error("No price for this token");
  if (!(input.amount > 0)) throw new Error("Amount must be greater than zero");

  const sources: Record<string, string> = {
    priceUsd: "CoinGecko onchain token price (USD)",
    liquidity: "CoinGecko pools: base/quote_token_liquidity_usd (composition), or reserve_in_usd ÷ 2 when composition is missing",
    sellVolume: "CoinGecko pools: sell_volume_usd.h24 (buy_volume_usd.h24 when the token is the quote side), or volume_usd.h24 ÷ 2",
    volumeProfile: "CoinGecko pool OHLCV, hourly, last 7 days: volume by UTC hour",
    volatility: "CoinGecko pool OHLCV, hourly closes: standard deviation of log returns",
    flags: "CoinGecko pools (reserve, locked_liquidity_percentage, pool_created_at, transactions) and token info (mint/freeze authority, top-10 holders)",
  };

  // 1. Effective token-side liquidity from pools that actually trade.
  const active = market.pools.filter((p) => poolTx24h(p) >= LIMITS.minTx24h);
  const poolRows = active.map((p) => ({
    address: p.address,
    name: p.name,
    dex: p.dex,
    tokenSideUsd: poolTokenSideUsd(p),
    reserveUsd: num(p.attributes.reserve_in_usd) ?? 0,
    volume24hUsd: num(p.attributes.volume_usd?.h24) ?? 0,
    concentrated: CLMM_DEX.test(p.dex),
  }));
  const tokenSideUsd = poolRows.reduce((s, p) => s + p.tokenSideUsd, 0);
  const L = tokenSideUsd / price; // token units

  // 2. Dump everything now.
  const A = input.amount;
  const saleValueUsd = A * price;
  const dumpImpact = impactPct(A, L);
  const dumpLoss = saleValueUsd * (dumpImpact / 100);

  // 3. Size limits.
  const impactCap = maxAmountForImpact(input.maxImpactPct, L);
  const sellVolumes = active.map(poolSellVolume24h).filter((v): v is number => v !== null);
  let hourlySellUsd: number | null = sellVolumes.length ? sellVolumes.reduce((s, v) => s + v, 0) / 24 : null;
  if (hourlySellUsd === null && market.candles.length) {
    const avgHourVol = market.candles.reduce((s, c) => s + (c[5] || 0), 0) / market.candles.length;
    hourlySellUsd = avgHourVol / 2;
  }
  const volumeCap = hourlySellUsd !== null && hourlySellUsd > 0 ? (LIMITS.volumeShare * hourlySellUsd) / price : Infinity;

  // 4. Count and schedule. The impact limit is hard: it decides whether the sale fits the window.
  // The volume share is soft: it spreads the sale further, but only inside the window and never below the minimum tranche.
  const profile = volumeProfile(market.candles);
  const hours = Math.max(1, Math.floor(input.maxHours));
  const capacity = hours * LIMITS.maxPerHour;
  const nImpact = A <= impactCap ? 1 : impactCap > 0 ? Math.ceil(A / impactCap - 1e-9) : Infinity;
  const fitsWindow = nImpact <= capacity;
  let tradeoff: Plan["tradeoff"] = null;
  let n: number;
  let limitedBy: Plan["ladder"]["limitedBy"];
  if (!fitsWindow) {
    tradeoff = {
      hoursNeededAtMaxImpact: Number.isFinite(nImpact) ? Math.ceil(nImpact / LIMITS.maxPerHour) : Infinity,
      impactPctIfKeepWindow: impactPct(A / capacity, L),
    };
    n = capacity;
    limitedBy = "impact";
  } else if (nImpact === 1) {
    // Selling everything at once already stays inside the impact limit.
    n = 1;
    limitedBy = "whole-amount";
  } else {
    const nVolume = Number.isFinite(volumeCap) && volumeCap > 0 ? Math.ceil(A / volumeCap - 1e-9) : 1;
    const nMinSize = Math.max(1, Math.floor(saleValueUsd / LIMITS.minTrancheUsd));
    const nSoft = Math.min(nVolume, capacity, nMinSize);
    n = Math.max(nImpact, nSoft);
    limitedBy = n > nImpact ? "volume" : "impact";
  }
  const trancheAmount = A / n;
  const times = scheduleTranches(n, market.nowSec, hours, profile);

  const tranches: Tranche[] = times.map((atSec, i) => {
    const imp = impactPct(trancheAmount, L);
    const value = trancheAmount * price;
    return {
      index: i + 1,
      amount: trancheAmount,
      atSec,
      impactPct: imp,
      estLossUsd: value * (imp / 100),
      estOutputUsd: value * (1 - imp / 100),
    };
  });
  const ladderLoss = tranches.reduce((s, t) => s + t.estLossUsd, 0);
  const lastAt = tranches.at(-1)?.atSec ?? market.nowSec;
  const durationHours = Math.max(0, (lastAt - market.nowSec) / 3600);

  // 5. Price risk while waiting: each tranche is exposed for the time until it sells.
  const sigma = hourlyVolatility(market.candles);
  const oneSigmaUsd =
    sigma === null
      ? null
      : tranches.reduce((s, t) => s + t.amount * price * sigma * Math.sqrt(Math.max(0, (t.atSec - market.nowSec) / 3600)), 0);

  // 6. Red flags.
  const flags = buildFlags(input, market, { active, tokenSideUsd, saleValueUsd, poolRows });

  // Impact curve for the chart, from 0 to the whole amount.
  const impactCurve = Array.from({ length: 41 }, (_, i) => {
    const amount = (A * i) / 40;
    return { amount, impactPct: impactPct(amount, L) };
  });

  return {
    mint: input.mint,
    symbol: market.symbol,
    decimals: market.decimals,
    input,
    priceUsd: price,
    saleValueUsd,
    liquidity: { tokenSideUsd, tokenSideTokens: L, activePools: active.length, pools: poolRows },
    dumpAll: { impactPct: dumpImpact, lossUsd: dumpLoss, outputUsd: saleValueUsd - dumpLoss },
    ladder: {
      tranches,
      trancheAmount,
      limitedBy,
      avgImpactPct: saleValueUsd > 0 ? (ladderLoss / saleValueUsd) * 100 : 0,
      lossUsd: ladderLoss,
      outputUsd: saleValueUsd - ladderLoss,
      durationHours,
      fitsWindow,
    },
    savedUsd: Math.max(0, dumpLoss - ladderLoss),
    tradeoff,
    waitingRisk: { hourlyVolatilityPct: sigma === null ? null : sigma * 100, oneSigmaUsd },
    volumeProfile: profile,
    impactCurve,
    flags,
    assumptions: [
      "Price impact uses a constant-product model on the combined token-side liquidity of pools that traded in the last 24h. Concentrated-liquidity pools can behave differently, so every tranche is re-checked against a live Jupiter quote before you sell.",
      "Liquidity is assumed to recover between tranches (arbitrage and other traders refill the pools). Tranches are spaced at least 15 minutes apart.",
      `Your impact limit is the hard rule. Inside your time window the plan also tries to keep each tranche under ${LIMITS.volumeShare * 100}% of the average hourly sell volume, but never splits below $${LIMITS.minTrancheUsd} per tranche.`,
      "Waiting risk is one standard deviation of the hourly price move, scaled by the square root of the time each tranche waits. It can go either way.",
      "Estimates exclude swap fees and network fees.",
    ],
    sources,
  };
}

function buildFlags(
  input: PlanInput,
  market: MarketInput,
  ctx: { active: PoolInput[]; tokenSideUsd: number; saleValueUsd: number; poolRows: Plan["liquidity"]["pools"] },
): Flag[] {
  const flags: Flag[] = [];
  const totalReserve = ctx.poolRows.reduce((s, p) => s + p.reserveUsd, 0);
  const volume24h = ctx.poolRows.reduce((s, p) => s + p.volume24hUsd, 0);
  const top = [...ctx.active].sort((a, b) => (num(b.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0))[0];

  if (totalReserve < LIMITS.lowLiquidityUsd) {
    flags.push({
      id: "low-liquidity",
      severity: "high",
      title: "Very little liquidity",
      detail: `The active pools hold about $${Math.round(totalReserve).toLocaleString("en-US")} in total. Small sells already move the price.`,
    });
  }
  if (volume24h < ctx.saleValueUsd) {
    flags.push({
      id: "volume-below-sale",
      severity: "high",
      title: "You'd be selling more than a day's volume",
      detail: `24h volume is about $${Math.round(volume24h).toLocaleString("en-US")}, less than the $${Math.round(ctx.saleValueUsd).toLocaleString("en-US")} you want to sell.`,
    });
  }
  if (top) {
    const locked = num(top.attributes.locked_liquidity_percentage);
    if (locked === null) {
      flags.push({
        id: "liquidity-lock-unknown",
        severity: "low",
        title: "Liquidity lock unknown",
        detail: "CoinGecko has no lock data for the main pool, so liquidity could be pulled.",
      });
    } else if (locked < LIMITS.lowLockedPct) {
      flags.push({
        id: "liquidity-not-locked",
        severity: "medium",
        title: "Most liquidity isn't locked",
        detail: `Only ${locked.toFixed(0)}% of the main pool's liquidity is locked.`,
      });
    }
    const created = top.attributes.pool_created_at ? Date.parse(top.attributes.pool_created_at) / 1000 : null;
    if (created !== null && market.nowSec - created < LIMITS.youngPoolDays * 86400) {
      const days = Math.max(0, Math.floor((market.nowSec - created) / 86400));
      flags.push({
        id: "young-pool",
        severity: "medium",
        title: "New pool",
        detail: `The main pool is ${days === 0 ? "less than a day" : `${days} day${days === 1 ? "" : "s"}`} old, so its history is short.`,
      });
    }
    const tx1h = (top.attributes.transactions?.h1?.buys ?? 0) + (top.attributes.transactions?.h1?.sells ?? 0);
    if (top.attributes.transactions?.h1 && tx1h === 0) {
      flags.push({
        id: "stale-trading",
        severity: "medium",
        title: "No trades in the last hour",
        detail: "The main pool hasn't traded for an hour, so the current price may be stale.",
      });
    }
  }
  if (ctx.poolRows.some((p) => p.concentrated)) {
    flags.push({
      id: "concentrated-liquidity-pools",
      severity: "low",
      title: "Concentrated-liquidity pools",
      detail: "Some liquidity sits in concentrated pools, where real impact can differ from the estimate. The live quote shows the real number.",
    });
  }
  const info = market.info;
  const active = (v: string | null) => v !== null && v.toLowerCase() !== "no";
  if (info && active(info.mintAuthority)) {
    flags.push({
      id: "mint-authority",
      severity: "high",
      title: "New tokens can still be minted",
      detail: "The mint authority is still active, so supply can grow and push the price down.",
    });
  }
  if (info && active(info.freezeAuthority)) {
    flags.push({
      id: "freeze-authority",
      severity: "high",
      title: "Token accounts can be frozen",
      detail: "The freeze authority is still active, so the issuer could freeze holders' tokens.",
    });
  }
  if (info?.top10HoldersPct !== null && info?.top10HoldersPct !== undefined && info.top10HoldersPct > LIMITS.concentratedHoldersPct) {
    flags.push({
      id: "concentrated-holders",
      severity: "medium",
      title: "A few wallets hold most of the supply",
      detail: `The top 10 holders own ${info.top10HoldersPct.toFixed(0)}% of the supply. If they sell first, your exit gets worse.`,
    });
  }
  if (market.candles.length < 12) {
    flags.push({
      id: "no-price-history",
      severity: "low",
      title: "Little price history",
      detail: "There isn't enough hourly history to estimate waiting risk or the best hours to sell.",
    });
  }
  void input;
  const order = { high: 0, medium: 1, low: 2 };
  return flags.sort((a, b) => order[a.severity] - order[b.severity]);
}
