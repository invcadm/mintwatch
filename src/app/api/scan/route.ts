import { NextResponse } from "next/server";
import { scanAll, scanToken } from "@/lib/scanner";
import { addAudit } from "@/lib/db/queries";
import { isValidMint } from "@/lib/collector";
import { guardMutation, internalError, readJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  const denied = guardMutation(req, { key: "scan", limit: 6, windowMs: 60_000 });
  if (denied) return denied;
  const body = await readJson(req);
  if (!body.ok) return body.response;
  try {
    const mint = typeof (body.body as { mint?: unknown })?.mint === "string" ? (body.body as { mint: string }).mint : undefined;
    if (mint && !isValidMint(mint)) {
      return NextResponse.json({ ok: false, error: "Invalid mint address." }, { status: 400 });
    }
    if (mint) {
      const result = await scanToken(mint, { reason: "manual" });
      return NextResponse.json({ ok: result.ok, results: [result], error: result.error });
    }
    const results = await scanAll({ reason: "manual" });
    await addAudit({ kind: "action", tool: "scan", endpoint: "manual:all", status: "ok", detail: { tokens: results.length } });
    return NextResponse.json({ ok: true, results });
  } catch (err) {
    return internalError("api.scan", err);
  }
}
