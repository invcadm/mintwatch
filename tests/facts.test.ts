import { describe, expect, it } from "vitest";
import { computeRiskScore } from "@/lib/facts";
import type { Fact, FactMap } from "@/lib/types";

const f = (key: string, value: number | string | boolean, unit: Fact["unit"]): Fact => ({
  key,
  label: key,
  value,
  unit,
  display: String(value),
  evidence: ["ev1"],
  method: "test",
  capturedAt: Date.now(),
});

function base(): FactMap {
  return {
    top10_pct: f("top10_pct", 20, "pct"),
    liquidity_usd: f("liquidity_usd", 1_000_000, "usd"),
    gt_score: f("gt_score", 70, "score"),
    dev_holding_pct: f("dev_holding_pct", 0, "pct"),
    freeze_authority_present: f("freeze_authority_present", false, "bool"),
  };
}

describe("risk score", () => {
  it("does not punish authority revocation like a rotation", () => {
    const revoked = {
      ...base(),
      prev_mint_authority: f("prev_mint_authority", "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU", "text"),
      mint_authority: f("mint_authority", "none", "text"),
      mint_authority_present: f("mint_authority_present", false, "bool"),
    };
    expect(computeRiskScore(revoked)).toBe(6);
  });

  it("adds weight for a live authority at a changed address", () => {
    const rotated = {
      ...base(),
      prev_mint_authority: f("prev_mint_authority", "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU", "text"),
      mint_authority: f("mint_authority", "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM", "text"),
      mint_authority_present: f("mint_authority_present", true, "bool"),
    };
    expect(computeRiskScore(rotated)).toBeGreaterThan(30);
  });
});
