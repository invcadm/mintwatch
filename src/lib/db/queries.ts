import { and, count, desc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { db, sqlite } from "./index";
import {
  actions,
  auditLog,
  evidence,
  incidents,
  policies,
  snapshots,
  systemState,
  tokens,
} from "./schema";
import { DEFAULT_POLICY, ThresholdsSchema, sanitizeTokenOverrides, type Policy, type TokenPolicyOverride } from "@/lib/policy";
import type {
  Evidence,
  FactMap,
  IncidentClaim,
  SnapshotSummary,
  Token,
  VerifierReport,
} from "@/lib/types";

export type TokenRow = typeof tokens.$inferSelect;
export type SnapshotRow = typeof snapshots.$inferSelect;
export type IncidentRow = typeof incidents.$inferSelect;
export type AuditRow = typeof auditLog.$inferSelect;

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

export function toToken(row: TokenRow): Token {
  return {
    mint: row.mint,
    symbol: row.symbol.replace(/^\$/, "").toUpperCase(),
    name: row.name,
    imageUrl: row.imageUrl,
    decimals: row.decimals,
    sourceMode: (row.sourceMode as Token["sourceMode"]) ?? "live",
    isDemo: row.isDemo,
    enabled: row.enabled,
    createdAt: row.createdAt,
    lastScanAt: row.lastScanAt,
    lastRiskScore: row.lastRiskScore,
  };
}

export async function getTokens(includeDisabled = false): Promise<TokenRow[]> {
  const q = db.select().from(tokens);
  const rows = includeDisabled
    ? await q.orderBy(tokens.createdAt)
    : await q.where(eq(tokens.enabled, true)).orderBy(tokens.createdAt);
  return rows;
}

export async function getTokenRow(mint: string): Promise<TokenRow | null> {
  const [row] = await db.select().from(tokens).where(eq(tokens.mint, mint)).limit(1);
  return row ?? null;
}

export async function upsertToken(input: {
  mint: string;
  symbol: string;
  name: string;
  imageUrl?: string | null;
  decimals?: number;
  sourceMode?: string;
  isDemo?: boolean;
  policy?: TokenPolicyOverride | null;
}): Promise<void> {
  const symbol = input.symbol.replace(/^\$/, "").toUpperCase();
  await db
    .insert(tokens)
    .values({
      mint: input.mint,
      symbol,
      name: input.name,
      imageUrl: input.imageUrl ?? null,
      decimals: input.decimals ?? 9,
      sourceMode: input.sourceMode ?? "live",
      isDemo: input.isDemo ?? false,
      createdAt: Date.now(),
      policyJson: (input.policy ?? null) as unknown as Record<string, unknown> | null,
    })
    .onConflictDoUpdate({
      target: tokens.mint,
      set: {
        symbol,
        name: input.name,
        imageUrl: input.imageUrl ?? null,
        decimals: input.decimals ?? 9,
        sourceMode: input.sourceMode ?? "live",
        enabled: true,
      },
    });
}

export async function setTokenEnabled(mint: string, enabled: boolean): Promise<void> {
  await db.update(tokens).set({ enabled }).where(eq(tokens.mint, mint));
}

export async function markTokenScanned(mint: string, riskScore: number, at = Date.now()): Promise<void> {
  await db
    .update(tokens)
    .set({ lastScanAt: at, lastRiskScore: riskScore })
    .where(eq(tokens.mint, mint));
}

export async function latestSnapshot(mint: string): Promise<SnapshotRow | null> {
  const [row] = await db
    .select()
    .from(snapshots)
    .where(eq(snapshots.tokenMint, mint))
    .orderBy(desc(snapshots.fetchedAt))
    .limit(1);
  return row ?? null;
}

export async function previousSnapshot(mint: string, before: number): Promise<SnapshotRow | null> {
  const [row] = await db
    .select()
    .from(snapshots)
    .where(and(eq(snapshots.tokenMint, mint), lt(snapshots.fetchedAt, before)))
    .orderBy(desc(snapshots.fetchedAt))
    .limit(1);
  return row ?? null;
}

export async function snapshotsFor(mint: string, limit = 40): Promise<SnapshotRow[]> {
  return db
    .select()
    .from(snapshots)
    .where(eq(snapshots.tokenMint, mint))
    .orderBy(desc(snapshots.fetchedAt))
    .limit(limit);
}

export async function insertSnapshot(input: {
  tokenMint: string;
  facts: FactMap;
  summary: SnapshotSummary;
  stale: boolean;
  mode: string;
  fetchedAt?: number;
}): Promise<SnapshotRow> {
  const row = {
    id: newId("snap"),
    tokenMint: input.tokenMint,
    fetchedAt: input.fetchedAt ?? Date.now(),
    facts: input.facts,
    summary: input.summary,
    stale: input.stale,
    mode: input.mode,
  };
  await db.insert(snapshots).values(row);
  return row as SnapshotRow;
}

export async function insertEvidenceRows(
  rows: Evidence[],
  tokenMint: string,
  snapshotId: string | null,
  incidentId: string | null,
): Promise<void> {
  if (!rows.length) return;
  await db.insert(evidence).values(
    rows.map((e) => ({
      id: e.id,
      snapshotId,
      incidentId,
      tokenMint,
      source: e.source,
      endpoint: e.endpoint,
      params: e.params,
      raw: e.raw,
      fetchedAt: e.fetchedAt,
      hash: e.hash,
      status: e.status,
      latencyMs: e.latencyMs,
      httpStatus: e.httpStatus ?? null,
      stale: e.stale ?? false,
      simulated: e.simulated ?? false,
      note: e.note ?? null,
    })),
  );
}

export async function evidenceForSnapshot(snapshotId: string): Promise<Evidence[]> {
  const rows = await db
    .select()
    .from(evidence)
    .where(eq(evidence.snapshotId, snapshotId))
    .orderBy(evidence.fetchedAt);
  return rows.map((r) => rowToEvidence(r));
}

export function rowToEvidence(r: typeof evidence.$inferSelect): Evidence {
  return {
    id: r.id,
    label: "",
    source: r.source as Evidence["source"],
    endpoint: r.endpoint,
    params: (r.params ?? {}) as Record<string, unknown>,
    raw: r.raw,
    fetchedAt: r.fetchedAt,
    hash: r.hash,
    status: r.status as "ok" | "error",
    latencyMs: r.latencyMs,
    httpStatus: r.httpStatus ?? undefined,
    stale: r.stale,
    simulated: r.simulated,
    note: r.note ?? undefined,
  };
}

export async function recentIncidents(limit = 30, opts: { openOnly?: boolean; mint?: string } = {}): Promise<IncidentRow[]> {
  const conditions = [];
  if (opts.openOnly) conditions.push(eq(incidents.status, "open"));
  if (opts.mint) conditions.push(eq(incidents.tokenMint, opts.mint));
  const q = db.select().from(incidents);
  const rows = conditions.length
    ? await q.where(and(...conditions)).orderBy(desc(incidents.createdAt)).limit(limit)
    : await q.orderBy(desc(incidents.createdAt)).limit(limit);
  return rows;
}

export async function incidentById(id: string): Promise<IncidentRow | null> {
  const [row] = await db.select().from(incidents).where(eq(incidents.id, id)).limit(1);
  return row ?? null;
}

export async function incidentOnCooldown(dedupeKey: string, since: number): Promise<boolean> {
  const [row] = await db
    .select({ n: count() })
    .from(incidents)
    .where(and(eq(incidents.dedupeKey, dedupeKey), gte(incidents.createdAt, since)))
    .limit(1);
  return (row?.n ?? 0) > 0;
}

export async function insertIncident(input: {
  id: string;
  tokenMint: string;
  ruleId: string;
  severity: string;
  title: string;
  summary: string;
  claims: IncidentClaim[];
  evidence: Evidence[];
  factKeys: string[];
  verifierReport: VerifierReport;
  dedupeKey: string;
  fingerprint: string;
  riskScore: number;
  sources: string[];
  singleSource: boolean;
  simulated: boolean;
  createdAt?: number;
}): Promise<IncidentRow> {
  const now = input.createdAt ?? Date.now();
  const row = {
    id: input.id,
    tokenMint: input.tokenMint,
    ruleId: input.ruleId,
    severity: input.severity,
    status: "open",
    title: input.title,
    summary: input.summary,
    claims: input.claims,
    evidence: input.evidence,
    factKeys: input.factKeys,
    verifierReport: input.verifierReport,
    dedupeKey: input.dedupeKey,
    fingerprint: input.fingerprint,
    riskScore: input.riskScore,
    sources: input.sources,
    singleSource: input.singleSource,
    simulated: input.simulated,
    createdAt: now,
    updatedAt: now,
  };
  await db.insert(incidents).values(row);
  return row as unknown as IncidentRow;
}

export async function setIncidentStatus(id: string, status: string): Promise<void> {
  const now = Date.now();
  await db
    .update(incidents)
    .set({
      status,
      updatedAt: now,
      acknowledgedAt: status === "acknowledged" ? now : undefined,
    })
    .where(eq(incidents.id, id));
}

export async function markIncidentNotified(id: string): Promise<void> {
  await db.update(incidents).set({ notifiedAt: Date.now(), updatedAt: Date.now() }).where(eq(incidents.id, id));
}

export async function insertAction(input: {
  incidentId?: string | null;
  tokenMint?: string | null;
  kind: string;
  status: string;
  payload?: unknown;
}): Promise<string> {
  const id = newId("act");
  await db.insert(actions).values({
    id,
    incidentId: input.incidentId ?? null,
    tokenMint: input.tokenMint ?? null,
    kind: input.kind,
    status: input.status,
    payload: input.payload ?? null,
    createdAt: Date.now(),
  });
  return id;
}

export async function actionsForIncident(incidentId: string) {
  return db.select().from(actions).where(eq(actions.incidentId, incidentId)).orderBy(desc(actions.createdAt));
}

export async function addAudit(input: {
  kind: string;
  tokenMint?: string | null;
  incidentId?: string | null;
  tool?: string | null;
  endpoint?: string | null;
  status: string;
  latencyMs?: number | null;
  credits?: number | null;
  detail?: unknown;
}): Promise<void> {
  await db.insert(auditLog).values({
    id: newId("log"),
    ts: Date.now(),
    kind: input.kind,
    tokenMint: input.tokenMint ?? null,
    incidentId: input.incidentId ?? null,
    tool: input.tool ?? null,
    endpoint: input.endpoint ?? null,
    status: input.status,
    latencyMs: input.latencyMs ?? null,
    credits: input.credits ?? null,
    detail: input.detail ?? null,
  });
}

export async function recentAudit(limit = 120) {
  return db.select().from(auditLog).orderBy(desc(auditLog.ts)).limit(limit);
}

export async function auditStats() {
  const since = Date.now() - 24 * 60 * 60 * 1000;
  const [totals] = await db
    .select({
      calls: count(),
      errors: sql<number>`sum(case when ${auditLog.status} = 'error' then 1 else 0 end)`,
      avgLatency: sql<number>`avg(${auditLog.latencyMs})`,
    })
    .from(auditLog)
    .where(gte(auditLog.ts, since));
  const [credits] = await db
    .select({ total: sql<number>`sum(${auditLog.credits})` })
    .from(auditLog)
    .where(gte(auditLog.ts, since));
  return {
    calls: totals?.calls ?? 0,
    errors: totals?.errors ?? 0,
    avgLatency: Math.round(totals?.avgLatency ?? 0),
    credits: credits?.total ?? 0,
  };
}

export async function getSystemState<T = unknown>(key: string): Promise<T | null> {
  const [row] = await db.select().from(systemState).where(eq(systemState.key, key)).limit(1);
  return (row?.value ?? null) as T | null;
}

export async function setSystemState(key: string, value: unknown): Promise<void> {
  await db
    .insert(systemState)
    .values({ key, value, updatedAt: Date.now() })
    .onConflictDoUpdate({ target: systemState.key, set: { value, updatedAt: Date.now() } });
}

/**
 * Atomic cross-process lease. A read-then-write check is racy under two
 * workers, so the decision and upsert run inside BEGIN IMMEDIATE.
 */
export function acquireSystemLock(
  key: string,
  ttlMs: number,
  pid = process.pid,
): { acquired: boolean; id: string } {
  const now = Date.now();
  const id = `${pid}-${now}`;
  const payload = JSON.stringify({ id, pid, expiresAt: now + ttlMs });
  const tx = sqlite.transaction(() => {
    const row = sqlite.prepare("SELECT value FROM system_state WHERE key = ?").get(key) as { value?: string | null } | undefined;
    if (row?.value) {
      try {
        const current = JSON.parse(row.value) as { expiresAt?: number };
        if (typeof current.expiresAt === "number" && current.expiresAt > now) return false;
      } catch {
        // Corrupt lease is treated as expired.
      }
    }
    sqlite
      .prepare(
        "INSERT INTO system_state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
      )
      .run(key, payload, now);
    return true;
  });
  return { acquired: tx.immediate(), id };
}

export function renewSystemLock(key: string, id: string, ttlMs: number, pid = process.pid): boolean {
  const now = Date.now();
  const payload = JSON.stringify({ id, pid, expiresAt: now + ttlMs });
  return Boolean(
    sqlite
      .prepare("UPDATE system_state SET value = ?, updated_at = ? WHERE key = ? AND json_extract(value, '$.id') = ?")
      .run(payload, now, key, id).changes,
  );
}

export function releaseSystemLock(key: string, id: string): void {
  sqlite.prepare("DELETE FROM system_state WHERE key = ? AND json_extract(value, '$.id') = ?").run(key, id);
}

export async function getPolicy(): Promise<Policy> {
  const [row] = await db.select().from(policies).where(eq(policies.id, "global")).limit(1);
  if (!row) {
    await db
      .insert(policies)
      .values({ id: "global", data: DEFAULT_POLICY, updatedAt: Date.now() })
      .onConflictDoNothing();
    return DEFAULT_POLICY;
  }
  const data = (row.data ?? {}) as Partial<Policy>;
  const thresholdInput =
    data.thresholds && typeof data.thresholds === "object" ? { ...DEFAULT_POLICY.thresholds, ...data.thresholds } : DEFAULT_POLICY.thresholds;
  const parsedThresholds = ThresholdsSchema.safeParse(thresholdInput);
  const numeric = (value: unknown, fallback: number, min: number, max: number): number => {
    if (value === null || value === undefined || value === "") return fallback;
    const n = typeof value === "number" ? value : Number(value);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  const bool = (value: unknown, fallback: boolean): boolean => (typeof value === "boolean" ? value : fallback);
  const rules: Record<string, boolean> = {};
  if (data.rules && typeof data.rules === "object") {
    for (const [key, value] of Object.entries(data.rules)) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
      if (key.length <= 64 && typeof value === "boolean") rules[key] = value;
    }
  }
  const channels = data.channels && typeof data.channels === "object" ? data.channels : DEFAULT_POLICY.channels;
  return {
    thresholds: parsedThresholds.success ? parsedThresholds.data : DEFAULT_POLICY.thresholds,
    cooldownMinutes: numeric(data.cooldownMinutes, DEFAULT_POLICY.cooldownMinutes, 1, 1440),
    scanIntervalSeconds: numeric(data.scanIntervalSeconds, DEFAULT_POLICY.scanIntervalSeconds, 30, 3600),
    staleAfterSeconds: numeric(data.staleAfterSeconds, DEFAULT_POLICY.staleAfterSeconds, 30, 3600),
    channels: {
      telegram: bool(channels.telegram, DEFAULT_POLICY.channels.telegram),
      discord: bool(channels.discord, DEFAULT_POLICY.channels.discord),
    },
    autoPrepareExit: bool(data.autoPrepareExit, DEFAULT_POLICY.autoPrepareExit),
    exitQuoteUsd: numeric(data.exitQuoteUsd, DEFAULT_POLICY.exitQuoteUsd, 10, 10_000_000),
    rules: { ...DEFAULT_POLICY.rules, ...rules },
    tokenOverrides: sanitizeTokenOverrides(data.tokenOverrides),
  };
}

export async function savePolicy(policy: Policy): Promise<void> {
  await db
    .insert(policies)
    .values({ id: "global", data: policy, updatedAt: Date.now() })
    .onConflictDoUpdate({ target: policies.id, set: { data: policy, updatedAt: Date.now() } });
}

export async function dashboardStats() {
  const since = Date.now() - 24 * 60 * 60 * 1000;
  const [scanCount] = await db.select({ n: count() }).from(snapshots).where(gte(snapshots.fetchedAt, since));
  const [evidenceCount] = await db.select({ n: count() }).from(evidence);
  const [openCount] = await db
    .select({ n: count() })
    .from(incidents)
    .where(eq(incidents.status, "open"));
  const [incidentCount] = await db.select({ n: count() }).from(incidents);
  return {
    scans24h: scanCount?.n ?? 0,
    evidenceCount: evidenceCount?.n ?? 0,
    openIncidents: openCount?.n ?? 0,
    totalIncidents: incidentCount?.n ?? 0,
  };
}

export async function incidentCountsForTokens(): Promise<Record<string, number>> {
  const rows = await db
    .select({ mint: incidents.tokenMint, n: count() })
    .from(incidents)
    .where(eq(incidents.status, "open"))
    .groupBy(incidents.tokenMint);
  return Object.fromEntries(rows.map((r) => [r.mint, r.n]));
}

export async function purgeDemoData(): Promise<void> {
  const demoRows = await db.select({ mint: tokens.mint }).from(tokens).where(eq(tokens.isDemo, true));
  for (const { mint } of demoRows) {
    await db.delete(incidents).where(eq(incidents.tokenMint, mint));
    await db.delete(snapshots).where(eq(snapshots.tokenMint, mint));
    await db.delete(evidence).where(eq(evidence.tokenMint, mint));
    await db.delete(tokens).where(eq(tokens.mint, mint));
  }
}

/**
 * Bound the raw ledger. Incidents embed their evidence JSON, so pruning
 * snapshot-linked reads never breaks an incident's provenance.
 */
export async function pruneOlderThan(cutoff: number): Promise<{ snapshots: number; evidence: number; audit: number }> {
  const snapshotResult = await db.delete(snapshots).where(lt(snapshots.fetchedAt, cutoff));
  const evidenceResult = await db
    .delete(evidence)
    .where(and(lt(evidence.fetchedAt, cutoff), isNull(evidence.incidentId)));
  const auditResult = await db.delete(auditLog).where(lt(auditLog.ts, cutoff));
  return {
    snapshots: snapshotResult.changes,
    evidence: evidenceResult.changes,
    audit: auditResult.changes,
  };
}
