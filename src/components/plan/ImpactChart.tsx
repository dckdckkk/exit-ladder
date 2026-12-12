"use client";

import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatAmount } from "@/lib/format";

const AXIS = { stroke: "#8b919a", fontSize: 11 };

/** How price impact grows with sell size, with the tranche size and the full amount marked. */
export function ImpactChart({
  curve,
  trancheAmount,
  amount,
  maxImpactPct,
}: {
  curve: { amount: number; impactPct: number }[];
  trancheAmount: number;
  amount: number;
  maxImpactPct: number;
}) {
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer>
        <AreaChart data={curve} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
          <defs>
            <linearGradient id="impactFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f87171" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#f87171" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#262a31" vertical={false} />
          <XAxis dataKey="amount" type="number" domain={[0, amount]} tickFormatter={(v) => formatAmount(v)} {...AXIS} />
          <YAxis tickFormatter={(v) => `${v}%`} width={44} {...AXIS} />
          <Tooltip
            contentStyle={{ background: "#14171c", border: "1px solid #262a31", borderRadius: 8, fontSize: 12 }}
            labelFormatter={(v) => `Sell ${formatAmount(Number(v))} at once`}
            formatter={(v) => [`${Number(v).toFixed(2)}%`, "Price impact"]}
          />
          <Area type="monotone" dataKey="impactPct" stroke="#f87171" fill="url(#impactFill)" strokeWidth={2} isAnimationActive={false} />
          <ReferenceLine y={maxImpactPct} stroke="#7dd3a8" strokeDasharray="4 4" label={{ value: "your limit", position: "insideTopLeft", fill: "#7dd3a8", fontSize: 11 }} />
          {trancheAmount < amount && (
            <ReferenceLine x={trancheAmount} stroke="#7dd3a8" label={{ value: "one tranche", position: "insideTopRight", fill: "#7dd3a8", fontSize: 11 }} />
          )}
          <ReferenceLine x={amount} stroke="#f87171" label={{ value: "all at once", position: "insideTopRight", fill: "#f87171", fontSize: 11 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
