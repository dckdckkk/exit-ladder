import "server-only";
import { env } from "./env";
import { cached } from "./cache";

/**
 * Thin, typed CoinGecko client for the onchain (GeckoTerminal) endpoints we use.
 * Server-side only: the API key never reaches the browser.
 *
 * Docs: https://docs.coingecko.com/reference/endpoint-overview
 */

const NETWORK = "solana";
const PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const PUBLIC_BASE = "https://api.coingecko.com/api/v3";

export const TTL = {
  prices: 60_000,
  pools: 60_000,
  ohlcv: 10 * 60_000,
  info: 10 * 60_000,
};

export class CoinGeckoError extends Error {
  constructor(
    message: string,
    public status: number,
    public path: string,
  ) {
    super(message);
  }
}

function base() {
  return env.coingeckoApiKey ? PRO_BASE : PUBLIC_BASE;
}

/** Max addresses per multi-address call: 100 on paid plans, 30 keyless. */
export function maxAddressesPerCall() {
  return env.coingeckoApiKey ? 100 : 30;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function cgFetch<T>(path: string, attempt = 0): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (env.coingeckoApiKey) headers["x-cg-pro-api-key"] = env.coingeckoApiKey;

  const res = await fetch(`${base()}${path}`, { headers, cache: "no-store" });

  if (res.status === 429 && attempt < 3) {
    const retryAfter = Number(res.headers.get("retry-after"));
    await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt);
    return cgFetch<T>(path, attempt + 1);
  }
  if (!res.ok) {
    let detail = "";
    try {
      detail = (await res.text()).slice(0, 200);
    } catch {
      /* ignore */
    }
    throw new CoinGeckoError(`CoinGecko ${res.status} on ${path}${detail ? `: ${detail}` : ""}`, res.status, path);
  }
  return (await res.json()) as T;
}

/* ---------- Types (only the fields we use) ---------- */

type TimeframeMap<T> = Partial<Record<"m5" | "m15" | "m30" | "h1" | "h6" | "h24", T>>;

export interface PoolAttributes {
  address: string;
  name: string;
  pool_created_at: string | null;
  base_token_price_usd: string | null;
  quote_token_price_usd: string | null;
  reserve_in_usd: string | null;
  fdv_usd: string | null;
  market_cap_usd: string | null;
  locked_liquidity_percentage: string | null;
  pool_fee_percentage?: string | null;
  price_change_percentage: TimeframeMap<string>;
  transactions: TimeframeMap<{ buys: number; sells: number; buyers: number | null; sellers: number | null }>;
  volume_usd: TimeframeMap<string>;
  sell_volume_usd?: TimeframeMap<string>;
  buy_volume_usd?: TimeframeMap<string>;
  base_token_balance?: string | null;
  base_token_liquidity_usd?: string | null;
  quote_token_balance?: string | null;
  quote_token_liquidity_usd?: string | null;
}

interface Rel {
  data: { id: string; type: string } | null;
}

export interface PoolResource {
  id: string;
  type: "pool";
  attributes: PoolAttributes;
  relationships: { base_token: Rel; quote_token: Rel; dex: Rel };
}

export interface IncludedResource {
  id: string;
  type: string;
  attributes: Record<string, unknown>;
}

export interface Pool {
  address: string;
  name: string;
  dex: string;
  /** Mint of the base token, parsed from the relationship id (e.g. "solana_<mint>"). */
  baseMint: string | null;
  quoteMint: string | null;
  attributes: PoolAttributes;
}

export interface TokenInfo {
  address: string;
  name: string | null;
  symbol: string | null;
  imageUrl: string | null;
  gtScore: number | null;
  holdersCount: number | null;
  top10HoldersPct: number | null;
  mintAuthority: string | null;
  freezeAuthority: string | null;
}

export interface TokenData {
  address: string;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  imageUrl: string | null;
  priceUsd: number | null;
  totalReserveUsd: number | null;
  volume24hUsd: number | null;
}

/** One hourly candle: [timestampSec, open, high, low, close, volumeUsd]. Ascending by time. */
export type Candle = [number, number, number, number, number, number];

/* ---------- Helpers ---------- */

function stripNetwork(id: string | undefined | null): string | null {
  if (!id) return null;
  return id.startsWith(`${NETWORK}_`) ? id.slice(NETWORK.length + 1) : id;
}

export function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function toPool(p: PoolResource): Pool {
  return {
    address: p.attributes.address,
    name: p.attributes.name,
    dex: stripNetwork(p.relationships?.dex?.data?.id) ?? "unknown",
    baseMint: stripNetwork(p.relationships?.base_token?.data?.id),
    quoteMint: stripNetwork(p.relationships?.quote_token?.data?.id),
    attributes: p.attributes,
  };
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/* ---------- Endpoints ---------- */

/** Top pools for a token. GET /onchain/networks/solana/tokens/{mint}/pools */
export function getTokenPools(mint: string): Promise<Pool[]> {
  return cached(`pools:${mint}`, TTL.pools, async () => {
    const json = await cgFetch<{ data: PoolResource[] }>(
      `/onchain/networks/${NETWORK}/tokens/${mint}/pools?include=base_token,quote_token,dex&page=1`,
    );
    return (json.data ?? []).map(toPool);
  });
}

/** One pool with base/quote composition. GET /onchain/networks/solana/pools/{address} */
export function getPool(address: string): Promise<Pool> {
  return cached(`pool:${address}`, TTL.pools, async () => {
    const json = await cgFetch<{ data: PoolResource }>(
      `/onchain/networks/${NETWORK}/pools/${address}?include=base_token,quote_token,dex&include_composition=true&include_volume_breakdown=true`,
    );
    return toPool(json.data);
  });
}

/**
 * Hourly OHLCV for the last `hours` hours (max 1000), in USD, for the given token side of the pool.
 * GET /onchain/networks/solana/pools/{address}/ohlcv/hour
 * Returned ascending by time.
 */
export function getPoolOhlcv(address: string, opts: { hours?: number; tokenMint?: string } = {}): Promise<Candle[]> {
  const hours = Math.min(opts.hours ?? 168, 1000);
  const token = opts.tokenMint ?? "base";
  return cached(`ohlcv:${address}:${hours}:${token}`, TTL.ohlcv, async () => {
    const json = await cgFetch<{ data: { attributes: { ohlcv_list: number[][] } } }>(
      `/onchain/networks/${NETWORK}/pools/${address}/ohlcv/hour?aggregate=1&limit=${hours}&currency=usd&token=${token}&include_empty_intervals=true`,
    );
    const list = (json.data?.attributes?.ohlcv_list ?? []) as Candle[];
    return [...list].sort((a, b) => a[0] - b[0]);
  });
}

/** USD prices for many mints. GET /onchain/simple/networks/solana/token_price/{addresses} */
export async function getTokenPrices(mints: string[]): Promise<Record<string, number>> {
  const unique = [...new Set(mints)];
  const out: Record<string, number> = {};
  for (const group of chunk(unique, maxAddressesPerCall())) {
    const key = `prices:${group.join(",")}`;
    const prices = await cached(key, TTL.prices, async () => {
      const json = await cgFetch<{ data: { attributes: { token_prices: Record<string, string> } } }>(
        `/onchain/simple/networks/${NETWORK}/token_price/${group.join(",")}`,
      );
      return json.data?.attributes?.token_prices ?? {};
    });
    for (const [addr, p] of Object.entries(prices)) {
      const n = num(p);
      if (n !== null) out[addr] = n;
    }
  }
  return out;
}

/** Name, symbol, image, price and liquidity for many mints. GET /onchain/networks/solana/tokens/multi/{addresses} */
export async function getTokensData(mints: string[]): Promise<Record<string, TokenData>> {
  const unique = [...new Set(mints)];
  const out: Record<string, TokenData> = {};
  for (const group of chunk(unique, maxAddressesPerCall())) {
    const items = await cached(`tokens:${group.join(",")}`, TTL.prices, async () => {
      const json = await cgFetch<{ data: { attributes: Record<string, unknown> }[] }>(
        `/onchain/networks/${NETWORK}/tokens/multi/${group.join(",")}`,
      );
      return json.data ?? [];
    });
    for (const item of items) {
      const a = item.attributes;
      const address = String(a.address ?? "");
      if (!address) continue;
      out[address] = {
        address,
        name: (a.name as string) ?? null,
        symbol: (a.symbol as string) ?? null,
        decimals: num(a.decimals),
        imageUrl: (a.image_url as string) && a.image_url !== "missing.png" ? (a.image_url as string) : null,
        priceUsd: num(a.price_usd),
        totalReserveUsd: num(a.total_reserve_in_usd),
        volume24hUsd: num((a.volume_usd as Record<string, string> | undefined)?.h24),
      };
    }
  }
  return out;
}

/** Trust and holder data for a token. GET /onchain/networks/solana/tokens/{mint}/info */
export function getTokenInfo(mint: string): Promise<TokenInfo> {
  return cached(`info:${mint}`, TTL.info, async () => {
    const json = await cgFetch<{ data: { attributes: Record<string, unknown> } }>(
      `/onchain/networks/${NETWORK}/tokens/${mint}/info`,
    );
    const a = json.data?.attributes ?? {};
    const holders = a.holders as
      | { count?: number; distribution_percentage?: Record<string, string> }
      | undefined;
    return {
      address: mint,
      name: (a.name as string) ?? null,
      symbol: (a.symbol as string) ?? null,
      imageUrl: (a.image_url as string) ?? null,
      gtScore: num(a.gt_score),
      holdersCount: num(holders?.count),
      top10HoldersPct: num(holders?.distribution_percentage?.top_10),
      mintAuthority: (a.mint_authority as string) ?? null,
      freezeAuthority: (a.freeze_authority as string) ?? null,
    };
  });
}
