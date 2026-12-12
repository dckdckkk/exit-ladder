import { addressParam, handle } from "@/lib/api";
import { getPool } from "@/lib/coingecko";

export async function GET(request: Request) {
  const address = addressParam(request.url, "address");
  if (typeof address !== "string") return address;
  return handle(async () => ({ pool: await getPool(address) }));
}
