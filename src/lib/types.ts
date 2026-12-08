/** Shared domain types. No runtime dependencies, safe to import anywhere. */

export type Severity = "critical" | "high" | "medium" | "low" | "info";

export type EvidenceSource = "coingecko" | "solana" | "jupiter" | "demo" | "system";

export type Evidence = {
  /** Stable internal id. */
  id: string;
  /** Per-incident citation label, e.g. E1. Assigned at composition time. */
  label: string;
  source: EvidenceSource;
  /** Human-readable endpoint or instruction, e.g. GET /onchain/.../info. */
  endpoint: string;
  params: Record<string, unknown>;
  /** Raw response, kept verbatim for provenance. */
  raw: unknown;
  fetchedAt: number;
  /** sha256 of canonical JSON(raw). */
  hash: string;
  status: "ok" | "error";
  latencyMs: number;
  httpStatus?: number;
  /** Set for stale cache hits or replayed fixtures. */
  stale?: boolean;
  simulated?: boolean;
  note?: string;
};

export type FactUnit =
  | "usd"
  | "pct"
  | "bps"
  | "count"
  | "score"
  | "ratio"
  | "token"
  | "plain"
  | "text"
  | "bool";

export type Fact = {
  key: string;
  label: string;
  value: number | string | boolean;
  unit: FactUnit;
  /** Deterministic rendering used in templates and verified text. */
  display: string;
  evidence: string[];
  method: string;
  derived?: boolean;
  capturedAt: number;
  /** Which window the fact refers to, for temporal-claim checking. */
  window?: "1h" | "24h" | "7d" | "live";
};

export type FactMap = Record<string, Fact>;

export type Claim = {
  text_template: string;
  fact_keys: string[];
  evidence_ids: string[];
};

export type ComposerOutput = { claims: Claim[] };

export type IncidentClaim = {
  index: number;
  template: string;
  text: string;
  fact_keys: string[];
  evidence_ids: string[];
  ok: boolean;
};

export type VerifierIssue = {
  claimIndex: number;
  token: string;
  reason: string;
};

export type VerifierCheck = {
  name: string;
  pass: boolean;
  detail: string;
};

export type VerifierReport = {
  ok: boolean;
  claimsReviewed: number;
  matched: string[];
  unmatched: VerifierIssue[];
  contradictions: VerifierIssue[];
  claims: IncidentClaim[];
  checks: VerifierCheck[];
  model: string;
  promptHash: string;
  attempts: number;
  fallbackUsed: boolean;
  createdAt: number;
};

export type RuleResult = {
  ruleId: string;
  triggered: boolean;
  severity: Severity;
  title: string;
  dedupeKey: string;
  reason: string;
  factKeys: string[];
  evidenceIds: string[];
  scoreImpact: number;
  /** Persistent conditions dedupe for 24h instead of the normal cooldown. */
  stateRule?: boolean;
};

export type SnapshotSummary = {
  priceUsd: number | null;
  liquidityUsd: number | null;
  top10Pct: number | null;
  riskScore: number;
  change1hPct: number | null;
  change24hPct: number | null;
  poolName: string | null;
  poolAddress: string | null;
  priceSeries: { t: number; c: number }[];
  holdersSeries: { t: number; v: number }[];
  holdersDistribution: Record<string, number>;
  topHolders: { rank: number; address: string; percentage: number; valueUsd: number | null }[];
  gtScore: number | null;
  gtVerified: boolean;
  cexPriceUsd: number | null;
  holderCount: number | null;
  volume24hUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
};

export type Token = {
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  decimals: number;
  sourceMode: "live" | "fixture" | "rpc";
  isDemo: boolean;
  enabled: boolean;
  createdAt: number;
  lastScanAt: number | null;
  lastRiskScore: number | null;
};

export type AgencySeverity = Severity;

export const SEVERITY_ORDER: Severity[] = ["critical", "high", "medium", "low", "info"];

export function severityRank(s: Severity): number {
  return SEVERITY_ORDER.indexOf(s);
}

export function highestSeverity(list: Severity[]): Severity {
  let best: Severity = "info";
  for (const s of list) if (severityRank(s) < severityRank(best)) best = s;
  return best;
}
