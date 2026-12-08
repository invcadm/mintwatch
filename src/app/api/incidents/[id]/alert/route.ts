import { NextResponse } from "next/server";
import { addAudit, getTokenRow, incidentById, toToken, getPolicy } from "@/lib/db/queries";
import { notifyIncident } from "@/lib/notifier";
import { guardMutation, internalError } from "@/lib/http";
import type { IncidentClaim } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = guardMutation(req, { key: "incident.alert", limit: 5, windowMs: 60_000 });
  if (denied) return denied;
  const { id } = await params;
  try {
    const incident = await incidentById(id);
    if (!incident) return NextResponse.json({ ok: false, error: "Incident not found." }, { status: 404 });
    const tokenRow = await getTokenRow(incident.tokenMint);
    if (!tokenRow) return NextResponse.json({ ok: false, error: "Token not found." }, { status: 404 });
    const policy = await getPolicy();
    const claims = (incident.claims as IncidentClaim[] | null) ?? [];
    const result = await notifyIncident(incident, toToken(tokenRow), claims, policy);
    return NextResponse.json({ ok: true, sent: result.sent, results: result.results });
  } catch (err) {
    await addAudit({ kind: "action", incidentId: id, tool: "notify", endpoint: "manual", status: "error", detail: { error: String(err) } });
    return internalError("api.incident.alert", err);
  }
}
