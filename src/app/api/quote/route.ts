import { addressParam, badRequest, handle } from "@/lib/api";
import { MINTS, getOrder } from "@/lib/jupiter";
import { isSolanaAddress } from "@/lib/solana";

/**
 * GET /api/quote?mint=<mint>&amount=<raw units>&output=USDC|SOL[&taker=<wallet>]
 * A live Jupiter quote. With a taker, it also returns an unsigned transaction for the wallet to sign.
 */
export async function GET(request: Request) {
  const mint = addressParam(request.url, "mint");
  if (typeof mint !== "string") return mint;
  const q = new URL(request.url).searchParams;
  const amount = q.get("amount") ?? "";
  if (!/^[1-9]\d{0,30}$/.test(amount)) return badRequest('"amount" must be a positive whole number of raw token units');
  const output = (q.get("output") ?? "USDC").toUpperCase();
  if (output !== "USDC" && output !== "SOL") return badRequest('"output" must be USDC or SOL');
  const taker = q.get("taker");
  if (taker && !isSolanaAddress(taker)) return badRequest('"taker" must be a Solana address');
  const outputMint = MINTS[output];
  if (outputMint === mint) return badRequest("You can't sell a token for itself");
  return handle(() => getOrder({ inputMint: mint, outputMint, amount, taker }));
}
