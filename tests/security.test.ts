import { describe, expect, it } from "vitest";
import { hitRateLimit, readJson, sameOrigin } from "@/lib/http";
import { sanitizeTokenOverrides } from "@/lib/policy";

const MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

function req(url: string, headers: Record<string, string> = {}, body?: string): Request {
  return new Request(url, { method: "POST", headers, body });
}

describe("mutation guards", () => {
  it("accepts a same-origin browser write", () => {
    expect(sameOrigin(req("http://localhost:3000/api/scan", { origin: "http://localhost:3000", host: "localhost:3000" }))).toBe(true);
  });

  it("rejects a cross-origin write", () => {
    expect(sameOrigin(req("http://localhost:3000/api/policy", { origin: "https://evil.example", host: "localhost:3000" }))).toBe(false);
  });

  it("rejects cross-site fetch metadata", () => {
    expect(sameOrigin(req("http://localhost:3000/api/demo", { "sec-fetch-site": "cross-site", host: "localhost:3000" }))).toBe(false);
  });

  it("limits repeated writes", () => {
    const key = `test-${crypto.randomUUID()}`;
    expect(hitRateLimit(key, 2, 60_000).ok).toBe(true);
    expect(hitRateLimit(key, 2, 60_000).ok).toBe(true);
    const blocked = hitRateLimit(key, 2, 60_000);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfter).toBeGreaterThan(0);
  });

  it("rejects oversized JSON before parsing it", async () => {
    const result = await readJson(req("http://localhost/api", {}, `{"x":"${"a".repeat(2000)}"}`), 256);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(413);
  });
});

describe("policy override sanitation", () => {
  it("keeps valid overrides", () => {
    const parsed = sanitizeTokenOverrides({
      [MINT]: { cooldownMinutes: 15, disabledRules: ["price-crash"], thresholds: { top10Pct: 60 } },
    });
    expect(parsed[MINT]?.cooldownMinutes).toBe(15);
    expect(parsed[MINT]?.thresholds?.top10Pct).toBe(60);
  });

  it("drops malformed overrides instead of crashing the worker", () => {
    const parsed = sanitizeTokenOverrides({
      [MINT]: { disabledRules: "price-crash", cooldownMinutes: 99999 },
      short: { cooldownMinutes: 5 },
      other: { thresholds: { top10Pct: "high" } },
    });
    expect(parsed).toEqual({});
  });
});
