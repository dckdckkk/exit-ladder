/**
 * Calls every CoinGecko function once for a well-known Solana token and prints a summary,
 * so you can confirm your key reaches the onchain endpoints.
 * Run: npm run smoke   (reads COINGECKO_API_KEY from .env.local if present)
 */
import {
  getPool,
  getPoolOhlcv,
  getTokenInfo,
  getTokenPools,
  getTokenPrices,
  getTokensData,
} from "../src/lib/coingecko";

const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";

async function step<T>(label: string, fn: () => Promise<T>, show: (v: T) => string) {
  try {
    const v = await fn();
    console.log(`✓ ${label}: ${show(v)}`);
    return v;
  } catch (err) {
    console.log(`✗ ${label}: ${err instanceof Error ? err.message : err}`);
    return null;
  }
}

async function main() {
  console.log(
    process.env.COINGECKO_API_KEY ? "Using the Pro API key" : "No COINGECKO_API_KEY: using the public keyless API",
  );
  const pools = await step(
    "token pools",
    () => getTokenPools(JUP),
    (p) => `${p.length} pools; top: ${p[0]?.name} on ${p[0]?.dex}, liquidity $${Number(p[0]?.attributes.reserve_in_usd).toFixed(0)}`,
  );
  const top = pools?.[0];
  if (top) {
    await step(
      "pool with composition",
      () => getPool(top.address),
      (p) =>
        `base-side liquidity $${p.attributes.base_token_liquidity_usd ?? "n/a"}, 24h sell volume $${p.attributes.sell_volume_usd?.h24 ?? "n/a"}`,
    );
    await step(
      "hourly OHLCV (7 days)",
      () => getPoolOhlcv(top.address, { tokenMint: JUP }),
      (c) => `${c.length} candles, last close $${c.at(-1)?.[4]}`,
    );
  }
  await step("token prices", () => getTokenPrices([JUP]), (p) => `JUP $${p[JUP]}`);
  await step("tokens data (multi)", () => getTokensData([JUP]), (d) => `${d[JUP]?.symbol}, decimals ${d[JUP]?.decimals}`);
  await step(
    "token info",
    () => getTokenInfo(JUP),
    (i) => `gt_score ${i.gtScore}, top-10 holders ${i.top10HoldersPct}%, mint authority ${i.mintAuthority}`,
  );
}

main();
