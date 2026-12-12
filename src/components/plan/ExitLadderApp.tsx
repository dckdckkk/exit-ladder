"use client";

import { useState } from "react";
import type { Plan } from "@/lib/plan/types";
import { PlanResult } from "./PlanResult";
import { SellPanel, type SellSettings } from "./SellPanel";
import { TokenPicker } from "./TokenPicker";
import { TrancheRunner } from "./TrancheRunner";
import type { SelectedToken } from "./types";

type PlanState = { kind: "idle" } | { kind: "loading" } | { kind: "error"; message: string } | { kind: "done"; plan: Plan };

export function ExitLadderApp() {
  const [token, setToken] = useState<SelectedToken | null>(null);
  const [settings, setSettings] = useState<SellSettings>({ amount: "", maxImpactPct: 1.5, maxHours: 24, output: "USDC" });
  const [plan, setPlan] = useState<PlanState>({ kind: "idle" });

  async function buildPlan() {
    if (!token) return;
    setPlan({ kind: "loading" });
    const q = new URLSearchParams({
      mint: token.mint,
      amount: settings.amount,
      maxImpact: String(settings.maxImpactPct),
      hours: String(settings.maxHours),
      output: settings.output,
    });
    try {
      const res = await fetch(`/api/plan?${q}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
      setPlan({ kind: "done", plan: json as Plan });
      if (!token.symbol && json.symbol) setToken({ ...token, symbol: json.symbol, priceUsd: json.priceUsd });
    } catch (err) {
      setPlan({ kind: "error", message: err instanceof Error ? err.message : "Something went wrong" });
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_1fr]">
      <div className="space-y-5">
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
