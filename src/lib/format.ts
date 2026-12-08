export function toNum(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function money(n: number | null | undefined, opts: { compact?: boolean; maxFrac?: number } = {}): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  if (opts.compact !== false && abs >= 1_000) {
    const units: [number, string][] = [
      [1e12, "T"],
      [1e9, "B"],
      [1e6, "M"],
      [1e3, "K"],
    ];
    for (const [size, suffix] of units) {
      if (abs >= size) {
        const v = n / size;
        const digits = Math.abs(v) >= 100 ? 1 : Math.abs(v) >= 10 ? 2 : 3;
        return `$${trimZeros(v.toFixed(digits))}${suffix}`;
      }
    }
  }
  if (abs >= 1) return `$${n.toLocaleString("en-US", { maximumFractionDigits: opts.maxFrac ?? 2 })}`;
  if (abs === 0) return "$0.00";
  // Sub-dollar assets: keep 6 significant digits, never scientific notation.
  const digits = Math.max(2, Math.min(12, 6 - Math.floor(Math.log10(abs)) - 1));
  return `$${n.toFixed(digits)}`;
}

function trimZeros(s: string): string {
  return s.replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
}

export function pct(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return `${n > 0 ? "+" : ""}${n.toFixed(digits)}%`;
}

export function pctAbs(n: number | null | undefined, digits = 1): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return `${n.toFixed(digits)}%`;
}

export function count(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

export function score(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return n.toFixed(1);
}

export function timeAgo(ts: number | null | undefined, now = Date.now()): string {
  if (!ts) return "never";
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

export function timeUntil(ts: number | null | undefined, now = Date.now()): string {
  if (!ts) return "never";
  const s = Math.max(0, Math.round((ts - now) / 1000));
  if (s < 60) return `in ${s}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `in ${m}m`;
  return `in ${Math.round(m / 60)}h`;
}

export function shortAddress(address: string | null | undefined, head = 4, tail = 4): string {
  if (!address) return "—";
  if (address.length <= head + tail + 2) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

export function severityLabel(s: string): string {
  return s.toUpperCase();
}

export function timeUtc(ts: number | null | undefined): string {
  if (!ts) return "—";
  return new Date(ts).toISOString().replace("T", " ").replace(".000Z", "Z");
}

/** Deterministic rendering for template slots. Verified by the claim verifier. */
export function formatFactValue(unit: string, value: number | string | boolean): string {
  if (typeof value === "boolean") return value ? "present" : "absent";
  if (typeof value === "string") return value;
  switch (unit) {
    case "usd":
      return money(value);
    case "pct":
      return `${value.toFixed(2)}%`;
    case "bps":
      return `${Math.round(value)} bps`;
    case "count":
      return count(value);
    case "score":
      return score(value);
    case "ratio":
      return value.toFixed(4);
    case "token":
      return value.toLocaleString("en-US", { maximumFractionDigits: value < 1 ? 8 : 2 });
    default:
      return String(value);
  }
}
