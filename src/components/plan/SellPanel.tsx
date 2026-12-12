"use client";

import { formatAmount, formatUsd } from "@/lib/format";
import type { SelectedToken } from "./types";

export interface SellSettings {
  amount: string;
  maxImpactPct: number;
  maxHours: number;
  output: "USDC" | "SOL";
}

const HOURS = [6, 12, 24, 48, 72];

export function SellPanel({
  token,
  settings,
  onChange,
  onSubmit,
  loading,
}: {
  token: SelectedToken;
  settings: SellSettings;
  onChange: (s: SellSettings) => void;
  onSubmit: () => void;
  loading: boolean;
}) {
  const amount = Number(settings.amount);
  const valid = Number.isFinite(amount) && amount > 0 && (token.balance === null || amount <= token.balance * (1 + 1e-9));
  const label = token.symbol ?? `${token.mint.slice(0, 4)}…${token.mint.slice(-4)}`;
  const set = (patch: Partial<SellSettings>) => onChange({ ...settings, ...patch });

  return (
    <section className="rounded-2xl border border-line bg-panel p-5">
      <div className="flex items-center gap-3">
        {token.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={token.imageUrl} alt="" className="h-9 w-9 rounded-full" />
        ) : (
          <span className="h-9 w-9 rounded-full bg-line" />
        )}
        <div className="min-w-0">
          <p className="font-medium">Sell {label}</p>
          <p className="truncate text-xs text-muted">
            {token.balance !== null ? `You hold ${formatAmount(token.balance)}` : token.mint}
            {token.priceUsd !== null ? ` · ${formatUsd(token.priceUsd)} each` : ""}
          </p>
        </div>
      </div>

      <form
        className="mt-5 space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onSubmit();
        }}
      >
        <div>
          <label className="text-xs text-muted" htmlFor="amount">
            Amount to sell
          </label>
          <div className="mt-1.5 flex gap-2">
            <input
              id="amount"
              inputMode="decimal"
              value={settings.amount}
              onChange={(e) => set({ amount: e.target.value.replace(",", ".") })}
              placeholder="0"
              className="flex-1 rounded-lg border border-line bg-background px-3 py-2.5 text-sm outline-none focus:border-accent"
            />
            {token.balance !== null &&
              [25, 50, 100].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => set({ amount: String(p === 100 ? token.balance : ((token.balance ?? 0) * p) / 100) })}
                  className="rounded-lg border border-line px-3 text-xs text-muted hover:text-foreground"
                >
                  {p === 100 ? "Max" : `${p}%`}
                </button>
              ))}
          </div>
          {token.priceUsd !== null && amount > 0 && <p className="mt-1.5 text-xs text-muted">≈ {formatUsd(amount * token.priceUsd)} at today&apos;s price</p>}
          {token.balance !== null && amount > token.balance * (1 + 1e-9) && <p className="mt-1.5 text-xs text-red-400">That&apos;s more than you hold.</p>}
        </div>

        <div>
          <div className="flex items-baseline justify-between">
            <label className="text-xs text-muted" htmlFor="impact">
              Max price impact per sell
            </label>
            <span className="text-sm font-medium">{settings.maxImpactPct.toFixed(1)}%</span>
          </div>
          <input
            id="impact"
            type="range"
            min={0.5}
            max={5}
            step={0.1}
            value={settings.maxImpactPct}
            onChange={(e) => set({ maxImpactPct: Number(e.target.value) })}
            className="mt-2 w-full accent-[var(--color-accent)]"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <p className="text-xs text-muted">Finish within</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {HOURS.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => set({ maxHours: h })}
                  className={`rounded-lg px-2.5 py-1.5 text-xs ${settings.maxHours === h ? "bg-accent text-black" : "border border-line text-muted hover:text-foreground"}`}
                >
                  {h}h
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs text-muted">Receive</p>
            <div className="mt-1.5 flex gap-1.5">
              {(["USDC", "SOL"] as const).map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => set({ output: o })}
                  className={`rounded-lg px-2.5 py-1.5 text-xs ${settings.output === o ? "bg-accent text-black" : "border border-line text-muted hover:text-foreground"}`}
                >
                  {o}
                </button>
              ))}
            </div>
          </div>
        </div>

        <button type="submit" disabled={!valid || loading} className="w-full rounded-lg bg-accent py-3 text-sm font-medium text-black disabled:opacity-40">
          {loading ? "Reading the market…" : "Build my exit plan"}
        </button>
      </form>
    </section>
  );
}
