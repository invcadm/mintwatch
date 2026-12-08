import { addAudit, newId } from "./db/queries";
import { trimRaw, sha256 } from "./hash";
import type { Evidence } from "./types";

export type CaptureMeta = {
  source: Evidence["source"];
  endpoint: string;
  params: Record<string, unknown>;
  tool: string;
  note?: string;
  simulated?: boolean;
  /** Source-specific cache age, used to mark stale evidence honestly. */
  maxAgeMs?: number;
};

type MaybeSourced<T> = { data: T; ageMs?: number; stale?: boolean };

function normalize<T>(value: T | MaybeSourced<T>): MaybeSourced<T> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { data: value as T, ageMs: 0 };
  const record = value as Record<string, unknown>;
  if ("data" in record && ("ageMs" in record || "stale" in record || Object.keys(record).length === 1)) {
    return value as MaybeSourced<T>;
  }
  return { data: value as T, ageMs: 0 };
}

/**
 * Every external read passes through here. The recorder owns evidence IDs,
 * canonical hashes and audit rows, so a claim can never point at a call that
 * did not happen.
 */
export class EvidenceRecorder {
  readonly items: Evidence[] = [];
  constructor(
    readonly tokenMint: string,
    readonly mode: "live" | "fixture" | "demo" = "live",
  ) {}

  async capture<T>(meta: CaptureMeta, fn: () => Promise<T | MaybeSourced<T>>): Promise<T | null> {
    const started = Date.now();
    try {
      const source = normalize(await fn());
      const ageMs = source.ageMs ?? 0;
      const fetchedAt = Date.now() - ageMs;
      const raw = trimRaw(source.data);
      const evidence: Evidence = {
        id: newId("ev"),
        label: "",
        source: meta.source,
        endpoint: meta.endpoint,
        params: meta.params,
        raw,
        fetchedAt,
        hash: sha256(raw),
        status: "ok",
        latencyMs: Date.now() - started,
        stale: Boolean(source.stale) || (meta.maxAgeMs ? ageMs > meta.maxAgeMs : false),
        simulated: meta.simulated ?? this.mode === "fixture",
        note: meta.note,
      };
      this.items.push(evidence);
      await addAudit({
        kind: "tool",
        tokenMint: this.tokenMint,
        tool: meta.tool,
        endpoint: meta.endpoint,
        status: "ok",
        latencyMs: evidence.latencyMs,
        credits: meta.source === "coingecko" ? 1 : 0,
        detail: { ageMs, stale: evidence.stale, hash: evidence.hash, params: meta.params },
      });
      return source.data;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const raw = trimRaw({ error: message });
      const evidence: Evidence = {
        id: newId("ev"),
        label: "",
        source: meta.source,
        endpoint: meta.endpoint,
        params: meta.params,
        raw,
        fetchedAt: Date.now(),
        hash: sha256(raw),
        status: "error",
        latencyMs: Date.now() - started,
        simulated: meta.simulated ?? this.mode === "fixture",
        note: meta.note,
      };
      this.items.push(evidence);
      await addAudit({
        kind: "tool",
        tokenMint: this.tokenMint,
        tool: meta.tool,
        endpoint: meta.endpoint,
        status: "error",
        latencyMs: evidence.latencyMs,
        credits: 0,
        detail: { error: message, params: meta.params },
      });
      return null;
    }
  }

  /** Assign per-incident E1..En labels without mutating the underlying ledger ids. */
  labeled(): Evidence[] {
    return this.items.map((e, i) => ({ ...e, label: `E${i + 1}` }));
  }
}

export function labelEvidence(items: Evidence[]): Evidence[] {
  return items.map((e, i) => ({ ...e, label: `E${i + 1}` }));
}

export function evidenceByLabel(items: Evidence[], label: string): Evidence | undefined {
  return items.find((e) => e.label === label);
}
