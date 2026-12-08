import { getTokens, getSystemState, setSystemState, upsertToken } from "./db/queries";
import { FIXTURE_TOKENS } from "./fixtures";
import { isFixtureMode } from "./coingecko";
import { previewToken } from "./collector";
import { addAudit } from "./db/queries";

export type SeedResult = {
  added: number;
  scanned: number;
  errors: string[];
  skipped: boolean;
};

/** Add the three reference tokens if the watchlist is empty (or on demand). */
export async function seedWatchlist(opts: { scan?: boolean; force?: boolean } = {}): Promise<SeedResult> {
  const existing = await getTokens(true);
  if (existing.length > 0 && !opts.force) {
    return { added: 0, scanned: 0, errors: [], skipped: true };
  }

  const live = !isFixtureMode();
  const errors: string[] = [];
  let added = 0;
  for (const t of FIXTURE_TOKENS) {
    if (existing.some((e) => e.mint === t.mint)) continue;
    let name = t.name;
    let symbol = t.symbol;
    let imageUrl: string | null = null;
    let decimals = t.decimals;
    if (live) {
      try {
        const preview = await previewToken(t.mint);
        if (preview) {
          name = preview.name;
          symbol = preview.symbol;
          imageUrl = preview.imageUrl;
          decimals = preview.decimals;
        }
      } catch (err) {
        errors.push(`${t.symbol}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    await upsertToken({
      mint: t.mint,
      name,
      symbol,
      imageUrl,
      decimals,
      sourceMode: live ? "live" : "fixture",
    });
    added += 1;
  }

  await setSystemState("seed:at", Date.now());
  await addAudit({
    kind: "system",
    tool: "seed",
    endpoint: "watchlist",
    status: errors.length ? "partial" : "ok",
    detail: { added, live, errors },
  });

  let scanned = 0;
  if (opts.scan !== false && added > 0) {
    const { scanAll } = await import("./scanner");
    const results = await scanAll({ reason: "seed" });
    scanned = results.filter((r) => r.ok).length;
  }
  return { added, scanned, errors, skipped: false };
}

export async function seedIfEmpty(): Promise<SeedResult> {
  const seeded = await getSystemState<number>("seed:at");
  const tokens = await getTokens(true);
  if (tokens.length > 0) return { added: 0, scanned: 0, errors: [], skipped: true };
  if (seeded) return { added: 0, scanned: 0, errors: [], skipped: true };
  return seedWatchlist({ scan: true });
}
