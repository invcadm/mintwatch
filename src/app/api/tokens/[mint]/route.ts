import { NextResponse } from "next/server";
import { getTokenRow, setTokenEnabled } from "@/lib/db/queries";
import { addAudit } from "@/lib/db/queries";
import { guardMutation, internalError } from "@/lib/http";
import { isValidMint } from "@/lib/collector";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const denied = guardMutation(req, { key: "tokens.disable", limit: 10, windowMs: 60_000 });
  if (denied) return denied;
  const { mint } = await params;
  if (!isValidMint(mint)) return NextResponse.json({ ok: false, error: "Invalid mint address." }, { status: 400 });
  try {
    const row = await getTokenRow(mint);
    if (!row) return NextResponse.json({ ok: false, error: "Token not found." }, { status: 404 });
    await setTokenEnabled(mint, false);
    await addAudit({ kind: "action", tokenMint: mint, tool: "tokens.disable", endpoint: "watchlist", status: "ok" });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return internalError("api.tokens.disable", err);
  }
}
