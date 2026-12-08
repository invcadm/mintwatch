import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "./db";
import { actions, incidents, snapshots, tokens, evidence, systemState } from "./db/schema";
import {
  getSystemState,
  latestSnapshot,
  evidenceForSnapshot,
  setSystemState,
} from "./db/queries";
import { labelEvidence } from "./evidence";
import { badDraft, verifyClaims } from "./verifier";
import type { FactMap, VerifierReport } from "./types";

export type DemoAuthority = { present: boolean; address: string | null; createdAt: number };

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function fakeAuthority(): string {
  const bytes = randomBytes(44);
  return Array.from(bytes)
    .map((b) => B58[b % B58.length])
    .join("")
    .slice(0, 44);
}

export function demoModeEnabled(): boolean {
  return process.env.DEMO_MODE !== "false";
}

export async function getDemoAuthority(mint: string): Promise<DemoAuthority | null> {
  if (!demoModeEnabled()) return null;
  const state = await getSystemState<DemoAuthority>(`demo:authority:${mint}`);
  if (!state) return null;
  // Expire simulated authority after 30 minutes so demo state never leaks into
  // a long-running deployment.
  if (Date.now() - state.createdAt > 30 * 60_000) {
    await setSystemState(`demo:authority:${mint}`, null);
    return null;
  }
  return state;
}

export async function setDemoAuthority(mint: string, address: string | null): Promise<DemoAuthority> {
  const state: DemoAuthority = {
    present: Boolean(address),
    address,
    createdAt: Date.now(),
  };
  await setSystemState(`demo:authority:${mint}`, state);
  return state;
}

export async function clearDemoAuthority(mint: string): Promise<void> {
  await setSystemState(`demo:authority:${mint}`, null);
}

export async function listDemoAuthorities(): Promise<Record<string, DemoAuthority>> {
  const rows = await db.select().from(systemState);
  const out: Record<string, DemoAuthority> = {};
  for (const row of rows) {
    if (!row.key.startsWith("demo:authority:")) continue;
    const state = row.value as DemoAuthority | null;
    if (state && Date.now() - state.createdAt < 30 * 60_000) out[row.key.replace("demo:authority:", "")] = state;
  }
  return out;
}

export async function resetDemoData(): Promise<{ incidents: number; snapshots: number; evidence: number }> {
  const dismissedIncidents = await db.select({ id: incidents.id }).from(incidents);
  const dismissedSnapshots = await db.select({ id: snapshots.id }).from(snapshots);
  const dismissedEvidence = await db.select({ id: evidence.id }).from(evidence);
  await db.delete(actions);
  await db.delete(incidents);
  await db.delete(evidence);
  await db.delete(snapshots);
  await db.update(tokens).set({ lastScanAt: null, lastRiskScore: null });
  const states = await db.select().from(systemState);
  for (const s of states) {
    if (s.key.startsWith("demo:authority:")) await db.delete(systemState).where(eq(systemState.key, s.key));
  }
  await db.insert(actions).values({
    id: `act_reset_${Date.now()}`,
    incidentId: null,
    tokenMint: null,
    kind: "demo_reset",
    status: "ok",
    payload: { at: Date.now() },
    createdAt: Date.now(),
  });
  return {
    incidents: dismissedIncidents.length,
    snapshots: dismissedSnapshots.length,
    evidence: dismissedEvidence.length,
  };
}

export type ChallengeResult = {
  claim: string;
  report: VerifierReport;
  evidenceCount: number;
  tokenMint: string | null;
};

/**
 * Proves the verifier is not decorative: take the current evidence set and
 * inject a draft with a fabricated withdrawal. It must be rejected.
 */
export async function runBadDraftChallenge(mint?: string): Promise<ChallengeResult> {
  const rows = await db.select().from(tokens).orderBy(tokens.createdAt);
  const token = mint ? rows.find((t) => t.mint === mint) : rows[0];
  if (!token) {
    return {
      claim: "No token has been scanned yet.",
      report: {
        ok: false,
        claimsReviewed: 0,
        matched: [],
        unmatched: [{ claimIndex: -1, token: "", reason: "No token in watchlist." }],
        contradictions: [],
        claims: [],
        checks: [],
        model: "demo-fabricated",
        promptHash: "",
        attempts: 1,
        fallbackUsed: false,
        createdAt: Date.now(),
      },
      evidenceCount: 0,
      tokenMint: null,
    };
  }
  const snapshot = await latestSnapshot(token.mint);
  if (!snapshot) {
    return {
      claim: "No snapshot yet. Run a scan first.",
      report: {
        ok: false,
        claimsReviewed: 0,
        matched: [],
        unmatched: [{ claimIndex: -1, token: "", reason: "No snapshot for token." }],
        contradictions: [],
        claims: [],
        checks: [],
        model: "demo-fabricated",
        promptHash: "",
        attempts: 1,
        fallbackUsed: false,
        createdAt: Date.now(),
      },
      evidenceCount: 0,
      tokenMint: token.mint,
    };
  }

  const rawEvidence = await evidenceForSnapshot(snapshot.id);
  const labeled = labelEvidence(rawEvidence);
  const facts = snapshot.facts as FactMap;
  const liquidity = facts.liquidity_usd;
  const cite = liquidity?.evidence
    .map((id) => labeled.find((e) => e.id === id)?.label)
    .filter((l): l is string => Boolean(l)) ?? ["E1"];

  const draft = badDraft();
  draft.claims[0].evidence_ids = cite.length ? cite : ["E1"];
  const report = verifyClaims({
    output: draft,
    facts,
    evidence: labeled,
    model: "demo-fabricated-draft",
    promptHash: "demo-challenge",
    attempts: 1,
    fallbackUsed: false,
  });

  return {
    claim: draft.claims[0].text_template,
    report,
    evidenceCount: labeled.length,
    tokenMint: token.mint,
  };
}
