import { describe, expect, it } from "vitest";
import { evaluateRules } from "@/lib/rules";
import { DEFAULT_POLICY } from "@/lib/policy";
import type { Fact, FactMap, Token } from "@/lib/types";

const token: Token = {
  mint: "So11111111111111111111111111111111111111112",
  symbol: "TEST",
  name: "Test",
  imageUrl: null,
  decimals: 9,
  sourceMode: "live",
  isDemo: false,
  enabled: true,
  createdAt: Date.now(),
  lastScanAt: null,
  lastRiskScore: null,
};

function fact(key: string, value: number | string | boolean, unit: Fact["unit"], display?: string): Fact {
  return {
    key,
    label: key,
    value,
    unit,
    display: display ?? String(value),
    evidence: ["ev1"],
    method: "test",
    capturedAt: Date.now(),
  };
}

function healthy(): FactMap {
  return {
    price_usd: fact("price_usd", 1.2, "usd"),
    liquidity_usd: fact("liquidity_usd", 1_000_000, "usd"),
    top10_pct: fact("top10_pct", 30, "pct"),
    top1_pct: fact("top1_pct", 8, "pct"),
    gt_score: fact("gt_score", 70, "score"),
    dev_holding_pct: fact("dev_holding_pct", 1, "pct"),
    price_change_1h_pct: fact("price_change_1h_pct", 1.2, "pct"),
    price_change_24h_pct: fact("price_change_24h_pct", 4, "pct"),
    cex_dex_spread_pct: fact("cex_dex_spread_pct", 0.2, "pct"),
    mint_authority_present: fact("mint_authority_present", false, "bool"),
    mint_authority_state: fact("mint_authority_state", "absent", "text"),
    freeze_authority_present: fact("freeze_authority_present", false, "bool"),
    freeze_authority_state: fact("freeze_authority_state", "absent", "text"),
    honeypot_state: fact("honeypot_state", "unknown", "text"),
    risk_score: fact("risk_score", 12, "score"),
  };
}

const find = (results: ReturnType<typeof evaluateRules>, id: string) => results.find((r) => r.ruleId === id)!;

describe("rule engine", () => {
  it("keeps a healthy token quiet", () => {
    const results = evaluateRules({ token, facts: healthy(), policy: DEFAULT_POLICY });
    expect(results.filter((r) => r.triggered)).toHaveLength(0);
  });

  it("catches mint authority reactivation", () => {
    const facts = {
      ...healthy(),
      prev_mint_authority_state: fact("prev_mint_authority_state", "absent", "text"),
      prev_mint_authority: fact("prev_mint_authority", "none", "text"),
      mint_authority_present: fact("mint_authority_present", true, "bool"),
      mint_authority_state: fact("mint_authority_state", "present", "text"),
      mint_authority: fact("mint_authority", "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU", "text"),
    };
    const rule = find(evaluateRules({ token, facts, policy: DEFAULT_POLICY }), "mint-authority-rotation");
    expect(rule.triggered).toBe(true);
    expect(rule.severity).toBe("critical");
    expect(rule.title).toMatch(/reactivated/i);
  });

  it("catches mint authority rotation between two addresses", () => {
    const facts = {
      ...healthy(),
      prev_mint_authority_state: fact("prev_mint_authority_state", "present", "text"),
      prev_mint_authority: fact("prev_mint_authority", "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU", "text"),
      mint_authority_present: fact("mint_authority_present", true, "bool"),
      mint_authority_state: fact("mint_authority_state", "present", "text"),
      mint_authority: fact("mint_authority", "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM", "text"),
    };
    const rule = find(evaluateRules({ token, facts, policy: DEFAULT_POLICY }), "mint-authority-rotation");
    expect(rule.triggered).toBe(true);
    expect(rule.dedupeKey).toContain("9WzDXw");
  });

  it("does not trigger rotation without a previous snapshot", () => {
    const facts = {
      ...healthy(),
      mint_authority_present: fact("mint_authority_present", true, "bool"),
      mint_authority_state: fact("mint_authority_state", "present", "text"),
      mint_authority: fact("mint_authority", "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU", "text"),
    };
    const rule = find(evaluateRules({ token, facts, policy: DEFAULT_POLICY }), "mint-authority-rotation");
    expect(rule.triggered).toBe(false);
  });

  it("catches a liquidity drain", () => {
    const facts = { ...healthy(), liquidity_change_pct: fact("liquidity_change_pct", -42, "pct") };
    const rule = find(evaluateRules({ token, facts, policy: DEFAULT_POLICY }), "liquidity-drain");
    expect(rule.triggered).toBe(true);
    expect(rule.severity).toBe("high");
  });

  it("catches a holder spike", () => {
    const facts = { ...healthy(), top10_change_pp: fact("top10_change_pp", 12, "pct") };
    const rule = find(evaluateRules({ token, facts, policy: DEFAULT_POLICY }), "holder-spike");
    expect(rule.triggered).toBe(true);
  });

  it("catches a price crash", () => {
    const facts = { ...healthy(), price_change_1h_pct: fact("price_change_1h_pct", -26, "pct") };
    const rule = find(evaluateRules({ token, facts, policy: DEFAULT_POLICY }), "price-crash");
    expect(rule.triggered).toBe(true);
    expect(rule.severity).toBe("high");
  });

  it("raises the source-conflict rule when CG and RPC disagree", () => {
    const facts = {
      ...healthy(),
      authority_disagreement: fact("authority_disagreement", true, "bool"),
      authority_disagreement_detail: fact("authority_disagreement_detail", "CoinGecko absent vs RPC present", "text"),
      mint_authority_present: fact("mint_authority_present", true, "bool"),
      mint_authority_state: fact("mint_authority_state", "present", "text"),
      mint_authority: fact("mint_authority", "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU", "text"),
      cg_mint_authority_state: fact("cg_mint_authority_state", "absent", "text"),
    };
    const rule = find(evaluateRules({ token, facts, policy: DEFAULT_POLICY }), "authority-source-conflict");
    expect(rule.triggered).toBe(true);
    expect(rule.severity).toBe("high");
  });

  it("honours a disabled rule", () => {
    const policy = { ...DEFAULT_POLICY, rules: { "mint-authority-rotation": false } };
    const facts = {
      ...healthy(),
      prev_mint_authority_state: fact("prev_mint_authority_state", "absent", "text"),
      prev_mint_authority: fact("prev_mint_authority", "none", "text"),
      mint_authority_present: fact("mint_authority_present", true, "bool"),
      mint_authority_state: fact("mint_authority_state", "present", "text"),
      mint_authority: fact("mint_authority", "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU", "text"),
    };
    const rule = find(evaluateRules({ token, facts, policy }), "mint-authority-rotation");
    expect(rule.triggered).toBe(false);
  });
});
