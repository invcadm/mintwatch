import { NextResponse } from "next/server";
import { z } from "zod";
import { getTokens, upsertToken } from "@/lib/db/queries";
import { isValidMint, previewToken } from "@/lib/collector";
import { isFixtureMode } from "@/lib/coingecko";
import { fixtureToken } from "@/lib/fixtures";
import { scanToken } from "@/lib/scanner";
import { addAudit } from "@/lib/db/queries";
import { guardMutation, internalError, readJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const Body = z.object({ mint: z.string().min(32).max(44) });
const MAX_WATCHLIST = 20;

export async function GET() {
  const tokens = await getTokens(true);
  return NextResponse.json({ ok: true, tokens: tokens.map((t) => ({ mint: t.mint, symbol: t.symbol, name: t.name, enabled: t.enabled })) });
}

export async function POST(req: Request) {
  const denied = guardMutation(req, { key: "tokens.add", limit: 10, windowMs: 60_000 });
  if (denied) return denied;
  const raw = await readJson(req);
  if (!raw.ok) return raw.response;
  try {
    const parsed = Body.safeParse(raw.body);
    if (!parsed.success) return NextResponse.json({ ok: false, error: "Provide a Solana mint address." }, { status: 400 });
    const mint = parsed.data.mint.trim();
    if (!isValidMint(mint)) return NextResponse.json({ ok: false, error: "That is not a valid base58 mint address." }, { status: 400 });

    const allTokens = await getTokens(true);
    const existing = allTokens.find((t) => t.mint === mint);
    if (existing) return NextResponse.json({ ok: false, error: `${existing.symbol} is already on the watchlist.` }, { status: 409 });
    if (allTokens.length >= MAX_WATCHLIST) {
      return NextResponse.json({ ok: false, error: `Watchlist limit is ${MAX_WATCHLIST} tokens.` }, { status: 429 });
    }

    const preview = isFixtureMode() ? null : await previewToken(mint);
    const fixture = fixtureToken(mint);
    if (!preview && !isFixtureMode()) {
      return NextResponse.json({ ok: false, error: "CoinGecko has no onchain token at that mint." }, { status: 422 });
    }
    const symbol = preview?.symbol ?? fixture?.symbol ?? "TOKEN";
    const name = preview?.name ?? fixture?.name ?? "Unindexed token";
    const decimals = preview?.decimals ?? fixture?.decimals ?? 9;

    await upsertToken({
      mint,
      symbol,
      name,
      imageUrl: preview?.imageUrl ?? null,
      decimals,
      sourceMode: isFixtureMode() ? "fixture" : "live",
    });
    await addAudit({ kind: "action", tool: "tokens.add", endpoint: "watchlist", status: "ok", tokenMint: mint, detail: { symbol } });
    const scan = await scanToken(mint, { reason: "manual-add" });
    return NextResponse.json({ ok: true, token: { mint, symbol, name }, scan });
  } catch (err) {
    return internalError("api.tokens.add", err);
  }
}
