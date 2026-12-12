import { addressParam, badRequest, handle } from "@/lib/api";
import { buildPlan } from "@/lib/plan/engine";
import { loadMarket } from "@/lib/plan/market";
import type { PlanInput } from "@/lib/plan/types";

/**
 * GET /api/plan?mint=<mint>&amount=<tokens>&maxImpact=<pct>&hours=<h>&output=USDC|SOL
 * Builds an exit plan from CoinGecko data. Read-only: nothing is traded.
 */
export async function GET(request: Request) {
  const mint = addressParam(request.url, "mint");
  if (typeof mint !== "string") return mint;
  const q = new URL(request.url).searchParams;

  const amount = Number(q.get("amount"));
  if (!Number.isFinite(amount) || amount <= 0) return badRequest('"amount" must be a positive number');
  const maxImpactPct = q.has("maxImpact") ? Number(q.get("maxImpact")) : 1.5;
  if (!Number.isFinite(maxImpactPct) || maxImpactPct <= 0 || maxImpactPct > 50) {
    return badRequest('"maxImpact" must be between 0 and 50 (percent)');
  }
  const maxHours = q.has("hours") ? Number(q.get("hours")) : 24;
  if (!Number.isFinite(maxHours) || maxHours < 1 || maxHours > 168) return badRequest('"hours" must be between 1 and 168');
  const output = (q.get("output") ?? "USDC").toUpperCase();
  if (output !== "USDC" && output !== "SOL") return badRequest('"output" must be USDC or SOL');

  const input: PlanInput = { mint, amount, maxImpactPct, maxHours, outputToken: output };
  return handle(async () => buildPlan(input, await loadMarket(mint)));
}
