import { addressParam, handle } from "@/lib/api";
import { getPricedHoldings } from "@/lib/holdings";

export async function GET(request: Request) {
  const owner = addressParam(request.url, "owner");
  if (typeof owner !== "string") return owner;
  return handle(async () => ({ owner, holdings: await getPricedHoldings(owner) }));
}
