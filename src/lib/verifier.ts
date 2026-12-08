import type {
  Claim,
  ComposerOutput,
  Evidence,
  Fact,
  FactMap,
  IncidentClaim,
  VerifierCheck,
  VerifierIssue,
  VerifierReport,
} from "./types";

const TOLERANCE = 0.005;

export function renderTemplate(template: string, facts: FactMap): { text: string; missing: string[] } {
  const missing: string[] = [];
  const text = template.replace(/\{\{fact:([a-zA-Z0-9_]+)\}\}/g, (_m, key: string) => {
    const fact = facts[key];
    if (!fact) {
      missing.push(key);
      return `{{fact:${key}}}`;
    }
    return fact.display;
  });
  return { text, missing };
}

export function slotKeys(template: string): string[] {
  const out: string[] = [];
  for (const m of template.matchAll(/\{\{fact:([a-zA-Z0-9_]+)\}\}/g)) out.push(m[1]);
  return out;
}

type NumToken = {
  raw: string;
  value: number;
  unit: "usd" | "pct" | "bps" | "scaled" | "plain";
  start: number;
};

const TIME_WORDS = /\b\d+(?:\.\d+)?\s*(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?)\b/gi;
const TIME_SHORT = /\b\d+(?:\.\d+)?\s*(?:h|hr|hrs|d|w)\b/gi;
const BASE58 = /[1-9A-HJ-NP-Za-km-z]{32,44}/g;
const CITATION = /\[E\d+\]/g;

/**
 * Extract candidate numeric claims from rendered prose. Addresses, citations,
 * numeric labels (`top-10`) and time expressions are removed first, so the
 * verifier only judges numbers that purport to be measurements.
 */
export function tokenizeNumbers(text: string): NumToken[] {
  const cleaned = text
    .replace(CITATION, " ")
    .replace(BASE58, " ")
    .replace(/\btop[\s-]?10\b/gi, "top-ten")
    .replace(TIME_WORDS, " ")
    .replace(TIME_SHORT, " ")
    .replace(/`/g, " ");

  const re = /(?<![A-Za-z0-9_])[-+]?\$?\s?\d[\d,]*(?:\.\d+)?\s?(?:[kKmMbB](?![A-Za-z])|bps\b|%)?/g;
  const out: NumToken[] = [];
  for (const m of cleaned.matchAll(re)) {
    const raw = m[0].trim();
    if (!raw || !/\d/.test(raw)) continue;
    const parsed = parseNumberToken(raw);
    if (!parsed) continue;
    out.push({ raw, ...parsed, start: m.index ?? 0 });
  }
  return out;
}

function parseNumberToken(raw: string): { value: number; unit: NumToken["unit"] } | null {
  const isUsd = raw.includes("$");
  const isPct = raw.trim().endsWith("%");
  const isBps = /\bbps\b/i.test(raw);
  const suffixMatch = raw.match(/([kKmMbB])(?![A-Za-z])/);
  const suffix = suffixMatch?.[1]?.toLowerCase();
  let numeric = raw.replace(/[$,\s%]/g, "").replace(/bps/gi, "");
  if (suffix) numeric = numeric.slice(0, -1);
  const n = Number(numeric);
  if (!Number.isFinite(n)) return null;
  const multiplier = suffix === "k" ? 1e3 : suffix === "m" ? 1e6 : suffix === "b" ? 1e9 : 1;
  const value = n * multiplier;
  if (isBps) return { value, unit: "bps" };
  if (isPct) return { value, unit: "pct" };
  if (isUsd) return { value, unit: "usd" };
  if (suffix) return { value, unit: "scaled" };
  return { value, unit: "plain" };
}

function relativeMatch(a: number, b: number): boolean {
  const diff = Math.abs(a - b);
  return diff <= Math.max(Math.abs(b) * TOLERANCE, 1e-9);
}

function compatible(fact: Fact, token: NumToken): boolean {
  if (fact.unit === "usd") return token.unit === "usd";
  if (fact.unit === "pct") return token.unit === "pct" || token.unit === "bps";
  if (fact.unit === "bps") return token.unit === "bps" || token.unit === "pct";
  if (token.unit === "usd" || token.unit === "pct" || token.unit === "bps") return false;
  return ["count", "score", "ratio", "token", "plain"].includes(fact.unit);
}

function matchesFact(fact: Fact, token: NumToken): boolean {
  if (!compatible(fact, token)) return false;
  const value = typeof fact.value === "number" ? fact.value : Number(fact.value);
  if (!Number.isFinite(value)) return false;
  if (fact.unit === "bps" && token.unit === "pct") return relativeMatch(token.value * 100, value);
  if (fact.unit === "pct" && token.unit === "bps") return relativeMatch(token.value / 100, value);
  return relativeMatch(token.value, value);
}

function claimsTemporalClaim(text: string): { phrase: string; window: "1h" | "24h" | "7d" | "unsupported" } | null {
  const t = text.toLowerCase();
  if (/\b(today|yesterday|tomorrow|last week|last month)\b/.test(t)) return { phrase: "relative day/week", window: "unsupported" };
  if (/\b(last|past|previous)\s+(hour|1h)\b/.test(t) || /\bin\s+the\s+last\s+hour\b/.test(t)) return { phrase: "last hour", window: "1h" };
  if (/\b(last|past|previous)\s+(24\s*hours?|day)\b/.test(t) || /\bover\s+the\s+past\s+day\b/.test(t)) return { phrase: "past 24 hours", window: "24h" };
  if (/\b(last|past|previous)\s+(week|7\s*days?)\b/.test(t)) return { phrase: "past week", window: "7d" };
  return null;
}

function hasContradiction(text: string, facts: FactMap): string | null {
  const mintPresent = numericOrBool(facts.mint_authority_present);
  const freezePresent = numericOrBool(facts.freeze_authority_present);
  // Judge source-qualified statements separately: "CoinGecko reports absent"
  // is not a contradiction with the RPC fact, it is exactly the conflict we log.
  const sentences = text.split(/(?<=[.!?])\s+/);
  for (const sentence of sentences) {
    const t = sentence.toLowerCase();
    const cgQualified = /coingecko|coin gecko/.test(t);
    if (mintPresent !== null && /\bmint\b/.test(t) && /authority/.test(t) && !cgQualified) {
      if (mintPresent === true && (/(no|without)\s+(mint\s+)?authority/.test(t) || /mint\s+authority\s+(is|was|has\s+been)?\s*(revoked|renounced|disabled|removed)/.test(t) || /mint\s+authority\s+(is|was)\s+absent/.test(t))) {
        return "Text says mint authority is absent/revoked, but the RPC fact says it is present.";
      }
      if (mintPresent === false && /mint\s+authority\s+(is|remains|was|has\s+been)?\s*(present|active|enabled|reactivated|rotated)/.test(t)) {
        return "Text says mint authority is present/active, but the RPC fact says it is absent.";
      }
    }
    if (freezePresent !== null && /freeze/.test(t) && !cgQualified) {
      if (freezePresent === true && /freeze\s+authority\s+(is|was|has\s+been)?\s*(revoked|renounced|disabled|removed|absent)/.test(t)) {
        return "Text says the freeze authority is gone, but the RPC fact says it is present.";
      }
      if (freezePresent === false && /freeze\s+authority\s+(is|remains|was)?\s*(present|active|enabled)/.test(t)) {
        return "Text says the freeze authority is present, but the RPC fact says it is absent.";
      }
    }
    // CoinGecko-qualified statements are reporting the other source, not asserting
    // the RPC state; the disagreement is a finding, not a contradiction.
  }
  return null;
}

function numericOrBool(fact: Fact | undefined): boolean | null {
  if (!fact) return null;
  if (typeof fact.value === "boolean") return fact.value;
  if (fact.value === "present") return true;
  if (fact.value === "absent") return false;
  return null;
}

export type VerifyInput = {
  output: ComposerOutput;
  facts: FactMap;
  evidence: Evidence[];
  model: string;
  promptHash: string;
  attempts?: number;
  fallbackUsed?: boolean;
};

/**
 * The verifier is the product's reliability boundary. It does not trust the
 * composer: slots are rendered from facts, every numeric token must match a
 * cited fact within 0.5% relative tolerance, and every claim needs evidence.
 */
export function verifyClaims(input: VerifyInput): VerifierReport {
  const { output, facts, evidence } = input;
  const evidenceLabels = new Set(evidence.map((e) => e.label));
  const evidenceById = new Map(evidence.map((e) => [e.id, e]));
  const matched: string[] = [];
  const unmatched: VerifierIssue[] = [];
  const contradictions: VerifierIssue[] = [];
  const claims: IncidentClaim[] = [];

  const coverageIssues = 0;
  let evidenceIssues = 0;
  let slotIssues = 0;
  let citationIssues = 0;
  let temporalIssues = 0;

  if (!Array.isArray(output.claims) || output.claims.length === 0) {
    return {
      ok: false,
      claimsReviewed: 0,
      matched: [],
      unmatched: [{ claimIndex: -1, token: "", reason: "Composer returned no claims." }],
      contradictions: [],
      claims: [],
      checks: [{ name: "Claims present", pass: false, detail: "No claims were produced." }],
      model: input.model,
      promptHash: input.promptHash,
      attempts: input.attempts ?? 1,
      fallbackUsed: input.fallbackUsed ?? false,
      createdAt: Date.now(),
    };
  }

  output.claims.forEach((claim: Claim, index: number) => {
    const claimIssues: string[] = [];
    const declared = new Set(claim.fact_keys ?? []);

    // Evidence contract -------------------------------------------------------
    if (!Array.isArray(claim.evidence_ids) || claim.evidence_ids.length === 0) {
      evidenceIssues += 1;
      claimIssues.push("Claim has no evidence citations.");
    }
    for (const label of claim.evidence_ids ?? []) {
      if (!evidenceLabels.has(label)) {
        evidenceIssues += 1;
        claimIssues.push(`Citation ${label} is not in the incident evidence set.`);
      }
    }

    // Slot contract -----------------------------------------------------------
    const slots = slotKeys(claim.text_template ?? "");
    const missing: string[] = [];
    for (const key of slots) {
      if (!facts[key]) missing.push(key);
      if (!declared.has(key)) claimIssues.push(`Slot {{fact:${key}}} is not declared in fact_keys.`);
    }
    for (const key of declared) {
      if (!facts[key]) claimIssues.push(`Unknown fact key ${key}.`);
    }
    if (missing.length) {
      slotIssues += 1;
      claimIssues.push(`Unresolved slots: ${missing.join(", ")}.`);
    }

    const { text } = renderTemplate(claim.text_template ?? "", facts);

    // Citation coverage: every declared fact needs one of its evidence rows.
    for (const key of declared) {
      const fact = facts[key];
      if (!fact) continue;
      const factEvidenceLabels = fact.evidence
        .map((id) => evidenceById.get(id)?.label)
        .filter((l): l is string => Boolean(l));
      const cited = (claim.evidence_ids ?? []).some((l) => factEvidenceLabels.includes(l));
      if (!cited) {
        citationIssues += 1;
        claimIssues.push(`Fact ${key} is not covered by the claim's citations.`);
      }
    }

    // Numeric grounding ------------------------------------------------------
    for (const token of tokenizeNumbers(text)) {
      let hit: string | null = null;
      for (const key of declared) {
        const fact = facts[key];
        if (fact && matchesFact(fact, token)) {
          hit = key;
          break;
        }
      }
      if (hit) {
        matched.push(`${token.raw} → ${hit}`);
      } else {
        unmatched.push({
          claimIndex: index,
          token: token.raw,
          reason: "No declared fact matches this value within 0.5% and the same unit family.",
        });
      }
    }

    // Contradictions ---------------------------------------------------------
    const contradiction = hasContradiction(text, facts);
    if (contradiction) contradictions.push({ claimIndex: index, token: "", reason: contradiction });

    // Temporal support -------------------------------------------------------
    const temporal = claimsTemporalClaim(text);
    if (temporal) {
      if (temporal.window === "unsupported") {
        temporalIssues += 1;
        claimIssues.push(`Unsupported relative time phrase: ${temporal.phrase}.`);
      } else if (![...declared].some((k) => facts[k]?.window === temporal.window)) {
        temporalIssues += 1;
        claimIssues.push(`Temporal phrase "${temporal.phrase}" has no fact with a ${temporal.window} window.`);
      }
    }
    if (/since (the )?previous (scan|snapshot)/i.test(text)) {
      const supported = [...declared].some((k) => k.startsWith("prev_") || k.includes("change"));
      if (!supported) {
        temporalIssues += 1;
        claimIssues.push("Claim references the previous snapshot without a comparison fact.");
      }
    }

    const ok = claimIssues.length === 0;
    claims.push({
      index,
      template: claim.text_template,
      text,
      fact_keys: [...declared],
      evidence_ids: claim.evidence_ids ?? [],
      ok,
    });
    if (!ok) {
      unmatched.push({ claimIndex: index, token: "", reason: claimIssues.join(" ") });
    }
  });

  const checks: VerifierCheck[] = [
    {
      name: "Evidence coverage",
      pass: evidenceIssues === 0,
      detail: evidenceIssues === 0 ? "Every claim cites evidence from this incident." : `${evidenceIssues} citation problem(s).`,
    },
    {
      name: "Fact slots resolved",
      pass: slotIssues === 0,
      detail: slotIssues === 0 ? "All template slots resolved from the fact ledger." : `${slotIssues} claim(s) with unresolved slots.`,
    },
    {
      name: "Citation coverage",
      pass: citationIssues === 0,
      detail: citationIssues === 0 ? "Every referenced fact is covered by a citation." : `${citationIssues} fact(s) cited without matching evidence.`,
    },
    {
      name: "Numbers matched",
      pass: unmatched.filter((u) => u.token).length === 0,
      detail: `${matched.length} matched number(s), ${unmatched.filter((u) => u.token).length} unmatched.`,
    },
    {
      name: "No contradictions",
      pass: contradictions.length === 0,
      detail: contradictions.length === 0 ? "No fact/text contradictions detected." : `${contradictions.length} contradiction(s).`,
    },
    {
      name: "Temporal support",
      pass: temporalIssues === 0,
      detail: temporalIssues === 0 ? "Time windows are backed by facts with the same window." : `${temporalIssues} unsupported temporal claim(s).`,
    },
  ];

  const ok =
    unmatched.length === 0 &&
    contradictions.length === 0 &&
    evidenceIssues === 0 &&
    slotIssues === 0 &&
    citationIssues === 0 &&
    temporalIssues === 0 &&
    coverageIssues === 0;

  return {
    ok,
    claimsReviewed: output.claims.length,
    matched,
    unmatched,
    contradictions,
    claims,
    checks,
    model: input.model,
    promptHash: input.promptHash,
    attempts: input.attempts ?? 1,
    fallbackUsed: input.fallbackUsed ?? false,
    createdAt: Date.now(),
  };
}

/** Turn verified claims into a single readable incident summary. */
export function joinClaims(claims: IncidentClaim[]): string {
  return claims.map((c) => c.text).join(" ");
}

/** Used by tests and the demo lab to prove a hallucination is rejected. */
export function badDraft(): ComposerOutput {
  return {
    claims: [
      {
        text_template: "The deployer withdrew $12.4M of liquidity in the last hour.",
        fact_keys: ["liquidity_usd"],
        evidence_ids: ["E1"],
      },
    ],
  };
}
