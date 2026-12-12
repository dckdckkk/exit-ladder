import "server-only";

/** Server-only configuration. Never import this from a client component. */
export const env = {
  coingeckoApiKey: process.env.COINGECKO_API_KEY?.trim() || "",
  jupiterApiKey: process.env.JUPITER_API_KEY?.trim() || "",
  solanaRpcUrl:
    process.env.SOLANA_RPC_URL?.trim() || "https://api.mainnet-beta.solana.com",
};
