import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Severity } from "@/lib/types";

export function Micro({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`micro ${className}`}>{children}</p>;
}

export function Panel({
  children,
  className = "",
  hover = false,
}: {
  children: ReactNode;
  className?: string;
  hover?: boolean;
}) {
  return <div className={`panel ${hover ? "panel-hover" : ""} ${className}`}>{children}</div>;
}

export function severityTone(severity: string): { text: string; bg: string; border: string; bar: string } {
  switch (severity) {
    case "critical":
      return { text: "text-danger", bg: "bg-[#fef3f2]", border: "border-[#fecdca]", bar: "bg-danger" };
    case "high":
      return { text: "text-[#b45309]", bg: "bg-[#fff7ed]", border: "border-[#fed7aa]", bar: "bg-[#d97706]" };
    case "medium":
      return { text: "text-[#a16207]", bg: "bg-[#fefce8]", border: "border-[#fef08a]", bar: "bg-[#ca8a04]" };
    case "low":
      return { text: "text-positive", bg: "bg-positive-bg", border: "border-[#c7e8da]", bar: "bg-positive" };
    default:
      return { text: "text-muted", bg: "bg-surface", border: "border-line", bar: "bg-faint" };
  }
}

export function SeverityPill({ severity, className = "" }: { severity: Severity | string; className?: string }) {
  const t = severityTone(severity);
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] ${t.text} ${t.bg} ${t.border} ${className}`}>
      <span className={`h-1 w-1 rounded-full ${t.bar}`} />
      {severity}
    </span>
  );
}

export function riskTone(score: number): { text: string; ring: string; label: string; fill: string } {
  if (score >= 65) return { text: "text-danger", ring: "#d92d20", label: "critical", fill: "bg-danger" };
  if (score >= 45) return { text: "text-[#b45309]", ring: "#d97706", label: "elevated", fill: "bg-[#d97706]" };
  if (score >= 25) return { text: "text-[#a16207]", ring: "#b7791f", label: "guarded", fill: "bg-[#ca8a04]" };
  return { text: "text-positive", ring: "#0f8b5f", label: "calm", fill: "bg-positive" };
}

export function RiskDial({ score, size = 116 }: { score: number; size?: number }) {
  const tone = riskTone(score);
  const r = 46;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - Math.max(0, Math.min(100, score)) / 100);
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg viewBox="0 0 110 110" className="h-full w-full -rotate-90">
        <circle cx="55" cy="55" r={r} fill="none" stroke="#e5e8ee" strokeWidth="6" />
        <circle
          cx="55"
          cy="55"
          r={r}
          fill="none"
          stroke={tone.ring}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 900ms cubic-bezier(0.22,1,0.36,1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`font-display text-[34px] leading-none tabular ${tone.text}`}>{score}</span>
        <span className="mt-1 font-mono text-[8px] uppercase tracking-[0.16em] text-faint">{tone.label}</span>
      </div>
    </div>
  );
}

export function RiskNumber({ score, className = "" }: { score: number; className?: string }) {
  const tone = riskTone(score);
  return (
    <span className={`inline-flex items-baseline gap-1 ${className}`}>
      <span className={`font-display text-[40px] leading-none tabular ${tone.text}`}>{score}</span>
      <span className="font-mono text-[9px] uppercase tracking-wider text-faint">/100</span>
    </span>
  );
}

export function Sparkline({
  points,
  width = 160,
  height = 44,
  tone = "auto",
}: {
  points: { t: number; c: number }[] | number[];
  width?: number;
  height?: number;
  tone?: "auto" | "mint" | "danger";
}) {
  const values = points.map((p) => (typeof p === "number" ? p : p.c)).filter((n) => Number.isFinite(n));
  if (values.length < 2) {
    return (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="opacity-40">
        <path d={`M0 ${height / 2}H${width}`} stroke="#d3d9e3" strokeWidth="1" strokeDasharray="3 4" />
      </svg>
    );
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = width / (values.length - 1);
  const path = values
    .map((v, i) => {
      const x = i * step;
      const y = height - 4 - ((v - min) / span) * (height - 8);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const area = `${path} L${width},${height} L0,${height} Z`;
  const last = values.at(-1) ?? 0;
  const first = values[0] ?? 0;
  const up = last >= first;
  const color = tone === "auto" ? (up ? "#1b4dff" : "#d92d20") : tone === "mint" ? "#1b4dff" : "#d92d20";
  const id = `spark-${Math.abs(Math.round(first * 1e6))}-${values.length}-${color.slice(1)}`;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.14" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path d={path} fill="none" stroke={color} strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={width} cy={height - 4 - ((last - min) / span) * (height - 8)} r="2" fill={color} />
    </svg>
  );
}

const sourceStyles: Record<string, { label: string; short: string; className: string }> = {
  coingecko: { label: "CoinGecko", short: "CG", className: "border-[#c9d6ff] bg-accent-bg text-accent-ink" },
  solana: { label: "Solana RPC", short: "SOL", className: "border-[#ddd3ff] bg-[#f6f2ff] text-[#6d4aff]" },
  jupiter: { label: "Jupiter", short: "JUP", className: "border-[#c9e6f9] bg-[#f0f9ff] text-[#0b7ea8]" },
  demo: { label: "Demo", short: "SIM", className: "border-[#fed7aa] bg-[#fff7ed] text-[#b45309]" },
  system: { label: "Snapshot", short: "DB", className: "border-line bg-surface text-muted" },
};

export function SourceBadge({ source, className = "" }: { source: string; className?: string }) {
  const s = sourceStyles[source] ?? { label: source, short: source.slice(0, 3).toUpperCase(), className: "border-line bg-surface text-muted" };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] ${s.className} ${className}`}>
      <span className="opacity-60">{s.short}</span>
      {s.label}
    </span>
  );
}

export function Delta({ value, suffix = "%", digits = 2 }: { value: number | null; suffix?: string; digits?: number }) {
  if (value === null || !Number.isFinite(value)) return <span className="text-faint">—</span>;
  const positive = value >= 0;
  return (
    <span className={`font-mono tabular text-[12px] ${positive ? "text-positive" : "text-danger"}`}>
      {positive ? "+" : ""}
      {value.toFixed(digits)}
      {suffix}
    </span>
  );
}

export function Stat({
  label,
  value,
  sub,
  className = "",
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-faint">{label}</p>
      <div className="mt-1.5 font-display text-[24px] leading-none tabular text-ink">{value}</div>
      {sub ? <div className="mt-1 text-[11px] text-muted">{sub}</div> : null}
    </div>
  );
}

export function TokenAvatar({
  symbol,
  imageUrl,
  size = 34,
}: {
  symbol: string;
  imageUrl?: string | null;
  size?: number;
}) {
  if (imageUrl) {
    return (
      <Image
        src={imageUrl}
        alt={symbol}
        width={size}
        height={size}
        className="rounded-full border border-white/10 object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className="flex items-center justify-center rounded-full border border-line2 bg-panel2 font-mono text-[10px] font-medium text-muted"
      style={{ width: size, height: size }}
    >
      {symbol.replace("$", "").slice(0, 3)}
    </span>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line2 bg-panel/50 px-6 py-14 text-center">
      <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-faint">no signal</span>
      <h3 className="mt-3 font-display text-2xl text-ink">{title}</h3>
      {children ? <div className="mt-2 max-w-md text-[13px] leading-relaxed text-muted">{children}</div> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function SectionHead({
  eyebrow,
  title,
  right,
  className = "",
}: {
  eyebrow?: string;
  title: string;
  right?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap items-end justify-between gap-4 ${className}`}>
      <div>
        {eyebrow ? <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-mintdim">{eyebrow}</p> : null}
        <h2 className="mt-1.5 font-display text-[27px] leading-none tracking-[-0.01em] text-ink">{title}</h2>
      </div>
      {right}
    </div>
  );
}

export function Verdict({ ok }: { ok: boolean }) {
  return ok ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#c7e8da] bg-positive-bg px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-positive">
      verified
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#fecdca] bg-[#fef3f2] px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-danger">
      rejected
    </span>
  );
}

export function LinkArrow({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-1.5 text-[13px] font-medium text-muted transition-colors hover:text-ink">
      {children}
      <span className="transition-transform group-hover:translate-x-0.5">→</span>
    </Link>
  );
}
