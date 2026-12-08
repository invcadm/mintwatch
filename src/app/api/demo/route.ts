import { NextResponse } from "next/server";
import { z } from "zod";
import { addAudit, getTokenRow, insertAction } from "@/lib/db/queries";
import { clearDemoAuthority, fakeAuthority, listDemoAuthorities, resetDemoData, runBadDraftChallenge, setDemoAuthority } from "@/lib/demo";
import { scanAll, scanToken } from "@/lib/scanner";
import { seedWatchlist } from "@/lib/seed";
import { isValidMint } from "@/lib/collector";
import { guardMutation, internalError, readJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const Body = z.object({
  action: z.enum(["rotate", "clear", "reset", "challenge", "seed"]),
  mint: z.string().min(32).max(44).optional(),
  address: z.string().min(32).max(44).optional(),
});

export async function POST(req: Request) {
  const denied = guardMutation(req, { key: "demo", limit: 10, windowMs: 60_000 });
  if (denied) return denied;
  const raw = await readJson(req);
  if (!raw.ok) return raw.response;
  try {
    const parsed = Body.safeParse(raw.body);
    if (!parsed.success) return NextResponse.json({ ok: false, error: "Unknown demo action." }, { status: 400 });
    const { action, mint, address } = parsed.data;
    if (mint && !isValidMint(mint)) return NextResponse.json({ ok: false, error: "Invalid mint address." }, { status: 400 });
    if (address && !isValidMint(address)) return NextResponse.json({ ok: false, error: "Invalid authority address." }, { status: 400 });

    const demoEnabled = process.env.DEMO_MODE !== "false";

    if (action === "challenge") {
      if (mint) {
        const token = await getTokenRow(mint);
        if (!token) return NextResponse.json({ ok: false, error: "Token not in watchlist." }, { status: 404 });
      }
      const result = await runBadDraftChallenge(mint);
      await addAudit({
        kind: "action",
        tokenMint: mint ?? null,
        tool: "demo.challenge",
        endpoint: "verifier",
        status: result.report.ok ? "unexpected-pass" : "rejected",
        detail: { unmatched: result.report.unmatched },
      });
      return NextResponse.json({ ok: true, challenge: result });
    }

    if (!demoEnabled) {
      return NextResponse.json({ ok: false, error: "Demo controls are disabled." }, { status: 403 });
    }

    if (action === "seed") {
      const result = await seedWatchlist({ scan: true, force: false });
      await addAudit({ kind: "action", tool: "demo.seed", endpoint: "watchlist", status: "ok", detail: result });
      return NextResponse.json({ ok: true, result });
    }

    if (action === "reset") {
      const cleared = await resetDemoData();
      const results = await scanAll({ reason: "demo-reset" });
      await addAudit({ kind: "action", tool: "demo.reset", endpoint: "demo", status: "ok", detail: cleared });
      return NextResponse.json({ ok: true, cleared, results });
    }

    if (!mint) return NextResponse.json({ ok: false, error: "Choose a token." }, { status: 400 });
    const token = await getTokenRow(mint);
    if (!token) return NextResponse.json({ ok: false, error: "Token not in watchlist." }, { status: 404 });

    if (action === "clear") {
      await clearDemoAuthority(mint);
      const result = await scanToken(mint, { reason: "demo-clear" });
      await insertAction({ tokenMint: mint, kind: "demo_clear", status: "ok", payload: {} });
      return NextResponse.json({ ok: true, result, authorities: await listDemoAuthorities() });
    }

    const state = await setDemoAuthority(mint, address ?? fakeAuthority());
    const result = await scanToken(mint, { reason: "demo-rotate" });
    await insertAction({ tokenMint: mint, kind: "demo_rotate", status: "ok", payload: state });
    await addAudit({ kind: "action", tokenMint: mint, tool: "demo.rotate", endpoint: "authority", status: "ok", detail: { authority: state.address } });
    return NextResponse.json({ ok: true, state, result, authorities: await listDemoAuthorities() });
  } catch (err) {
    return internalError("api.demo", err);
  }
}
