"use client";

import { useState } from "react";
import type { Plan } from "@/lib/plan/types";
import { PlanResult } from "./PlanResult";
import { SellPanel, type SellSettings } from "./SellPanel";
import { TokenPicker } from "./TokenPicker";
import { TrancheRunner } from "./TrancheRunner";
import type { SelectedToken } from "./types";

/** Demo tokens across liquidity depths. Mints checked against CoinGecko. */
const DEMOS = [
  { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", symbol: "JUP", depth: "deep" },
  { mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", symbol: "POPCAT", depth: "shallow" },
  { mint: "A8C3xuqscfmyLrte3VmTqrAq8kgMASius9AFNANwpump", symbol: "FWOG", depth: "very thin" },
] as const;
const DEMO_USD = 25_000;

type PlanState = { kind: "idle" } | { kind: "loading" } | { kind: "error"; message: string } | { kind: "done"; plan: Plan };

export function ExitLadderApp() {
  const [token, setToken] = useState<SelectedToken | null>(null);
  const [settings, setSettings] = useState<SellSettings>({ amount: "", maxImpactPct: 1.5, maxHours: 24, output: "USDC" });
  const [plan, setPlan] = useState<PlanState>({ kind: "idle" });

  async function fetchPlan(mint: string, amount: string, s: SellSettings): Promise<Plan> {
    const q = new URLSearchParams({
      mint,
      amount,
      maxImpact: String(s.maxImpactPct),
      hours: String(s.maxHours),
      output: s.output,
    });
    const res = await fetch(`/api/plan?${q}`);
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
    return json as Plan;
  }

  async function buildPlan() {
    if (!token) return;
    setPlan({ kind: "loading" });
    try {
      const result = await fetchPlan(token.mint, settings.amount, settings);
      setPlan({ kind: "done", plan: result });
      if (!token.symbol && result.symbol) setToken({ ...token, symbol: result.symbol, priceUsd: result.priceUsd, decimals: result.decimals });
    } catch (err) {
      setPlan({ kind: "error", message: err instanceof Error ? err.message : "Something went wrong" });
    }
  }

  /** Demo: sell $25k of a token, no wallet needed. */
  async function demo(d: (typeof DEMOS)[number]) {
    setPlan({ kind: "loading" });
    try {
      const probe = await fetchPlan(d.mint, "1", settings);
      const amount = String(Math.round(DEMO_USD / probe.priceUsd));
      setToken({ mint: d.mint, symbol: probe.symbol ?? d.symbol, name: null, imageUrl: null, balance: null, priceUsd: probe.priceUsd, decimals: probe.decimals });
      setSettings((s) => ({ ...s, amount }));
      setPlan({ kind: "done", plan: await fetchPlan(d.mint, amount, settings) });
    } catch (err) {
      setPlan({ kind: "error", message: err instanceof Error ? err.message : "Something went wrong" });
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_1fr]">
      <div className="space-y-5">
        <div className="rounded-2xl border border-line bg-panel p-4">
          <p className="text-xs text-muted">Try a demo: sell $25k of a token, no wallet needed</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {DEMOS.map((d) => (
              <button
                key={d.mint}
                onClick={() => demo(d)}
                disabled={plan.kind === "loading"}
                className="rounded-full border border-line px-3 py-1.5 text-xs hover:border-accent disabled:opacity-40"
              >
                {d.symbol} <span className="text-muted">· {d.depth}</span>
              </button>
            ))}
          </div>
        </div>
        <TokenPicker
          selected={token}
          onSelect={(t) => {
            setToken(t);
            setSettings((s) => ({ ...s, amount: t.balance !== null ? String(t.balance) : "" }));
            setPlan({ kind: "idle" });
          }}
        />
        {token && <SellPanel token={token} settings={settings} onChange={setSettings} onSubmit={buildPlan} loading={plan.kind === "loading"} />}
      </div>
      <div>
        {plan.kind === "idle" && (
          <div className="flex h-full min-h-64 items-center justify-center rounded-2xl border border-dashed border-line p-8 text-center text-sm text-muted">
            {token ? "Set how much to sell, then build your plan." : "Pick a token from a wallet, or paste a token address."}
          </div>
        )}
        {plan.kind === "loading" && (
          <div className="flex min-h-64 items-center justify-center rounded-2xl border border-line bg-panel text-sm text-muted">Reading pools, volume and price history…</div>
        )}
        {plan.kind === "error" && <div className="rounded-2xl border border-red-500/30 bg-red-500/5 p-5 text-sm text-red-300">{plan.message}</div>}
        {plan.kind === "done" && (
          <PlanResult plan={plan.plan}>
            <TrancheRunner plan={plan.plan} decimals={plan.plan.decimals ?? token?.decimals ?? null} />
          </PlanResult>
        )}
      </div>
    </div>
  );
}
