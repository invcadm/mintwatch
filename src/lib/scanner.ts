import { addAudit, getPolicy, getTokenRow, insertEvidenceRows, insertIncident, insertSnapshot, incidentOnCooldown, latestSnapshot, markTokenScanned, newId, toToken } from "./db/queries";
import { collectToken } from "./collector";
import { composeAndVerify } from "./composer";
import { getDemoAuthority } from "./demo";
import { labelEvidence } from "./evidence";
import { prepareExitQuote } from "./exit";
import { extractFacts } from "./facts";
import { sha256, trimRaw } from "./hash";
import { investigate } from "./investigator";
import { notifyIncident } from "./notifier";
import { effectivePolicy, type Policy, type TokenPolicyOverride } from "./policy";
import { evaluateRules } from "./rules";
import { isFixtureMode } from "./coingecko";
import type { Evidence, FactMap, RuleResult, Severity } from "./types";
import type { IncidentRow, TokenRow } from "./db/queries";

export type ScanIncident = { id: string; ruleId: string; severity: string; title: string };

export type ScanResult = {
  ok: boolean;
  mint: string;
  mode: string;
  riskScore: number;
  facts: number;
  evidence: number;
  stale: boolean;
  simulated: boolean;
  incidents: ScanIncident[];
  durationMs: number;
  error?: string;
};

const running = new Map<string, Promise<ScanResult>>();

export function scanToken(mint: string, opts: { reason?: string } = {}): Promise<ScanResult> {
  const existing = running.get(mint);
  if (existing) return existing;
  const p = doScan(mint, opts.reason ?? "worker").finally(() => running.delete(mint));
  running.set(mint, p);
  return p;
}

function downgrade(severity: Severity, stale: boolean): Severity {
  if (!stale) return severity;
  if (severity === "critical") return "high";
  if (severity === "high") return "medium";
  if (severity === "medium") return "low";
  return severity;
}

function historyEvidence(prev: { id: string; fetchedAt: number; facts: FactMap }, mint: string): Evidence {
  const keys = [
    "mint_authority",
    "mint_authority_state",
    "mint_authority_present",
    "freeze_authority_state",
    "liquidity_usd",
    "top10_pct",
    "price_usd",
  ];
  const facts: FactMap = {};
  for (const key of keys) if (prev.facts[key]) facts[key] = prev.facts[key];
  const raw = trimRaw({ snapshotId: prev.id, fetchedAt: prev.fetchedAt, facts });
  return {
    id: newId("ev"),
    label: "",
    source: "system",
    endpoint: `db://snapshots/${prev.id}`,
    params: { mint, keys },
    raw,
    fetchedAt: prev.fetchedAt,
    hash: sha256(raw),
    status: "ok",
    latencyMs: 0,
    note: "Previous stored snapshot used for change detection.",
  };
}

async function doScan(mint: string, reason: string): Promise<ScanResult> {
  const started = Date.now();
  const row = await getTokenRow(mint);
  if (!row) {
    return {
      ok: false,
      mint,
      mode: "none",
      riskScore: 0,
      facts: 0,
      evidence: 0,
      stale: false,
      simulated: false,
      incidents: [],
      durationMs: 0,
      error: "Token is not in the watchlist.",
    };
  }

  const token = toToken(row);
  const basePolicy = await getPolicy();
  const rowOverride = (row.policyJson as TokenPolicyOverride | null) ?? null;
  const policyOverride = basePolicy.tokenOverrides[mint] ?? rowOverride;
  const policy = effectivePolicy(basePolicy, policyOverride);
  const prev = await latestSnapshot(mint);
  const prevFacts = prev ? (prev.facts as FactMap) : null;

  const baseMode = row.sourceMode === "rpc" ? "rpc" : row.sourceMode === "fixture" || isFixtureMode() ? "fixture" : "live";
  const authority = await getDemoAuthority(mint);
  const mode = authority && baseMode === "live" ? "demo" : baseMode;

  let collected;
  try {
    collected = await collectToken(
      { mint, name: token.name, symbol: token.symbol, decimals: token.decimals },
      { mode, demoAuthority: authority },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await addAudit({ kind: "scan", tokenMint: mint, tool: "scan", endpoint: "collect", status: "error", detail: { error: message, reason } });
    return {
      ok: false,
      mint,
      mode,
      riskScore: token.lastRiskScore ?? 0,
      facts: 0,
      evidence: 0,
      stale: true,
      simulated: mode === "fixture" || mode === "demo",
      incidents: [],
      durationMs: Date.now() - started,
      error: message,
    };
  }

  const evidence = collected.evidence;
  let history: Evidence | null = null;
  if (prev && prevFacts) {
    history = historyEvidence({ id: prev.id, fetchedAt: prev.fetchedAt, facts: prevFacts }, mint);
    evidence.push(history);
    await addAudit({
      kind: "tool",
      tokenMint: mint,
      tool: "db.previousSnapshot",
      endpoint: `db://snapshots/${prev.id}`,
      status: "ok",
      latencyMs: 0,
      detail: { fetchedAt: prev.fetchedAt },
    });
  }

  const initialEvidenceCount = evidence.length;
  const { facts, summary } = extractFacts({
    token,
    bundle: collected.bundle,
    evidence,
    policy,
    prev: prev && prevFacts && history ? { facts: prevFacts, fetchedAt: prev.fetchedAt, evidenceId: history.id } : undefined,
  });

  const stale =
    evidence.some((e) => e.stale && e.source !== "system") ||
    !facts.mint_authority_state ||
    (mode !== "rpc" && !facts.price_usd);
  const snapshot = await insertSnapshot({
    tokenMint: mint,
    facts,
    summary,
    stale,
    mode,
  });
  await insertEvidenceRows(evidence, mint, snapshot.id, null);
  await markTokenScanned(mint, summary.riskScore);

  let results: RuleResult[] = [];
  const created: ScanIncident[] = [];
  try {
    results = evaluateRules({ token, facts, policy });
  } catch (err) {
    await addAudit({
      kind: "scan",
      tokenMint: mint,
      tool: "rules.evaluate",
      endpoint: "rules",
      status: "error",
      detail: { error: err instanceof Error ? err.message : String(err), reason },
    });
  }

  for (const rule of results.filter((r) => r.triggered)) {
    const cooldownMinutes = rule.stateRule ? Math.max(policy.cooldownMinutes, 1440) : policy.cooldownMinutes;
    const since = Date.now() - cooldownMinutes * 60_000;
    if (await incidentOnCooldown(rule.dedupeKey, since)) {
      await addAudit({
        kind: "scan",
        tokenMint: mint,
        tool: "rule.cooldown",
        endpoint: rule.ruleId,
        status: "skipped",
        detail: { dedupeKey: rule.dedupeKey, cooldownMinutes },
      });
      continue;
    }

    const extra = await investigate(rule, token, collected.recorder, facts);
    Object.assign(facts, extra);
    const allEvidence = labelEvidence(collected.recorder.items);
    const simulated = mode === "fixture" || mode === "demo" || allEvidence.some((e) => e.simulated);
    const severity = downgrade(rule.severity, stale);

    const composed = await composeAndVerify(token, { ...rule, severity }, facts, allEvidence);
    if (!composed.report.ok) {
      await addAudit({
        kind: "scan",
        tokenMint: mint,
        tool: "verifier",
        endpoint: rule.ruleId,
        status: "rejected",
        detail: {
          issues: composed.report.unmatched,
          contradictions: composed.report.contradictions,
          attempts: composed.report.attempts,
        },
      });
      continue;
    }

    const claimedFactKeys = [...new Set(composed.claims.flatMap((c) => c.fact_keys))];
    const evidencedFactIds = claimedFactKeys.flatMap((key) => {
      const fact = facts[key];
      if (!fact || fact.derived) return [];
      return fact.evidence;
    });
    const sources = [...new Set(allEvidence.filter((e) => evidencedFactIds.includes(e.id)).map((e) => e.source))];
    const independent = sources.includes("coingecko") && sources.includes("solana");
    const singleSource = !independent;

    const id = newId("inc");
    const fingerprint = sha256({
      token: mint,
      rule: rule.ruleId,
      evidence: allEvidence.map((e) => e.hash),
      claims: composed.claims.map((c) => c.text),
    });
    let incident: IncidentRow;
    try {
      incident = await insertIncident({
        id,
        tokenMint: mint,
        ruleId: rule.ruleId,
        severity,
        title: rule.title,
        summary: composed.summary,
        claims: composed.claims,
        evidence: allEvidence,
        factKeys: [...new Set(composed.claims.flatMap((c) => c.fact_keys))],
        verifierReport: composed.report,
        dedupeKey: rule.dedupeKey,
        fingerprint,
        riskScore: summary.riskScore,
        sources,
        singleSource,
        simulated,
        createdAt: Date.now(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes("UNIQUE constraint failed")) {
        await addAudit({
          kind: "scan",
          tokenMint: mint,
          tool: "incident.insert",
          endpoint: rule.ruleId,
          status: "skipped",
          detail: { dedupeKey: rule.dedupeKey, reason: "duplicate incident lease/unique key" },
        });
        continue;
      }
      throw err;
    }

    const extras = collected.recorder.items.slice(initialEvidenceCount);
    await insertEvidenceRows(extras, mint, snapshot.id, id);

    created.push({ id, ruleId: rule.ruleId, severity, title: rule.title });

    try {
      await notifyIncident(incident, token, composed.claims, policy);
    } catch (err) {
      await addAudit({
        kind: "action",
        tokenMint: mint,
        incidentId: id,
        tool: "notify",
        endpoint: "telegram+discord",
        status: "error",
        detail: { error: err instanceof Error ? err.message : String(err) },
      });
    }

    if (policy.autoPrepareExit) {
      try {
        await prepareExitQuote({ token, facts, policy, incidentId: id });
      } catch (err) {
        await addAudit({
          kind: "action",
          tokenMint: mint,
          incidentId: id,
          tool: "jup.quote",
          endpoint: "auto-prepare",
          status: "error",
          detail: { error: err instanceof Error ? err.message : String(err) },
        });
      }
    }
  }

  await addAudit({
    kind: "scan",
    tokenMint: mint,
    tool: "scan",
    endpoint: "collect→facts→rules→verify",
    status: "ok",
    latencyMs: Date.now() - started,
    detail: {
      mode,
      facts: Object.keys(facts).length,
      evidence: evidence.length,
      triggered: results.filter((r) => r.triggered).map((r) => r.ruleId),
      incidents: created.length,
      stale,
      simulated: mode !== "live",
      reason,
    },
  });

  return {
    ok: true,
    mint,
    mode,
    riskScore: summary.riskScore,
    facts: Object.keys(facts).length,
    evidence: collected.recorder.items.length,
    stale,
    simulated: mode === "fixture" || mode === "demo",
    incidents: created,
    durationMs: Date.now() - started,
  };
}

export async function scanAll(opts: { reason?: string } = {}): Promise<ScanResult[]> {
  const { getTokens } = await import("./db/queries");
  const rows = await getTokens();
  const results: ScanResult[] = [];
  const started = Date.now();
  for (const row of rows) {
    try {
      results.push(await scanToken(row.mint, { reason: opts.reason ?? "worker" }));
    } catch (err) {
      results.push({
        ok: false,
        mint: row.mint,
        mode: "error",
        riskScore: 0,
        facts: 0,
        evidence: 0,
        stale: true,
        simulated: false,
        incidents: [],
        durationMs: 0,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  const { setSystemState } = await import("./db/queries");
  await setSystemState("worker:lastRun", {
    at: Date.now(),
    durationMs: Date.now() - started,
    results: results.map((r) => ({
      mint: r.mint,
      ok: r.ok,
      riskScore: r.riskScore,
      incidents: r.incidents.length,
      error: r.error ?? null,
    })),
  });
  return results;
}

export function policyForRow(row: TokenRow, policy: Policy): Policy {
  const override = policy.tokenOverrides[row.mint] ?? (row.policyJson as TokenPolicyOverride | null) ?? null;
  return effectivePolicy(policy, override);
}
