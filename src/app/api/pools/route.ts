import { addressParam, handle } from "@/lib/api";
import { getTokenPools } from "@/lib/coingecko";

export async function GET(request: Request) {
  const mint = addressParam(request.url, "mint");
  if (typeof mint !== "string") return mint;
  return handle(async () => ({ mint, pools: await getTokenPools(mint) }));
}
