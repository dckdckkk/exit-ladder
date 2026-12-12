"use client";

import { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { VersionedTransaction } from "@solana/web3.js";
import { formatAmount, formatPct, formatUsd } from "@/lib/format";
import type { Plan, Tranche } from "@/lib/plan/types";
import { fromRawAmount, toRawAmount } from "@/lib/units";

interface Quote {
  outAmount: string;
  priceImpact: number | null;
  outUsdValue: number | null;
  router: string | null;
  transaction: string | null;
  requestId: string;
  lastValidBlockHeight: string | null;
  errorCode: number | null;
  errorMessage: string | null;
  at: number;
}

type Step =
  | { kind: "idle" }
  | { kind: "busy"; label: string }
  | { kind: "quoted"; quote: Quote }
  | { kind: "error"; message: string };

interface Done {
  signature: string;
  outAmount: string | null;
}

const OUTPUT_DECIMALS = { USDC: 6, SOL: 9 } as const;
const QUOTE_MAX_AGE_MS = 25_000;

/** Wall-clock time, read only inside event handlers. */
const nowMs = () => Date.now();

function storageKey(plan: Plan) {
  return `exit-ladder:${plan.mint}:${plan.input.amount}:${plan.ladder.tranches[0]?.atSec ?? 0}`;
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

/**
 * Runs the plan one tranche at a time: fetch a live Jupiter quote, compare it with the estimate,
 * and let the user sign the swap in their own wallet. Progress is kept in this browser.
 */
export function TrancheRunner({ plan, decimals }: { plan: Plan; decimals: number | null }) {
  const { publicKey, signTransaction } = useWallet();
  const key = storageKey(plan);
  const [done, setDone] = useState<Record<number, Done>>(() => {
    if (typeof window === "undefined") return {};
    try {
      return JSON.parse(localStorage.getItem(key) ?? "{}");
    } catch {
      return {};
    }
  });
  const [steps, setSteps] = useState<Record<number, Step>>({});
  const [notify, setNotify] = useState(false);

  const sym = plan.symbol ?? "tokens";
  const outDec = OUTPUT_DECIMALS[plan.input.outputToken];
  const next = plan.ladder.tranches.find((t) => !done[t.index]);
  const wallet = publicKey?.toBase58() ?? null;

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(done));
    } catch {
      /* private mode */
    }
  }, [key, done]);

  // Browser reminder for the next tranche, while this tab stays open.
  useEffect(() => {
    if (!notify || !next) return;
    const wait = next.atSec * 1000 - nowMs();
    if (wait <= 0) return;
    const id = setTimeout(() => {
      new Notification("Exit Ladder", { body: `Sell #${next.index} is due: ${formatAmount(next.amount)} ${sym}.` });
    }, wait);
    return () => clearTimeout(id);
  }, [notify, next, sym]);

  const setStep = (i: number, s: Step) => setSteps((prev) => ({ ...prev, [i]: s }));

  async function fetchQuote(t: Tranche): Promise<Quote> {
    if (decimals === null) throw new Error("Token decimals are unknown, so this sell can't be prepared.");
    const q = new URLSearchParams({ mint: plan.mint, amount: toRawAmount(t.amount, decimals), output: plan.input.outputToken });
    if (wallet) q.set("taker", wallet);
    const res = await fetch(`/api/quote?${q}`);
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? `Quote failed (${res.status})`);
    return { ...json, at: nowMs() } as Quote;
  }

  async function quote(t: Tranche) {
    setStep(t.index, { kind: "busy", label: "Getting a live quote…" });
    try {
      setStep(t.index, { kind: "quoted", quote: await fetchQuote(t) });
    } catch (err) {
      setStep(t.index, { kind: "error", message: err instanceof Error ? err.message : "Quote failed" });
    }
  }

  async function sell(t: Tranche, current: Quote) {
    if (!wallet || !signTransaction) {
      setStep(t.index, { kind: "error", message: "Connect a wallet that can sign transactions first." });
      return;
    }
    try {
      let q = current;
      if (nowMs() - q.at > QUOTE_MAX_AGE_MS || !q.transaction) {
        setStep(t.index, { kind: "busy", label: "Refreshing the quote…" });
        q = await fetchQuote(t);
      }
      if (!q.transaction) {
        setStep(t.index, { kind: "error", message: q.errorMessage ?? "Jupiter couldn't build this swap for your wallet." });
        return;
      }
      setStep(t.index, { kind: "busy", label: "Approve the swap in your wallet…" });
      const tx = VersionedTransaction.deserialize(b64ToBytes(q.transaction));
      const signed = await signTransaction(tx);
      setStep(t.index, { kind: "busy", label: "Sending…" });
      const res = await fetch("/api/execute", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ signedTransaction: bytesToB64(signed.serialize()), requestId: q.requestId, lastValidBlockHeight: q.lastValidBlockHeight }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? `Send failed (${res.status})`);
      if (json.status !== "Success" || !json.signature) throw new Error(json.error ?? "The swap failed on-chain. Nothing was sold.");
      setDone((prev) => ({ ...prev, [t.index]: { signature: json.signature, outAmount: json.totalOutputAmount ?? q.outAmount } }));
      setStep(t.index, { kind: "idle" });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong";
      setStep(t.index, { kind: "error", message: /reject|denied|cancel/i.test(message) ? "You cancelled in the wallet. Nothing was sold." : message });
    }
  }

  const doneCount = Object.keys(done).length;

  return (
    <div className="mt-6 border-t border-line pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-medium">Run the plan</h4>
          <p className="mt-1 text-xs text-muted">
            {doneCount} of {plan.ladder.tranches.length} sells done. Each sell gets a fresh Jupiter quote, and you approve it in your wallet.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {typeof window !== "undefined" && "Notification" in window && !notify && next && (
            <button
              onClick={async () => setNotify((await Notification.requestPermission()) === "granted")}
              className="rounded-lg border border-line px-3 py-2 text-xs text-muted hover:text-foreground"
            >
              Remind me
            </button>
          )}
          {!wallet && <WalletMultiButton />}
        </div>
      </div>

      {doneCount > 0 && (
        <button
          onClick={() => setDone({})}
          className="mt-2 text-xs text-muted underline underline-offset-2 hover:text-foreground"
        >
          Clear progress in this browser
        </button>
      )}

      <ul className="mt-4 space-y-2">
        {plan.ladder.tranches.map((t) => {
          const d = done[t.index];
          const s = steps[t.index] ?? { kind: "idle" };
          const isNext = next?.index === t.index;
          return (
            <li key={t.index} className={`rounded-xl border p-3 ${isNext ? "border-accent/50" : "border-line"}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm">
                  <span className="text-muted">#{t.index}</span> {formatAmount(t.amount)} {sym}
                  <span className="text-muted"> · est. {formatPct(t.impactPct)} impact</span>
                </p>
                {d ? (
                  <a href={`https://solscan.io/tx/${d.signature}`} target="_blank" rel="noopener noreferrer" className="text-xs text-accent underline underline-offset-2">
                    Sold{d.outAmount ? ` for ${formatAmount(fromRawAmount(d.outAmount, outDec))} ${plan.input.outputToken}` : ""} · view on Solscan
                  </a>
                ) : s.kind === "busy" ? (
                  <span className="text-xs text-muted">{s.label}</span>
                ) : s.kind === "quoted" ? (
                  <button
                    onClick={() => sell(t, s.quote)}
                    disabled={!wallet}
                    className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-black disabled:opacity-40"
                  >
                    {s.quote.priceImpact !== null && Math.abs(s.quote.priceImpact) > plan.input.maxImpactPct ? "Sell anyway" : "Sign and sell"}
                  </button>
                ) : (
                  <button
                    onClick={() => quote(t)}
                    disabled={decimals === null}
                    className="rounded-lg border border-line px-3 py-1.5 text-xs hover:border-accent disabled:opacity-40"
                  >
                    Check live price
                  </button>
                )}
              </div>
              {!d && s.kind === "quoted" && (
                <p className="mt-2 text-xs text-muted">
                  Live quote: {formatAmount(fromRawAmount(s.quote.outAmount, outDec))} {plan.input.outputToken}
                  {s.quote.outUsdValue !== null ? ` (${formatUsd(s.quote.outUsdValue)})` : ""}
                  {s.quote.priceImpact !== null && (
                    <>
                      {" "}
                      · live impact{" "}
                      <span className={Math.abs(s.quote.priceImpact) > plan.input.maxImpactPct ? "text-amber-300" : "text-foreground"}>
                        {formatPct(Math.abs(s.quote.priceImpact))}
                      </span>{" "}
                      vs {formatPct(t.impactPct)} estimated
                    </>
                  )}
                  {s.quote.priceImpact !== null && Math.abs(s.quote.priceImpact) > plan.input.maxImpactPct && " · above your limit, waiting may be better"}
                  {!wallet && " · connect a wallet to sell"}
                </p>
              )}
              {!d && s.kind === "error" && <p className="mt-2 text-xs text-red-300">{s.message}</p>}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-muted">Quotes and swaps by Jupiter. Exit Ladder never holds your keys and never signs for you.</p>
    </div>
  );
}
