import { loadEnv } from "../src/lib/env";

loadEnv();

const { resetDemoData } = await import("../src/lib/demo");
const { scanAll } = await import("../src/lib/scanner");

const cleared = await resetDemoData();
console.log("[mintwatch] cleared", cleared, "— rescanning");
const results = await scanAll({ reason: "reset" });
console.log(JSON.stringify(results.map((r) => ({ mint: r.mint, ok: r.ok, risk: r.riskScore, incidents: r.incidents.length, error: r.error })), null, 2));
