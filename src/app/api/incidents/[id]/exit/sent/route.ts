import { NextResponse } from "next/server";
import { z } from "zod";
import { addAudit, incidentById, insertAction } from "@/lib/db/queries";
import { guardMutation, internalError, readJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ signature: z.string().min(32).max(200) });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = guardMutation(req, { key: "incident.exit.sent", limit: 15, windowMs: 60_000 });
  if (denied) return denied;
  const raw = await readJson(req);
  if (!raw.ok) return raw.response;
  const { id } = await params;
  try {
    const parsed = Body.safeParse(raw.body);
    if (!parsed.success) return NextResponse.json({ ok: false, error: "Signature required." }, { status: 400 });
    const incident = await incidentById(id);
    if (!incident) return NextResponse.json({ ok: false, error: "Incident not found." }, { status: 404 });
    const signature = parsed.data.signature;
    await insertAction({
      incidentId: id,
      tokenMint: incident.tokenMint,
      kind: "exit_sent",
      status: "submitted",
      payload: { signature, at: Date.now(), explorer: `https://solscan.io/tx/${signature}` },
    });
    await addAudit({ kind: "action", tokenMint: incident.tokenMint, incidentId: id, tool: "exit.sign", endpoint: "phantom", status: "ok", detail: { signature } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return internalError("api.incident.exit.sent", err);
  }
}
