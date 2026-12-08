import { z } from "zod";
import type { FactMap, SnapshotSummary, VerifierReport } from "@/lib/types";

export const ThresholdsSchema = z.object({
  top10Pct: z.number().min(1).max(100),
  top1Pct: z.number().min(0.1).max(100),
  minLiquidityUsd: z.number().min(0).max(1e12),
  minGtScore: z.number().min(0).max(100),
  priceCrash1hPct: z.number().max(0).min(-100),
  priceCrash24hPct: z.number().max(0).min(-100),
  liquidityDrain24hPct: z.number().min(1).max(100),
  holderSpikePct: z.number().min(0.1).max(100),
  devHoldingPct: z.number().min(0).max(100),
  cexDexSpreadPct: z.number().min(0.1).max(100),
});

export const TokenPolicyOverrideSchema = z
  .object({
    cooldownMinutes: z.number().int().min(1).max(1440).optional(),
    disabledRules: z.array(z.string().min(1).max(64)).max(64).optional(),
    thresholds: ThresholdsSchema.partial().optional(),
  })
  .strict();

export function sanitizeTokenOverrides(input: unknown): Record<string, TokenPolicyOverride> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const out: Record<string, TokenPolicyOverride> = {};
  let count = 0;
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (count >= 100) break;
    if (key.length < 32 || key.length > 44) continue;
    if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
    const parsed = TokenPolicyOverrideSchema.safeParse(value);
    if (parsed.success) {
      out[key] = parsed.data;
      count += 1;
    }
  }
  return out;
}

export type Policy = {
  thresholds: {
    top10Pct: number;
    top1Pct: number;
    minLiquidityUsd: number;
    minGtScore: number;
    priceCrash1hPct: number;
    priceCrash24hPct: number;
    liquidityDrain24hPct: number;
    holderSpikePct: number;
    devHoldingPct: number;
    cexDexSpreadPct: number;
  };
  cooldownMinutes: number;
  scanIntervalSeconds: number;
  staleAfterSeconds: number;
  channels: { telegram: boolean; discord: boolean };
  autoPrepareExit: boolean;
  exitQuoteUsd: number;
  rules: Record<string, boolean>;
  tokenOverrides: Record<string, TokenPolicyOverride>;
};

export type TokenPolicyOverride = {
  cooldownMinutes?: number;
  disabledRules?: string[];
  thresholds?: Partial<Policy["thresholds"]>;
};

export const DEFAULT_POLICY: Policy = {
  thresholds: {
    top10Pct: 50,
    top1Pct: 20,
    minLiquidityUsd: 50_000,
    minGtScore: 40,
    priceCrash1hPct: -20,
    priceCrash24hPct: -35,
    liquidityDrain24hPct: 30,
    holderSpikePct: 8,
    devHoldingPct: 15,
    cexDexSpreadPct: 5,
  },
  cooldownMinutes: 30,
  scanIntervalSeconds: 60,
  staleAfterSeconds: 300,
  channels: { telegram: true, discord: true },
  autoPrepareExit: false,
  exitQuoteUsd: 1_000,
  rules: {},
  tokenOverrides: {},
};

export function effectivePolicy(base: Policy, override?: TokenPolicyOverride | null): Policy {
  if (!override) return base;
  return {
    ...base,
    cooldownMinutes: override.cooldownMinutes ?? base.cooldownMinutes,
    thresholds: { ...base.thresholds, ...(override.thresholds ?? {}) },
    rules: {
      ...base.rules,
      ...Object.fromEntries((override.disabledRules ?? []).map((r) => [r, false])),
    },
  };
}

export type SnapshotRecord = {
  id: string;
  tokenMint: string;
  fetchedAt: number;
  facts: FactMap;
  summary: SnapshotSummary;
  stale: boolean;
  mode: string;
};

export type IncidentRecord = {
  id: string;
  tokenMint: string;
  ruleId: string;
  severity: string;
  status: string;
  title: string;
  summary: string;
  claims: unknown;
  evidence: unknown;
  factKeys: unknown;
  verifierReport: VerifierReport | null;
  dedupeKey: string;
  fingerprint: string;
  riskScore: number;
  sources: unknown;
  singleSource: boolean;
  simulated: boolean;
  notifiedAt: number | null;
  createdAt: number;
  updatedAt: number;
  acknowledgedAt: number | null;
};
