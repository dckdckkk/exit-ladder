"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatUsd } from "@/lib/format";
import type { Plan } from "@/lib/plan/types";

const AXIS = { stroke: "#8b919a", fontSize: 11 };

/** Each hour of the plan: what the market usually trades then, and what you'd sell. */
export function TimelineChart({ plan }: { plan: Plan }) {
  const start = plan.ladder.tranches[0]?.atSec ?? 0;
  const startHour = Math.floor(start / 3600) * 3600;
  const lastHour = Math.floor((plan.ladder.tranches.at(-1)?.atSec ?? start) / 3600) * 3600;
  const hours = Math.max(1, Math.min(plan.input.maxHours, (lastHour - startHour) / 3600 + 1));

  const data = Array.from({ length: hours }, (_, i) => {
    const t = startHour + i * 3600;
    const utc = new Date(t * 1000).getUTCHours();
    const sold = plan.ladder.tranches
      .filter((x) => Math.floor(x.atSec / 3600) * 3600 === t)
      .reduce((s, x) => s + x.amount * plan.priceUsd, 0);
    return {
      label: new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      market: plan.volumeProfile[utc]?.avgVolumeUsd ?? 0,
      you: sold,
    };
  });

  return (
    <div className="h-56 w-full">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 10, right: 12, left: -8, bottom: 0 }} barGap={2}>
          <CartesianGrid stroke="#262a31" vertical={false} />
          <XAxis dataKey="label" interval="preserveStartEnd" minTickGap={16} {...AXIS} />
          <YAxis tickFormatter={(v) => formatUsd(v, { compact: true })} width={56} {...AXIS} />
          <Tooltip
            contentStyle={{ background: "#14171c", border: "1px solid #262a31", borderRadius: 8, fontSize: 12 }}
            formatter={(v, name) => [formatUsd(Number(v), { compact: true }), name === "market" ? "Usual market volume" : "You sell"]}
          />
          <Legend formatter={(v) => (v === "market" ? "Usual market volume (last 7 days)" : "You sell")} wrapperStyle={{ fontSize: 11 }} />
          <Bar dataKey="market" fill="#2f3540" radius={[3, 3, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="you" fill="#7dd3a8" radius={[3, 3, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
