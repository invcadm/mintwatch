import { createHash } from "node:crypto";

/** Stable JSON: object keys sorted recursively, undefined dropped. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) out[key] = sortValue(v);
    }
    return out;
  }
  return value;
}

export function sha256(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

export function shortHash(value: unknown): string {
  return sha256(value).slice(0, 12);
}

/** Keep evidence rows bounded without changing the provenance contract. */
export function trimRaw(value: unknown, maxArray = 80, depth = 0): unknown {
  if (depth > 8) return "[depth-limit]";
  if (typeof value === "string") return value.length > 20_000 ? `${value.slice(0, 20_000)}…[truncated]` : value;
  if (Array.isArray(value)) {
    const sliced = value.slice(0, maxArray).map((v) => trimRaw(v, maxArray, depth + 1));
    if (value.length > maxArray) sliced.push(`[…${value.length - maxArray} more items]`);
    return sliced;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = trimRaw(v, maxArray, depth + 1);
    }
    return out;
  }
  return value;
}
