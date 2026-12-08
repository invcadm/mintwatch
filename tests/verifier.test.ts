import { describe, expect, it } from "vitest";
import { tokenizeNumbers, verifyClaims, renderTemplate } from "@/lib/verifier";
import { templateFallback } from "@/lib/composer";
import type { Evidence, Fact, FactMap } from "@/lib/types";

function fact(key: string, value: number | string | boolean, unit: Fact["unit"], display: string, evidence = "ev1"): Fact {
  return {
    key,
    label: key,
    value,
    unit,
    display,
    evidence: [evidence],
    method: "test",
    capturedAt: Date.now(),
  };
}

function ev(id: string, label: string): Evidence {
  return {
    id,
    label,
    source: "coingecko",
    endpoint: "test",
    params: {},
    raw: {},
    fetchedAt: Date.now(),
    hash: `hash-${id}`,
    status: "ok",
    latencyMs: 1,
  };
}

const evidence: Evidence[] = [ev("ev1", "E1"), ev("ev2", "E2"), ev("ev3", "E3")];

const baseFacts: FactMap = {
  liquidity_usd: fact("liquidity_usd", 183_400, "usd", "$183.4K", "ev1"),
  top10_pct: fact("top10_pct", 42.1, "pct", "42.10%", "ev2"),
  mint_authority_present: fact("mint_authority_present", true, "bool", "present", "ev3"),
};

describe("numeric tokenizer", () => {
  it("normalizes money, percentages and addresses", () => {
    const tokens = tokenizeNumbers("Liquidity is $183.4K and top-ten share is 42.10% at 7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU.");
    expect(tokens.map((t) => [t.raw, t.value, t.unit])).toEqual([
      ["$183.4K", 183400, "usd"],
      ["42.10%", 42.1, "pct"],
    ]);
  });

  it("ignores timeframe numbers and top-10 labels", () => {
    const tokens = tokenizeNumbers("Top-10 holders moved 8.40% over the past 24 hours.");
    expect(tokens.map((t) => t.raw)).toEqual(["8.40%"]);
  });
});

describe("claim verifier", () => {
  it("accepts a grounded draft", () => {
    const report = verifyClaims({
      output: {
        claims: [
          { text_template: "Top-ten holders control {{fact:top10_pct}} of supply.", fact_keys: ["top10_pct"], evidence_ids: ["E2"] },
          { text_template: "Reserve liquidity is {{fact:liquidity_usd}}.", fact_keys: ["liquidity_usd"], evidence_ids: ["E1"] },
        ],
      },
      facts: baseFacts,
      evidence,
      model: "test",
      promptHash: "abc",
    });
    expect(report.ok).toBe(true);
    expect(report.matched).toHaveLength(2);
    expect(report.unmatched).toHaveLength(0);
  });

  it("rejects the fabricated $12.4M withdrawal", () => {
    const report = verifyClaims({
      output: {
        claims: [
          {
            text_template: "The deployer withdrew $12.4M of liquidity in the last hour.",
            fact_keys: ["liquidity_usd"],
            evidence_ids: ["E1"],
          },
        ],
      },
      facts: baseFacts,
      evidence,
      model: "test",
      promptHash: "abc",
    });
    expect(report.ok).toBe(false);
    expect(report.unmatched.some((u) => u.token.includes("12.4"))).toBe(true);
    expect(report.checks.find((c) => c.name === "Numbers matched")?.pass).toBe(false);
    expect(report.checks.find((c) => c.name === "Temporal support")?.pass).toBe(false);
  });

  it("rejects a number in the wrong unit family", () => {
    const report = verifyClaims({
      output: {
        claims: [
          { text_template: "Liquidity is 42.10%.", fact_keys: ["liquidity_usd"], evidence_ids: ["E1"] },
        ],
      },
      facts: baseFacts,
      evidence,
      model: "test",
      promptHash: "abc",
    });
    expect(report.ok).toBe(false);
    expect(report.unmatched.some((u) => u.token === "42.10%")).toBe(true);
  });

  it("rejects a claim with no evidence", () => {
    const report = verifyClaims({
      output: {
        claims: [{ text_template: "Liquidity is {{fact:liquidity_usd}}.", fact_keys: ["liquidity_usd"], evidence_ids: [] }],
      },
      facts: baseFacts,
      evidence,
      model: "test",
      promptHash: "abc",
    });
    expect(report.ok).toBe(false);
    expect(report.checks.find((c) => c.name === "Evidence coverage")?.pass).toBe(false);
  });

  it("rejects an unknown evidence citation", () => {
    const report = verifyClaims({
      output: {
        claims: [{ text_template: "Liquidity is {{fact:liquidity_usd}}.", fact_keys: ["liquidity_usd"], evidence_ids: ["E99"] }],
      },
      facts: baseFacts,
      evidence,
      model: "test",
      promptHash: "abc",
    });
    expect(report.ok).toBe(false);
    expect(report.unmatched.some((u) => u.reason.includes("E99"))).toBe(true);
  });

  it("detects a contradiction with the authority fact", () => {
    const report = verifyClaims({
      output: {
        claims: [
          {
            text_template: "The mint authority has been revoked.",
            fact_keys: ["mint_authority_present"],
            evidence_ids: ["E3"],
          },
        ],
      },
      facts: baseFacts,
      evidence,
      model: "test",
      promptHash: "abc",
    });
    expect(report.ok).toBe(false);
    expect(report.contradictions).toHaveLength(1);
  });

  it("rejects unresolved fact slots", () => {
    const report = verifyClaims({
      output: {
        claims: [
          { text_template: "Liquidity is {{fact:does_not_exist}}.", fact_keys: ["does_not_exist"], evidence_ids: ["E1"] },
        ],
      },
      facts: baseFacts,
      evidence,
      model: "test",
      promptHash: "abc",
    });
    expect(report.ok).toBe(false);
    expect(report.claims[0].ok).toBe(false);
  });

  it("renders deterministic money formatting", () => {
    const { text, missing } = renderTemplate("Liquidity {{fact:liquidity_usd}}", baseFacts);
    expect(text).toBe("Liquidity $183.4K");
    expect(missing).toEqual([]);
  });
});

describe("deterministic fallback", () => {
  it("produces a verifiable authority-rotation briefing", () => {
    const facts: FactMap = {
      prev_mint_authority: fact("prev_mint_authority", "none", "text", "none", "ev4"),
      mint_authority: fact("mint_authority", "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU", "text", "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU", "ev3"),
      mint_authority_state: fact("mint_authority_state", "present", "text", "present", "ev3"),
      cg_mint_authority_state: fact("cg_mint_authority_state", "absent", "text", "absent", "ev1"),
      authority_observer: fact("authority_observer", "simulated demo override", "text", "simulated demo override", "ev3"),
      liquidity_usd: fact("liquidity_usd", 1_299_254, "usd", "$1.3M", "ev1"),
      pool_count: fact("pool_count", 4, "count", "4", "ev1"),
      risk_score: fact("risk_score", 77, "score", "77.0", "ev3"),
    };
    const allEvidence: Evidence[] = [ev("ev1", "E1"), ev("ev3", "E3"), ev("ev4", "E4")];
    const output = templateFallback(
      {
        ruleId: "mint-authority-rotation",
        triggered: true,
        severity: "critical",
        title: "Mint authority reactivated",
        dedupeKey: "x",
        reason: "test",
        factKeys: [],
        evidenceIds: [],
        scoreImpact: 30,
      },
      facts,
      allEvidence,
    );
    const report = verifyClaims({ output, facts, evidence: allEvidence, model: "deterministic", promptHash: "t" });
    expect(report.ok).toBe(true);
    expect(output.claims.length).toBeGreaterThan(1);
  });
});
