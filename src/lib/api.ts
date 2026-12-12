import "server-only";
import { NextResponse } from "next/server";
import { CoinGeckoError } from "./coingecko";
import { JupiterError } from "./jupiter";
import { isSolanaAddress } from "./solana";

export function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

/** Read a required Solana address query param, or return a 400 response. */
export function addressParam(url: string, name: string): string | NextResponse {
  const value = new URL(url).searchParams.get(name)?.trim() ?? "";
  if (!isSolanaAddress(value)) return badRequest(`"${name}" must be a Solana address`);
  return value;
}

export async function handle<T>(work: () => Promise<T>) {
  try {
    return NextResponse.json(await work());
  } catch (err) {
    if (err instanceof CoinGeckoError) {
      const status = err.status === 429 ? 429 : err.status === 404 ? 404 : 502;
      return NextResponse.json({ error: err.message }, { status });
    }
    if (err instanceof JupiterError) {
      const status = err.status === 429 ? 429 : err.status === 400 ? 400 : 502;
      return NextResponse.json({ error: err.message }, { status });
    }
    const message = err instanceof Error ? err.message : "Unexpected error";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
