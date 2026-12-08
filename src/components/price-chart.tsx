"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { money } from "@/lib/format";

type Point = { t: number; c: number };

export function PriceChart({ series, positive }: { series: Point[]; positive: boolean }) {
  if (!series.length) {
    return (
      <div className="flex h-[240px] items-center justify-center rounded-xl border border-dashed border-line2">
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">no candle evidence</p>
      </div>
    );
  }
  const data = series.map((p) => ({ ...p, label: new Date(p.t).toISOString().slice(11, 16) }));
  const color = positive ? "#1b4dff" : "#d92d20";
  const min = Math.min(...series.map((p) => p.c));
  const max = Math.max(...series.map((p) => p.c));
  const pad = (max - min) * 0.12 || max * 0.05;
  return (
    <div className="h-[248px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="price-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.12} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#eef0f4" strokeDasharray="2 5" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: "#8a93a3", fontSize: 10, fontFamily: "var(--font-jetbrains)" }}
            axisLine={false}
            tickLine={false}
            interval={Math.max(3, Math.floor(data.length / 5))}
            minTickGap={18}
          />
          <YAxis
            orientation="right"
            domain={[Math.max(0, min - pad), max + pad]}
            tick={{ fill: "#8a93a3", fontSize: 10, fontFamily: "var(--font-jetbrains)" }}
            axisLine={false}
            tickLine={false}
            width={62}
            tickFormatter={(v: number) => (v > 0 && v < 0.001 ? `$${v.toPrecision(3)}` : money(v))}
          />
          <Tooltip
            cursor={{ stroke: "#d3d9e3", strokeWidth: 1 }}
            contentStyle={{
              background: "#ffffff",
              border: "1px solid #e5e8ee",
              borderRadius: 10,
              boxShadow: "0 8px 24px -12px rgba(11,13,18,0.18)",
              fontFamily: "var(--font-jetbrains)",
              fontSize: 11,
              color: "#0b0d12",
            }}
            labelStyle={{ color: "#8a93a3", fontSize: 9 }}
            formatter={(value) => [money(Number(value)), "price"]}
          />
          <Area type="monotone" dataKey="c" stroke={color} strokeWidth={1.5} fill="url(#price-fill)" dot={false} activeDot={{ r: 3, fill: color }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
