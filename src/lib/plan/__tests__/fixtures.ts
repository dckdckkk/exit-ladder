import type { Candle, PoolAttributes } from "../../coingecko";
import type { MarketInput, PoolInput } from "../types";

export const NOW = Date.UTC(2026, 11, 12, 12, 0, 0) / 1000; // Dec 12 2026 12:00 UTC

export function attrs(over: Partial<PoolAttributes> & Record<string, unknown> = {}): PoolAttributes {
  return {
    base_token_price_usd: "1",
    quote_token_price_usd: "1",
    reserve_in_usd: "200000",
    pool_created_at: "2025-01-01T00:00:00Z",
    locked_liquidity_percentage: "100",
    price_change_percentage: { m5: "0", h1: "0", h6: "0", h24: "0" },
    transactions: {
      m5: { buys: 1, sells: 1, buyers: 1, sellers: 1 },
      h1: { buys: 10, sells: 10, buyers: 5, sellers: 5 },
      h6: { buys: 60, sells: 60, buyers: 20, sellers: 20 },
      h24: { buys: 240, sells: 240, buyers: 80, sellers: 80 },
    },
    volume_usd: { m5: "100", h1: "2000", h6: "12000", h24: "48000" },
    sell_volume_usd: { m5: "50", h1: "1000", h6: "6000", h24: "24000" },
    buy_volume_usd: { m5: "50", h1: "1000", h6: "6000", h24: "24000" },
    base_token_liquidity_usd: "100000",
    quote_token_liquidity_usd: "100000",
    ...over,
  } as unknown as PoolAttributes;
}

export function pool(over: Partial<PoolInput> = {}, a: Parameters<typeof attrs>[0] = {}): PoolInput {
  return { address: "Pool1111111111111111111111111111111111111111", name: "TKN / SOL", dex: "raydium", side: "base", attributes: attrs(a), ...over };
}

/** 168 hourly candles, price around $1, with more volume at 14:00-16:00 UTC. */
export function candles(hours = 168, price = 1): Candle[] {
  const start = NOW - hours * 3600;
  return Array.from({ length: hours }, (_, i) => {
    const ts = start + i * 3600;
    const h = new Date(ts * 1000).getUTCHours();
    const close = price * (1 + 0.01 * Math.sin(i));
    const vol = h >= 14 && h <= 16 ? 5000 : 1000;
    return [ts, close, close * 1.01, close * 0.99, close, vol] as Candle;
  });
}

export function market(over: Partial<MarketInput> = {}): MarketInput {
  return {
    symbol: "TKN",
    decimals: 6,
    priceUsd: 1,
    pools: [pool()],
    candles: candles(),
    info: { gtScore: 80, top10HoldersPct: 20, mintAuthority: "no", freezeAuthority: "no" },
    nowSec: NOW,
    ...over,
  };
}
