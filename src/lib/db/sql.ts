/**
 * Idempotent DDL. The app must boot on a clean clone with no migration step,
 * so the schema is created on first database access and `npm run db:migrate`
 * simply invokes the same statements. Drizzle owns the query layer.
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS tokens (
  mint TEXT PRIMARY KEY NOT NULL,
  symbol TEXT NOT NULL,
  name TEXT NOT NULL,
  image_url TEXT,
  decimals INTEGER NOT NULL DEFAULT 9,
  source_mode TEXT NOT NULL DEFAULT 'live',
  is_demo INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  last_scan_at INTEGER,
  last_risk_score INTEGER,
  policy_json TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS tokens_mint_uq ON tokens (mint);

CREATE TABLE IF NOT EXISTS snapshots (
  id TEXT PRIMARY KEY NOT NULL,
  token_mint TEXT NOT NULL,
  fetched_at INTEGER NOT NULL,
  facts TEXT NOT NULL,
  summary TEXT NOT NULL,
  stale INTEGER NOT NULL DEFAULT 0,
  mode TEXT NOT NULL DEFAULT 'live'
);
CREATE INDEX IF NOT EXISTS snapshots_token_time_idx ON snapshots (token_mint, fetched_at);
CREATE INDEX IF NOT EXISTS snapshots_time_idx ON snapshots (fetched_at);

CREATE TABLE IF NOT EXISTS evidence (
  id TEXT PRIMARY KEY NOT NULL,
  snapshot_id TEXT,
  incident_id TEXT,
  token_mint TEXT NOT NULL,
  source TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  params TEXT,
  raw TEXT,
  fetched_at INTEGER NOT NULL,
  hash TEXT NOT NULL,
  status TEXT NOT NULL,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  http_status INTEGER,
  stale INTEGER NOT NULL DEFAULT 0,
  simulated INTEGER NOT NULL DEFAULT 0,
  note TEXT
);
CREATE INDEX IF NOT EXISTS evidence_token_time_idx ON evidence (token_mint, fetched_at);
CREATE INDEX IF NOT EXISTS evidence_incident_idx ON evidence (incident_id);

CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY NOT NULL,
  token_mint TEXT NOT NULL,
  rule_id TEXT NOT NULL,
  severity TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  claims TEXT,
  evidence TEXT,
  fact_keys TEXT,
  verifier_report TEXT,
  dedupe_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  risk_score INTEGER NOT NULL DEFAULT 0,
  sources TEXT,
  single_source INTEGER NOT NULL DEFAULT 0,
  simulated INTEGER NOT NULL DEFAULT 0,
  notified_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  acknowledged_at INTEGER
);
CREATE INDEX IF NOT EXISTS incidents_token_time_idx ON incidents (token_mint, created_at);
CREATE INDEX IF NOT EXISTS incidents_dedupe_idx ON incidents (dedupe_key, created_at);
CREATE INDEX IF NOT EXISTS incidents_status_idx ON incidents (status, created_at);

CREATE TABLE IF NOT EXISTS actions (
  id TEXT PRIMARY KEY NOT NULL,
  incident_id TEXT,
  token_mint TEXT,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  payload TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS actions_incident_idx ON actions (incident_id, created_at);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY NOT NULL,
  ts INTEGER NOT NULL,
  kind TEXT NOT NULL,
  token_mint TEXT,
  incident_id TEXT,
  tool TEXT,
  endpoint TEXT,
  status TEXT NOT NULL,
  latency_ms INTEGER,
  credits INTEGER,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS audit_time_idx ON audit_log (ts);
CREATE INDEX IF NOT EXISTS audit_token_idx ON audit_log (token_mint, ts);

CREATE TABLE IF NOT EXISTS policies (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS system_state (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT,
  updated_at INTEGER NOT NULL
);
`;
