import type { Candle, PoolAttributes } from "../coingecko";

/** What the user asks for. */
export interface PlanInput {
  mint: string;
  /** Amount to sell, in token units (decimals applied). */
  amount: number;
  /** Max acceptable price impact per tranche, in percent (1.5 = 1.5%). */
  maxImpactPct: number;
  /** Max plan duration in hours. */
  maxHours: number;
  outputToken: "USDC" | "SOL";
}

/** A pool, reduced to what the engine needs. */
export interface PoolInput {
  address: string;
  name: string;
  dex: string;
  /** Which side of the pool the token being sold is on. */
  side: "base" | "quote";
  attributes: PoolAttributes;
}

/** Everything the engine reads. All of it comes from CoinGecko. */
export interface MarketInput {
  symbol: string | null;
  /** Token decimals, needed to turn tranche amounts into raw units for a swap. */
  decimals: number | null;
  /** Token price in USD. */
  priceUsd: number;
  pools: PoolInput[];
  /** Hourly candles of the top pool, priced in USD for the token being sold, ascending. */
  candles: Candle[];
  info: {
    gtScore: number | null;
    top10HoldersPct: number | null;
    mintAuthority: string | null;
    freezeAuthority: string | null;
  } | null;
  /** Current time, unix seconds (injected so tests are deterministic). */
  nowSec: number;
}

export type FlagSeverity = "high" | "medium" | "low";

export interface Flag {
  id:
    | "low-liquidity"
    | "volume-below-sale"
    | "liquidity-not-locked"
    | "liquidity-lock-unknown"
    | "mint-authority"
    | "freeze-authority"
    | "concentrated-holders"
    | "young-pool"
    | "stale-trading"
    | "concentrated-liquidity-pools"
    | "no-price-history";
  severity: FlagSeverity;
  title: string;
  detail: string;
}

export interface Tranche {
  index: number;
  /** Token units. */
  amount: number;
  /** Planned time, unix seconds. */
  atSec: number;
  /** Estimated price impact of this tranche alone, percent. */
  impactPct: number;
  /** Estimated USD received (before fees), at the current price minus impact. */
  estOutputUsd: number;
  /** Estimated USD lost to impact. */
  estLossUsd: number;
}

export interface Plan {
  mint: string;
  symbol: string | null;
  decimals: number | null;
  input: PlanInput;
  priceUsd: number;
  saleValueUsd: number;
  liquidity: {
    /** Token-side liquidity of the active pools, USD. */
    tokenSideUsd: number;
    /** Same, in token units. */
    tokenSideTokens: number;
    activePools: number;
    pools: { address: string; name: string; dex: string; tokenSideUsd: number; reserveUsd: number; volume24hUsd: number; concentrated: boolean }[];
  };
  dumpAll: { impactPct: number; lossUsd: number; outputUsd: number };
  ladder: {
    tranches: Tranche[];
    trancheAmount: number;
    /** What capped the tranche size. */
    limitedBy: "impact" | "volume" | "whole-amount";
    avgImpactPct: number;
    lossUsd: number;
    outputUsd: number;
    durationHours: number;
    fitsWindow: boolean;
  };
  savedUsd: number;
  /** Shown when the ladder doesn't fit in the chosen window. */
  tradeoff: { hoursNeededAtMaxImpact: number; impactPctIfKeepWindow: number } | null;
  waitingRisk: { hourlyVolatilityPct: number | null; oneSigmaUsd: number | null };
  /** Average hourly volume by UTC hour (0-23), USD, from the last 7 days. */
  volumeProfile: { hourUtc: number; avgVolumeUsd: number }[];
  /** Impact curve for charting: tranche size (tokens) → impact %. */
  impactCurve: { amount: number; impactPct: number }[];
  flags: Flag[];
  assumptions: string[];
  /** Where every number comes from. */
  sources: Record<string, string>;
}
