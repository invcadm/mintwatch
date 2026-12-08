import { NextResponse } from "next/server";
import { addAudit, incidentById, insertAction, setIncidentStatus } from "@/lib/db/queries";
import { guardMutation, internalError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = guardMutation(req, { key: "incident.ack", limit: 20, windowMs: 60_000 });
  if (denied) return denied;
  const { id } = await params;
  try {
    const incident = await incidentById(id);
    if (!incident) return NextResponse.json({ ok: false, error: "Incident not found." }, { status: 404 });
    await setIncidentStatus(id, "acknowledged");
    await insertAction({ incidentId: id, tokenMint: incident.tokenMint, kind: "acknowledge", status: "ok", payload: { at: Date.now() } });
    await addAudit({ kind: "action", tokenMint: incident.tokenMint, incidentId: id, tool: "acknowledge", endpoint: "incident", status: "ok" });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return internalError("api.incident.ack", err);
  }
}
