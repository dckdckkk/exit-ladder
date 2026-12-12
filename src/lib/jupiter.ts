import "server-only";
import { env } from "./env";

/**
 * Jupiter Swap API v2 (https://developers.jup.ag/docs/api-reference/swap).
 * Works without a key at a low rate limit; set JUPITER_API_KEY for more.
 * The server only fetches quotes and relays transactions the user already signed in their wallet.
 */
const BASE = "https://api.jup.ag/swap/v2";

export const MINTS = {
  USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  SOL: "So11111111111111111111111111111111111111112",
} as const;

export class JupiterError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

function headers(json = false): Record<string, string> {
  const h: Record<string, string> = { accept: "application/json" };
  if (json) h["content-type"] = "application/json";
  if (env.jupiterApiKey) h["x-api-key"] = env.jupiterApiKey;
  return h;
}

export interface JupiterOrder {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  slippageBps: number;
  /** Percentage points: -0.1 means -0.1%. */
  priceImpact: number | null;
  inUsdValue: number | null;
  outUsdValue: number | null;
  router: string | null;
  transaction: string | null;
  requestId: string;
  lastValidBlockHeight: string | null;
  errorCode: number | null;
  errorMessage: string | null;
}

export async function getOrder(p: { inputMint: string; outputMint: string; amount: string; taker?: string | null }): Promise<JupiterOrder> {
  const q = new URLSearchParams({ inputMint: p.inputMint, outputMint: p.outputMint, amount: p.amount });
  if (p.taker) q.set("taker", p.taker);
  const res = await fetch(`${BASE}/order?${q}`, { headers: headers(), cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new JupiterError(`Jupiter ${res.status}: ${String(json.error ?? "order failed")}`, res.status);
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
  // priceImpactPct is the deprecated decimal ratio; use it only if priceImpact is missing.
  const legacy = n(json.priceImpactPct);
  return {
    inputMint: String(json.inputMint ?? p.inputMint),
    outputMint: String(json.outputMint ?? p.outputMint),
    inAmount: String(json.inAmount ?? p.amount),
    outAmount: String(json.outAmount ?? "0"),
    otherAmountThreshold: String(json.otherAmountThreshold ?? "0"),
    slippageBps: n(json.slippageBps) ?? 0,
    priceImpact: n(json.priceImpact) ?? (legacy !== null ? legacy * 100 : null),
    inUsdValue: n(json.inUsdValue),
    outUsdValue: n(json.outUsdValue),
    router: (json.router as string) ?? null,
    transaction: (json.transaction as string) || null,
    requestId: String(json.requestId ?? ""),
    lastValidBlockHeight: json.lastValidBlockHeight != null ? String(json.lastValidBlockHeight) : null,
    errorCode: n(json.errorCode),
    errorMessage: (json.errorMessage as string) ?? (json.error as string) ?? null,
  };
}

export interface JupiterExecuteResult {
  status: "Success" | "Failed";
  signature: string | null;
  error: string | null;
  code: number | null;
  totalInputAmount: string | null;
  totalOutputAmount: string | null;
}

/** Relay a transaction the user signed in their own wallet. */
export async function execute(p: { signedTransaction: string; requestId: string; lastValidBlockHeight?: string | null }): Promise<JupiterExecuteResult> {
  const body: Record<string, string> = { signedTransaction: p.signedTransaction, requestId: p.requestId };
  if (p.lastValidBlockHeight) body.lastValidBlockHeight = p.lastValidBlockHeight;
  const res = await fetch(`${BASE}/execute`, { method: "POST", headers: headers(true), body: JSON.stringify(body), cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok && !json.signature) throw new JupiterError(`Jupiter ${res.status}: ${String(json.error ?? "execute failed")}`, res.status);
  return {
    status: json.status === "Success" ? "Success" : "Failed",
    signature: (json.signature as string) ?? null,
    error: (json.error as string) ?? null,
    code: typeof json.code === "number" ? json.code : null,
    totalInputAmount: json.totalInputAmount != null ? String(json.totalInputAmount) : null,
    totalOutputAmount: json.totalOutputAmount != null ? String(json.totalOutputAmount) : null,
  };
}
