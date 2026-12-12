import { badRequest, handle } from "@/lib/api";
import { execute } from "@/lib/jupiter";

/**
 * POST /api/execute { signedTransaction, requestId, lastValidBlockHeight? }
 * Relays a transaction the user already signed in their wallet to Jupiter. The server holds no keys and signs nothing.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const signedTransaction = typeof body?.signedTransaction === "string" ? body.signedTransaction : "";
  const requestId = typeof body?.requestId === "string" ? body.requestId : "";
  const lastValidBlockHeight = typeof body?.lastValidBlockHeight === "string" ? body.lastValidBlockHeight : null;
  if (!signedTransaction || signedTransaction.length > 8000 || !/^[A-Za-z0-9+/=]+$/.test(signedTransaction)) {
    return badRequest('"signedTransaction" must be a base64 signed transaction');
  }
  if (!requestId || requestId.length > 200) return badRequest('"requestId" is required');
  return handle(() => execute({ signedTransaction, requestId, lastValidBlockHeight }));
}
