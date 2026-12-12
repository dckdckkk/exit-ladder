import "server-only";
import { getTokenHoldings } from "./solana";
import { getTokensData } from "./coingecko";

export interface Holding {
  mint: string;
  symbol: string | null;
  name: string | null;
  imageUrl: string | null;
  amount: number;
  rawAmount: string;
  decimals: number;
  priceUsd: number | null;
  valueUsd: number | null;
  /** Total liquidity across the token's pools, from CoinGecko. */
  totalReserveUsd: number | null;
}

/** Holdings for a wallet, priced with CoinGecko onchain data and sorted by USD value. */
export async function getPricedHoldings(owner: string): Promise<Holding[]> {
  const raw = await getTokenHoldings(owner);
  if (raw.length === 0) return [];

  // Price up to 200 mints; wallets with more than that are almost all dust.
  const mints = raw.map((h) => h.mint).slice(0, 200);
  const data = await getTokensData(mints).catch(() => ({}) as Awaited<ReturnType<typeof getTokensData>>);

  return raw
    .map((h) => {
      const d = data[h.mint];
      const priceUsd = d?.priceUsd ?? null;
      return {
        mint: h.mint,
        symbol: d?.symbol ?? null,
        name: d?.name ?? null,
        imageUrl: d?.imageUrl ?? null,
        amount: h.amount,
        rawAmount: h.rawAmount,
        decimals: h.decimals,
        priceUsd,
        valueUsd: priceUsd !== null ? priceUsd * h.amount : null,
        totalReserveUsd: d?.totalReserveUsd ?? null,
      };
    })
    .sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));
}
