import { addAudit } from "./db/queries";
import { sha256 } from "./hash";
import { joinClaims, verifyClaims, type VerifyInput } from "./verifier";
import type {
  Claim,
  ComposerOutput,
  Evidence,
  FactMap,
  IncidentClaim,
  RuleResult,
  Token,
  VerifierReport,
} from "./types";
import { z } from "zod";

const SYSTEM_PROMPT = `You are MintWatch's incident composer, a security analyst for Solana tokens.
Write 2-4 short, factual claims about a triggered risk incident.

HARD RULES:
1. NEVER write a digit. Every number must be a slot like {{fact:liquidity_usd}}.
   Do not write numbers in words either. Do not invent dates or counts.
2. Use only fact keys supplied in the prompt. Unknown keys are rejected.
3. Every claim must cite at least one evidence label (E1, E2, ...) that belongs
   to at least one of the facts used by that claim. Never cite external sources.
4. No causal speculation, no price predictions, no advice. State what the data says.
5. If you mention a time window, the claim must include a fact whose window matches it
   (1h, 24h, 7d). Never say "today" or "yesterday".
6. Prefer the concrete facts: authority changes, liquidity, holder concentration,
   price change, GT score. 10-45 words per claim.
7. The response is a JSON object: { "claims": [{ "text_template": string,
   "fact_keys": string[], "evidence_ids": string[] }] }.`;

export function llmConfig(): { configured: boolean; provider: string; model: string } {
  const provider = (process.env.LLM_PROVIDER ?? "none").toLowerCase();
  const model = process.env.LLM_MODEL ?? "";
  const configured = provider !== "none" && Boolean(model) && Boolean(process.env.LLM_API_KEY);
  return { configured, provider, model: configured ? model : "deterministic-template" };
}

export function llmConfigured(): boolean {
  return llmConfig().configured;
}

async function makeModel() {
  const provider = (process.env.LLM_PROVIDER ?? "none").toLowerCase();
  const apiKey = process.env.LLM_API_KEY ?? "";
  const baseURL = process.env.LLM_BASE_URL || undefined;
  const modelId = process.env.LLM_MODEL ?? "";
  if (provider === "openai") {
    const { createOpenAI } = await import("@ai-sdk/openai");
    return createOpenAI({ apiKey, ...(baseURL ? { baseURL } : {}) })(modelId);
  }
  if (provider === "anthropic") {
    const { createAnthropic } = await import("@ai-sdk/anthropic");
    return createAnthropic({ apiKey, ...(baseURL ? { baseURL } : {}) })(modelId);
  }
  if (provider === "openai-compatible") {
    const { createOpenAICompatible } = await import("@ai-sdk/openai-compatible");
    if (!baseURL) throw new Error("LLM_BASE_URL is required for LLM_PROVIDER=openai-compatible");
    return createOpenAICompatible({ name: "mintwatch", apiKey, baseURL })(modelId);
  }
  throw new Error(`Unsupported LLM_PROVIDER: ${provider}`);
}

const composerSchema = z.object({
  claims: z
    .array(
      z.object({
        text_template: z.string().min(12).max(400),
        fact_keys: z.array(z.string()).min(1).max(8),
        evidence_ids: z.array(z.string().regex(/^E\d+$/)).min(1).max(8),
      }),
    )
    .min(1)
    .max(4),
});

type ComposerContext = {
  token: Token;
  rule: RuleResult;
  facts: FactMap;
  evidence: Evidence[];
  previous?: ComposerOutput | null;
  report?: VerifierReport | null;
};

function compactFacts(facts: FactMap, evidence: Evidence[]) {
  const byId = new Map(evidence.map((e) => [e.id, e.label]));
  return Object.values(facts).map((f) => ({
    key: f.key,
    label: f.label,
    value: f.display,
    unit: f.unit,
    window: f.window ?? null,
    evidence: f.evidence.map((id) => byId.get(id)).filter(Boolean),
  }));
}

async function runGenerateObject(ctx: ComposerContext, rewrite: boolean): Promise<{ output: ComposerOutput; model: string; promptHash: string; prompt: string }> {
  const { generateObject } = await import("ai");
  const model = await makeModel();
  const modelId = `${process.env.LLM_PROVIDER ?? "none"}/${process.env.LLM_MODEL ?? "unknown"}`;
  const facts = compactFacts(ctx.facts, ctx.evidence);
  const labels = ctx.evidence.map((e) => ({ id: e.label, source: e.source, endpoint: e.endpoint, simulated: e.simulated ?? false }));

  const base = {
    token: { symbol: ctx.token.symbol, name: ctx.token.name, mint: ctx.token.mint },
    incident: { rule: ctx.rule.ruleId, title: ctx.rule.title, severity: ctx.rule.severity, reason: ctx.rule.reason },
    facts,
    evidence: labels,
  };

  const prompt = rewrite && ctx.report && ctx.previous
    ? `Rewrite the draft so it passes the verifier. Fix every listed issue. Do not add new facts.
DRAFT: ${JSON.stringify(ctx.previous)}
VERIFIER REPORT: ${JSON.stringify({ unmatched: ctx.report.unmatched, contradictions: ctx.report.contradictions, checks: ctx.report.checks })}
CONTEXT: ${JSON.stringify(base)}`
    : `Compose an incident briefing from this context: ${JSON.stringify(base)}`;

  const promptHash = sha256({ system: SYSTEM_PROMPT, prompt, modelId });
  const result = await generateObject({
    model,
    system: SYSTEM_PROMPT,
    prompt,
    schema: composerSchema,
    temperature: 0.1,
  });

  const object = result.object as unknown as ComposerOutput;
  return { output: object, model: modelId, promptHash, prompt };
}

function claimFrom(
  template: string,
  keys: string[],
  facts: FactMap,
  evidence: Evidence[],
): Claim | null {
  const presentKeys = keys.filter((k) => facts[k]);
  if (presentKeys.length !== keys.length) return null;
  const labelById = new Map(evidence.map((e) => [e.id, e.label]));
  const labels = [...new Set(presentKeys.flatMap((k) => facts[k].evidence.map((id) => labelById.get(id)).filter((l): l is string => Boolean(l))))];
  if (!labels.length) return null;
  return { text_template: template, fact_keys: presentKeys, evidence_ids: labels };
}

/** Deterministic composer used when no LLM is configured, or after retries fail. */
export function templateFallback(rule: RuleResult, facts: FactMap, evidence: Evidence[]): ComposerOutput {
  const f = (template: string, keys: string[]) => claimFrom(template, keys, facts, evidence);
  const candidates: (Claim | null)[] = [];

  switch (rule.ruleId) {
    case "mint-authority-rotation":
      candidates.push(
        f("The mint authority moved from {{fact:prev_mint_authority}} to {{fact:mint_authority}}.", ["prev_mint_authority", "mint_authority"]),
        f("CoinGecko reports mint authority {{fact:cg_mint_authority_state}}, while the {{fact:authority_observer}} reports {{fact:mint_authority_state}}.", ["cg_mint_authority_state", "mint_authority_state", "authority_observer"]),
        f("Reserve liquidity is {{fact:liquidity_usd}} across {{fact:pool_count}} pools.", ["liquidity_usd", "pool_count"]),
        f("MintWatch risk score: {{fact:risk_score}}.", ["risk_score"]),
      );
      break;
    case "authority-source-conflict":
      candidates.push(
        f("CoinGecko reports mint authority {{fact:cg_mint_authority_state}}; the {{fact:authority_observer}} reports {{fact:mint_authority_state}}.", ["cg_mint_authority_state", "mint_authority_state", "authority_observer"]),
        f("The source disagreement: {{fact:authority_disagreement_detail}}.", ["authority_disagreement_detail"]),
        f("Reserve liquidity is {{fact:liquidity_usd}}.", ["liquidity_usd"]),
        f("MintWatch risk score: {{fact:risk_score}}.", ["risk_score"]),
      );
      break;
    case "freeze-authority":
      candidates.push(
        f("Freeze authority is {{fact:freeze_authority_state}} at {{fact:freeze_authority}} per the {{fact:authority_observer}}.", ["freeze_authority_state", "freeze_authority", "authority_observer"]),
        f("CoinGecko reports freeze authority {{fact:cg_freeze_authority_state}}.", ["cg_freeze_authority_state"]),
        f("Reserve liquidity is {{fact:liquidity_usd}}.", ["liquidity_usd"]),
        f("MintWatch risk score: {{fact:risk_score}}.", ["risk_score"]),
      );
      break;
    case "honeypot":
      candidates.push(
        f("CoinGecko's honeypot screen reports {{fact:honeypot_state}}.", ["honeypot_state"]),
        f("Top-ten holders control {{fact:top10_pct}} of supply.", ["top10_pct"]),
        f("Reserve liquidity is {{fact:liquidity_usd}}.", ["liquidity_usd"]),
      );
      break;
    case "liquidity-drain":
      candidates.push(
        f("Liquidity changed {{fact:liquidity_change_pct}} since the previous snapshot.", ["liquidity_change_pct"]),
        f("Liquidity now stands at {{fact:liquidity_usd}}.", ["liquidity_usd"]),
        f("The largest pool holds {{fact:top_pool_liquidity_usd}}.", ["top_pool_liquidity_usd"]),
        f("MintWatch risk score: {{fact:risk_score}}.", ["risk_score"]),
      );
      break;
    case "holder-spike":
      candidates.push(
        f("Top-ten holder share moved {{fact:top10_change_pp}} to {{fact:top10_pct}} since the previous snapshot.", ["top10_change_pp", "top10_pct"]),
        f("The largest holder controls {{fact:top1_pct}}.", ["top1_pct"]),
        f("Reserve liquidity is {{fact:liquidity_usd}}.", ["liquidity_usd"]),
      );
      break;
    case "price-crash":
      candidates.push(
        f("Price moved {{fact:price_change_1h_pct}} in the last hour.", ["price_change_1h_pct"]),
        f("Over the past 24 hours, price moved {{fact:price_change_24h_pct}}.", ["price_change_24h_pct"]),
        f("Reserve liquidity is {{fact:liquidity_usd}}.", ["liquidity_usd"]),
        f("MintWatch risk score: {{fact:risk_score}}.", ["risk_score"]),
      );
      break;
    case "holder-concentration":
      candidates.push(
        f("Top-ten holders control {{fact:top10_pct}} of supply.", ["top10_pct"]),
        f("The largest holder controls {{fact:top1_pct}}.", ["top1_pct"]),
        f("CoinGecko's GeckoTerminal score is {{fact:gt_score}}.", ["gt_score"]),
        f("MintWatch risk score: {{fact:risk_score}}.", ["risk_score"]),
      );
      break;
    case "gt-score-low":
      candidates.push(
        f("CoinGecko's GeckoTerminal score is {{fact:gt_score}}.", ["gt_score"]),
        f("Top-ten holders control {{fact:top10_pct}} of supply.", ["top10_pct"]),
        f("Reserve liquidity is {{fact:liquidity_usd}}.", ["liquidity_usd"]),
      );
      break;
    case "dev-holding":
      candidates.push(
        f("The developer holds {{fact:dev_holding_pct}} of supply.", ["dev_holding_pct"]),
        f("Reserve liquidity is {{fact:liquidity_usd}}.", ["liquidity_usd"]),
        f("MintWatch risk score: {{fact:risk_score}}.", ["risk_score"]),
      );
      break;
    case "thin-liquidity":
      candidates.push(
        f("Reserve liquidity is {{fact:liquidity_usd}}, against {{fact:volume_24h_usd}} of volume in the last 24 hours.", ["liquidity_usd", "volume_24h_usd"]),
        f("Top-ten holders control {{fact:top10_pct}} of supply.", ["top10_pct"]),
        f("MintWatch risk score: {{fact:risk_score}}.", ["risk_score"]),
      );
      break;
    case "cex-dex-spread":
      candidates.push(
        f("CoinGecko's simple price is {{fact:cex_price_usd}}, versus a DEX price of {{fact:price_usd}}.", ["cex_price_usd", "price_usd"]),
        f("The spread is {{fact:cex_dex_spread_pct}}.", ["cex_dex_spread_pct"]),
        f("Reserve liquidity is {{fact:liquidity_usd}}.", ["liquidity_usd"]),
      );
      break;
    default:
      break;
  }

  let claims = candidates.filter((c): c is Claim => Boolean(c)).slice(0, 3);
  if (!claims.length) {
    const risk = f("MintWatch risk score: {{fact:risk_score}}.", ["risk_score"]);
    const liquidity = f("Reserve liquidity is {{fact:liquidity_usd}}.", ["liquidity_usd"]);
    claims = [risk, liquidity].filter((c): c is Claim => Boolean(c));
  }
  if (!claims.length) {
    const first = Object.values(facts)[0];
    if (first) {
      const labelById = new Map(evidence.map((e) => [e.id, e.label]));
      const labels = first.evidence.map((id) => labelById.get(id)).filter((l): l is string => Boolean(l));
      if (labels.length) {
        claims = [{ text_template: `Observed {{fact:${first.key}}}.`, fact_keys: [first.key], evidence_ids: labels }];
      }
    }
  }
  return { claims };
}

export type ComposeResult = {
  output: ComposerOutput;
  report: VerifierReport;
  claims: IncidentClaim[];
  summary: string;
  model: string;
  promptHash: string;
  attempts: number;
  fallbackUsed: boolean;
};

export async function composeAndVerify(
  token: Token,
  rule: RuleResult,
  facts: FactMap,
  evidence: Evidence[],
): Promise<ComposeResult> {
  let attempts = 0;
  let output: ComposerOutput | null = null;
  let report: VerifierReport | null = null;
  let model = "deterministic-template";
  let promptHash = sha256({ rule: rule.ruleId, facts: Object.keys(facts).sort() });

  if (llmConfigured()) {
    for (let round = 0; round < 3; round++) {
      attempts += 1;
      try {
        const generated = await runGenerateObject(
          {
            token,
            rule,
            facts,
            evidence,
            previous: output,
            report,
          },
          round > 0,
        );
        output = generated.output;
        model = generated.model;
        promptHash = generated.promptHash;
        const verifyInput: VerifyInput = {
          output,
          facts,
          evidence,
          model,
          promptHash,
          attempts,
          fallbackUsed: false,
        };
        report = verifyClaims(verifyInput);
        await addAudit({
          kind: "llm",
          tokenMint: token.mint,
          tool: "composer.write",
          endpoint: model,
          status: report.ok ? "ok" : "rejected",
          detail: {
            promptHash,
            attempts,
            unmatched: report.unmatched.length,
            contradictions: report.contradictions.length,
            model,
            prompt: generated.prompt,
            response: generated.output,
          },
        });
        if (report.ok) break;
      } catch (err) {
        await addAudit({
          kind: "llm",
          tokenMint: token.mint,
          tool: "composer.write",
          endpoint: model,
          status: "error",
          detail: { error: err instanceof Error ? err.message : String(err), promptHash },
        });
        output = null;
        report = null;
      }
    }
  }

  let fallbackUsed = false;
  if (!output || !report || !report.ok) {
    fallbackUsed = llmConfigured();
    output = templateFallback(rule, facts, evidence);
    promptHash = sha256({ rule: rule.ruleId, fallback: true, facts: Object.keys(facts).sort() });
    model = llmConfigured() ? `${model} → template fallback` : "deterministic-template";
    report = verifyClaims({
      output,
      facts,
      evidence,
      model,
      promptHash,
      attempts: Math.max(attempts, 1),
      fallbackUsed,
    });
    await addAudit({
      kind: "llm",
      tokenMint: token.mint,
      tool: llmConfigured() ? "composer.fallback" : "composer.deterministic",
      endpoint: "deterministic-template",
      status: report.ok ? "ok" : "rejected",
      detail: { promptHash, claims: output.claims, fallbackUsed, verifier: report.checks },
    });
  }

  const claims = report.claims;
  return {
    output,
    report,
    claims,
    summary: joinClaims(claims),
    model,
    promptHash,
    attempts: Math.max(attempts, 1),
    fallbackUsed,
  };
}
