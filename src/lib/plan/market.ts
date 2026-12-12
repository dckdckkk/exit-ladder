import "server-only";
import { getPool, getPoolOhlcv, getTokenInfo, getTokenPools, getTokenPrices, getTokensData, num } from "../coingecko";
import type { MarketInput, PoolInput } from "./types";

/** Gather everything the plan engine reads, from CoinGecko. */
export async function loadMarket(mint: string): Promise<MarketInput> {
  const [pools, prices, tokens, info] = await Promise.all([
    getTokenPools(mint),
    getTokenPrices([mint]),
    getTokensData([mint]).catch(() => ({}) as Record<string, never>),
    getTokenInfo(mint).catch(() => null),
  ]);

  const poolInputs: PoolInput[] = pools
    .filter((p) => p.baseMint === mint || p.quoteMint === mint)
    .map((p) => ({
      address: p.address,
      name: p.name,
      dex: p.dex,
      side: p.baseMint === mint ? "base" : "quote",
      attributes: p.attributes,
    }));

  // The main pool is the biggest one that actually trades. Stale pools can show a large reserve with no trades,
  // and their price history is nearly empty.
  const traded = (p: PoolInput) => {
    const t = p.attributes.transactions?.h24;
    return (t?.buys ?? 0) + (t?.sells ?? 0) > 0;
  };
  const byReserve = [...poolInputs].sort(
    (a, b) => (num(b.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0),
  );
  const top = byReserve.find(traded) ?? byReserve[0];

  let candles: Awaited<ReturnType<typeof getPoolOhlcv>> = [];
  if (top) {
    // The pools list leaves out locked liquidity, the token-side split and buy/sell volume, so read the main pool on its own.
    const [detail, ohlcv] = await Promise.all([
      getPool(top.address).catch((err) => {
        console.warn("pool detail failed", top.address, String(err));
        return null;
      }),
      withRetry(() => getPoolOhlcv(top.address, { hours: 168, tokenMint: mint })).catch((err) => {
        console.warn("ohlcv failed", top.address, String(err));
        return [];
      }),
    ]);
    if (detail) top.attributes = { ...top.attributes, ...stripEmpty(detail.attributes) };
    candles = ohlcv;
  }

  const token = (tokens as Record<string, { symbol: string | null; priceUsd: number | null; decimals: number | null }>)[mint];
  const priceUsd = prices[mint] ?? token?.priceUsd ?? (top ? num(top.side === "base" ? top.attributes.base_token_price_usd : top.attributes.quote_token_price_usd) : null) ?? 0;

  return {
    symbol: token?.symbol ?? info?.symbol ?? null,
    decimals: token?.decimals ?? null,
    priceUsd,
    pools: poolInputs,
    candles,
    info: info
      ? {
          gtScore: info.gtScore,
          top10HoldersPct: info.top10HoldersPct,
          mintAuthority: info.mintAuthority,
          freezeAuthority: info.freezeAuthority,
        }
      : null,
    nowSec: Math.floor(Date.now() / 1000),
  };
}

async function withRetry<T>(load: () => Promise<T>, tries = 2): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await load();
    } catch (err) {
      last = err;
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw last;
}

/** Keep only fields that have a value, so the detail never blanks out what the list already had. */
function stripEmpty<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined)) as Partial<T>;
}
