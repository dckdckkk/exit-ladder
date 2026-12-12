"use client";

import { Attribution } from "@/components/Attribution";
import { formatAmount, formatPct, formatUsd } from "@/lib/format";
import type { Flag, Plan } from "@/lib/plan/types";
import { ImpactChart } from "./ImpactChart";
import { TimelineChart } from "./TimelineChart";

const SEVERITY: Record<Flag["severity"], string> = {
  high: "border-red-500/40 bg-red-500/10 text-red-300",
  medium: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  low: "border-line bg-background text-muted",
};

function hoursLabel(h: number) {
  if (h < 1) return "right away";
  if (h < 1.5) return "about an hour";
  return `about ${Math.round(h)} hours`;
}

export function PlanResult({ plan, children }: { plan: Plan; children?: React.ReactNode }) {
  const sym = plan.symbol ?? "tokens";
  const { dumpAll, ladder } = plan;
  const single = ladder.tranches.length === 1;

  return (
    <div className="space-y-5">
      {/* Headline */}
      <section className="rounded-2xl border border-line bg-panel p-5">
        <p className="text-xs uppercase tracking-wide text-muted">
          Selling {formatAmount(plan.input.amount)} {sym} · worth {formatUsd(plan.saleValueUsd)} at {formatUsd(plan.priceUsd)}
        </p>
        {single ? (
          <h2 className="mt-2 text-2xl font-semibold">You can sell this in one go.</h2>
        ) : (
          <h2 className="mt-2 text-2xl font-semibold">
            Laddering keeps about <span className="text-accent">{formatUsd(plan.savedUsd)}</span> more in your pocket.
          </h2>
        )}
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-4">
            <p className="text-xs text-red-300">Sell everything now</p>
            <p className="mt-1 text-xl font-semibold">{formatUsd(dumpAll.outputUsd)}</p>
            <p className="mt-1 text-xs text-muted">
              Price impact {formatPct(dumpAll.impactPct)} · you lose {formatUsd(dumpAll.lossUsd)}
            </p>
          </div>
          <div className="rounded-xl border border-accent/40 bg-accent/5 p-4">
            <p className="text-xs text-accent">Exit Ladder plan</p>
            <p className="mt-1 text-xl font-semibold">{formatUsd(ladder.outputUsd)}</p>
            <p className="mt-1 text-xs text-muted">
              {ladder.tranches.length} sell{ladder.tranches.length === 1 ? "" : "s"} over {hoursLabel(ladder.durationHours)} · avg impact {formatPct(ladder.avgImpactPct)}
            </p>
          </div>
        </div>
        {plan.tradeoff && (
          <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-100">
            This doesn&apos;t fit in {plan.input.maxHours} hours at your {plan.input.maxImpactPct}% limit. Staying under the limit takes about{" "}
            {plan.tradeoff.hoursNeededAtMaxImpact} hours. Keeping {plan.input.maxHours} hours means about {formatPct(plan.tradeoff.impactPctIfKeepWindow)} impact per sell,
            which is what the plan above uses.
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted">Estimates before swap and network fees. Each sell is re-checked against a live quote before you sign.</p>
          <Attribution />
        </div>
      </section>

      {/* Flags */}
      {plan.flags.length > 0 && (
        <section className="rounded-2xl border border-line bg-panel p-5">
          <h3 className="text-sm font-medium">Things to know about this token</h3>
          <ul className="mt-3 flex flex-wrap gap-2">
            {plan.flags.map((f) => (
              <li key={f.id} className={`group relative rounded-full border px-3 py-1.5 text-xs ${SEVERITY[f.severity]}`} title={f.detail}>
                {f.title}
              </li>
            ))}
          </ul>
          <ul className="mt-3 space-y-1.5 text-xs text-muted">
            {plan.flags.map((f) => (
              <li key={f.id}>
                <span className="text-foreground">{f.title}:</span> {f.detail}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Charts */}
      <section className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-line bg-panel p-5">
          <h3 className="text-sm font-medium">Bigger sells cost more</h3>
          <p className="mt-1 text-xs text-muted">Estimated price impact for one sell of a given size.</p>
          <div className="mt-3">
            <ImpactChart curve={plan.impactCurve} trancheAmount={ladder.trancheAmount} amount={plan.input.amount} maxImpactPct={plan.input.maxImpactPct} />
          </div>
        </div>
        <div className="rounded-2xl border border-line bg-panel p-5">
          <h3 className="text-sm font-medium">Sell when the market is busy</h3>
          <p className="mt-1 text-xs text-muted">Your sells (in your local time) next to what usually trades in that hour.</p>
          <div className="mt-3">
            <TimelineChart plan={plan} />
          </div>
        </div>
      </section>

      {/* Waiting risk + liquidity */}
      <section className="grid gap-5 sm:grid-cols-2">
        <div className="rounded-2xl border border-line bg-panel p-5">
          <h3 className="text-sm font-medium">The cost of waiting</h3>
          {plan.waitingRisk.oneSigmaUsd !== null && plan.waitingRisk.hourlyVolatilityPct !== null ? (
            <p className="mt-2 text-sm text-muted">
              This token usually moves about <span className="text-foreground">{formatPct(plan.waitingRisk.hourlyVolatilityPct)}</span> an hour. Spreading the sale
              out leaves about <span className="text-foreground">{formatUsd(plan.waitingRisk.oneSigmaUsd)}</span> exposed to that, up or down.
              {plan.savedUsd > plan.waitingRisk.oneSigmaUsd ? " The impact you avoid is bigger than that." : " That's similar to or bigger than the impact you avoid, so a shorter window may be wiser."}
            </p>
          ) : (
            <p className="mt-2 text-sm text-muted">Not enough price history to estimate how much the price may move while you wait.</p>
          )}
        </div>
        <div className="rounded-2xl border border-line bg-panel p-5">
          <h3 className="text-sm font-medium">Where the liquidity is</h3>
          <p className="mt-2 text-sm text-muted">
            {formatUsd(plan.liquidity.tokenSideUsd, { compact: true })} of {sym} across {plan.liquidity.activePools} active pool
            {plan.liquidity.activePools === 1 ? "" : "s"}.
          </p>
          <ul className="mt-2 space-y-1 text-xs text-muted">
            {plan.liquidity.pools
              .slice()
              .sort((a, b) => b.reserveUsd - a.reserveUsd)
              .slice(0, 4)
              .map((p) => (
                <li key={p.address} className="flex justify-between gap-3">
                  <span className="truncate">
                    {p.name} · {p.dex}
                  </span>
                  <span>{formatUsd(p.reserveUsd, { compact: true })}</span>
                </li>
              ))}
          </ul>
        </div>
      </section>

      {/* Tranches */}
      <section className="rounded-2xl border border-line bg-panel p-5">
        <h3 className="text-sm font-medium">Your sells</h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="py-2 pr-4 font-normal">#</th>
                <th className="py-2 pr-4 font-normal">When</th>
                <th className="py-2 pr-4 font-normal">Amount</th>
                <th className="py-2 pr-4 font-normal">Est. impact</th>
                <th className="py-2 pr-4 font-normal">Est. received</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {ladder.tranches.map((t) => (
                <tr key={t.index}>
                  <td className="py-2 pr-4 text-muted">{t.index}</td>
                  <td className="py-2 pr-4">{new Date(t.atSec * 1000).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })}</td>
                  <td className="py-2 pr-4">
                    {formatAmount(t.amount)} {sym}
                  </td>
                  <td className="py-2 pr-4">{formatPct(t.impactPct)}</td>
                  <td className="py-2 pr-4">{formatUsd(t.estOutputUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {children}
      </section>

      {/* Method */}
      <details className="rounded-2xl border border-line bg-panel p-5">
        <summary className="cursor-pointer text-sm font-medium">How we calculated this</summary>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-xs text-muted">
          {plan.assumptions.map((a) => (
            <li key={a}>{a}</li>
          ))}
          <li>
            {ladder.limitedBy === "impact" ? "Tranche size is set by your price-impact limit." : ladder.limitedBy === "volume" ? "Your impact limit is met; the sale is spread further so each tranche stays small next to the hourly sell volume." : "The whole amount fits in one sell inside your impact limit."}
          </li>
        </ul>
        <h4 className="mt-4 text-xs font-medium">Where each number comes from</h4>
        <dl className="mt-2 grid gap-1.5 text-xs text-muted">
          {Object.entries(plan.sources).map(([k, v]) => (
            <div key={k} className="grid grid-cols-[8rem_1fr] gap-3">
              <dt className="text-foreground">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <Attribution className="mt-4" />
      </details>
    </div>
  );
}
