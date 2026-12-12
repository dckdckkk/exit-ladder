"use client";

import { useState } from "react";
import { formatAmount, formatUsd } from "@/lib/format";

interface Holding {
  mint: string;
  symbol: string | null;
  name: string | null;
  imageUrl: string | null;
  amount: number;
  priceUsd: number | null;
  valueUsd: number | null;
}

export function HoldingsLookup() {
  const [owner, setOwner] = useState("");
  const [state, setState] = useState<
    { kind: "idle" } | { kind: "loading" } | { kind: "error"; message: string } | { kind: "done"; holdings: Holding[] }
  >({ kind: "idle" });

  async function load(e: React.FormEvent) {
    e.preventDefault();
    setState({ kind: "loading" });
    try {
      const res = await fetch(`/api/holdings?owner=${encodeURIComponent(owner.trim())}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
      setState({ kind: "done", holdings: json.holdings });
    } catch (err) {
      setState({ kind: "error", message: err instanceof Error ? err.message : "Something went wrong" });
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={load} className="flex gap-2">
        <input
          value={owner}
          onChange={(e) => setOwner(e.target.value)}
          placeholder="Paste a Solana wallet address"
          className="flex-1 rounded-lg border border-line bg-panel px-4 py-3 text-sm outline-none focus:border-accent"
          spellCheck={false}
        />
        <button
          type="submit"
          disabled={!owner.trim() || state.kind === "loading"}
          className="rounded-lg bg-accent px-5 py-3 text-sm font-medium text-black disabled:opacity-40"
        >
          {state.kind === "loading" ? "Loading…" : "Load"}
        </button>
      </form>

      {state.kind === "error" && <p className="text-sm text-red-400">{state.message}</p>}

      {state.kind === "done" &&
        (state.holdings.length === 0 ? (
          <p className="text-sm text-muted">No SPL tokens in this wallet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line bg-panel">
            {state.holdings.map((h) => (
              <li key={h.mint} className="flex items-center justify-between gap-4 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  {h.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={h.imageUrl} alt="" className="h-7 w-7 rounded-full" />
                  ) : (
                    <div className="h-7 w-7 rounded-full bg-line" />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{h.symbol ?? h.mint.slice(0, 6) + "…"}</p>
                    <p className="truncate text-xs text-muted">{h.name ?? h.mint}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm">{h.valueUsd !== null ? formatUsd(h.valueUsd) : "—"}</p>
                  <p className="text-xs text-muted">{formatAmount(h.amount)}</p>
                </div>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
