import { addressParam, badRequest, handle } from "@/lib/api";
import { getPoolOhlcv } from "@/lib/coingecko";
import { isSolanaAddress } from "@/lib/solana";

export async function GET(request: Request) {
  const address = addressParam(request.url, "pool");
  if (typeof address !== "string") return address;
  const token = new URL(request.url).searchParams.get("token") ?? "base";
  if (token !== "base" && token !== "quote" && !isSolanaAddress(token)) {
    return badRequest('"token" must be "base", "quote" or a mint address');
  }
  return handle(async () => ({ pool: address, candles: await getPoolOhlcv(address, { tokenMint: token }) }));
}
