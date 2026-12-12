import "server-only";
import { getPoolOhlcv, getTokenInfo, getTokenPools, getTokenPrices, getTokensData, num } from "../coingecko";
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

  const top = [...poolInputs].sort(
    (a, b) => (num(b.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0),
  )[0];
  const candles = top ? await getPoolOhlcv(top.address, { hours: 168, tokenMint: mint }).catch(() => []) : [];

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
