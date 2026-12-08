import { loadEnv } from "../src/lib/env";

loadEnv();

const { fakeAuthority, setDemoAuthority, clearDemoAuthority } = await import("../src/lib/demo");
const { getTokens, getPolicy, getTokenRow } = await import("../src/lib/db/queries");
const { scanToken } = await import("../src/lib/scanner");

const action = process.argv[2] ?? "rotate";
const mintArg = process.argv[3];
const tokens = await getTokens();
const row = mintArg ? await getTokenRow(mintArg) : tokens[0];

if (!row) {
  console.error("No token found. Run `npm run demo:seed` first.");
  process.exit(1);
}

if (action === "clear") {
  await clearDemoAuthority(row.mint);
  console.log(`[mintwatch] cleared simulated authority for ${row.symbol}`);
} else {
  const address = process.argv[4] || fakeAuthority();
  await setDemoAuthority(row.mint, address);
  console.log(`[mintwatch] simulated mint authority for ${row.symbol} → ${address}`);
}
console.log(`[mintwatch] policy cooldown: ${(await getPolicy()).cooldownMinutes}m`);

const result = await scanToken(row.mint, { reason: "demo-simulate" });
console.log(JSON.stringify(result, null, 2));
