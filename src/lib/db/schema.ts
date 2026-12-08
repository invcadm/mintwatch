import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type {
  FactMap,
  SnapshotSummary,
  VerifierReport,
} from "@/lib/types";

export const tokens = sqliteTable(
  "tokens",
  {
    mint: text("mint").primaryKey(),
    symbol: text("symbol").notNull(),
    name: text("name").notNull(),
    imageUrl: text("image_url"),
    decimals: integer("decimals").notNull().default(9),
    sourceMode: text("source_mode").notNull().default("live"),
    isDemo: integer("is_demo", { mode: "boolean" }).notNull().default(false),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    createdAt: integer("created_at").notNull(),
    lastScanAt: integer("last_scan_at"),
    lastRiskScore: integer("last_risk_score"),
    policyJson: text("policy_json", { mode: "json" }).$type<Record<string, unknown>>(),
  },
  (t) => [uniqueIndex("tokens_mint_uq").on(t.mint)],
);

export const snapshots = sqliteTable(
  "snapshots",
  {
    id: text("id").primaryKey(),
    tokenMint: text("token_mint").notNull(),
    fetchedAt: integer("fetched_at").notNull(),
    facts: text("facts", { mode: "json" }).$type<FactMap>().notNull(),
    summary: text("summary", { mode: "json" }).$type<SnapshotSummary>().notNull(),
    stale: integer("stale", { mode: "boolean" }).notNull().default(false),
    mode: text("mode").notNull().default("live"),
  },
  (t) => [
    index("snapshots_token_time_idx").on(t.tokenMint, t.fetchedAt),
    index("snapshots_time_idx").on(t.fetchedAt),
  ],
);

export const evidence = sqliteTable(
  "evidence",
  {
    id: text("id").primaryKey(),
    snapshotId: text("snapshot_id"),
    incidentId: text("incident_id"),
    tokenMint: text("token_mint").notNull(),
    source: text("source").notNull(),
    endpoint: text("endpoint").notNull(),
    params: text("params", { mode: "json" }).$type<Record<string, unknown>>(),
    raw: text("raw", { mode: "json" }).$type<unknown>(),
    fetchedAt: integer("fetched_at").notNull(),
    hash: text("hash").notNull(),
    status: text("status").notNull(),
    latencyMs: integer("latency_ms").notNull().default(0),
    httpStatus: integer("http_status"),
    stale: integer("stale", { mode: "boolean" }).notNull().default(false),
    simulated: integer("simulated", { mode: "boolean" }).notNull().default(false),
    note: text("note"),
  },
  (t) => [
    index("evidence_token_time_idx").on(t.tokenMint, t.fetchedAt),
    index("evidence_incident_idx").on(t.incidentId),
  ],
);

export const incidents = sqliteTable(
  "incidents",
  {
    id: text("id").primaryKey(),
    tokenMint: text("token_mint").notNull(),
    ruleId: text("rule_id").notNull(),
    severity: text("severity").notNull(),
    status: text("status").notNull().default("open"),
    title: text("title").notNull(),
    summary: text("summary").notNull().default(""),
    claims: text("claims", { mode: "json" }).$type<unknown>(),
    evidence: text("evidence", { mode: "json" }).$type<unknown>(),
    factKeys: text("fact_keys", { mode: "json" }).$type<unknown>(),
    verifierReport: text("verifier_report", { mode: "json" }).$type<VerifierReport>(),
    dedupeKey: text("dedupe_key").notNull(),
    fingerprint: text("fingerprint").notNull(),
    riskScore: integer("risk_score").notNull().default(0),
    sources: text("sources", { mode: "json" }).$type<unknown>(),
    singleSource: integer("single_source", { mode: "boolean" }).notNull().default(false),
    simulated: integer("simulated", { mode: "boolean" }).notNull().default(false),
    notifiedAt: integer("notified_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    acknowledgedAt: integer("acknowledged_at"),
  },
  (t) => [
    index("incidents_token_time_idx").on(t.tokenMint, t.createdAt),
    index("incidents_dedupe_idx").on(t.dedupeKey, t.createdAt),
    index("incidents_status_idx").on(t.status, t.createdAt),
  ],
);

export const actions = sqliteTable(
  "actions",
  {
    id: text("id").primaryKey(),
    incidentId: text("incident_id"),
    tokenMint: text("token_mint"),
    kind: text("kind").notNull(),
    status: text("status").notNull(),
    payload: text("payload", { mode: "json" }).$type<unknown>(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("actions_incident_idx").on(t.incidentId, t.createdAt)],
);

export const auditLog = sqliteTable(
  "audit_log",
  {
    id: text("id").primaryKey(),
    ts: integer("ts").notNull(),
    kind: text("kind").notNull(),
    tokenMint: text("token_mint"),
    incidentId: text("incident_id"),
    tool: text("tool"),
    endpoint: text("endpoint"),
    status: text("status").notNull(),
    latencyMs: integer("latency_ms"),
    credits: integer("credits"),
    detail: text("detail", { mode: "json" }).$type<unknown>(),
  },
  (t) => [
    index("audit_time_idx").on(t.ts),
    index("audit_token_idx").on(t.tokenMint, t.ts),
  ],
);

export const policies = sqliteTable("policies", {
  id: text("id").primaryKey(),
  data: text("data", { mode: "json" }).$type<unknown>().notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const systemState = sqliteTable("system_state", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).$type<unknown>(),
  updatedAt: integer("updated_at").notNull(),
});
