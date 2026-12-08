import { NextResponse } from "next/server";
import { z } from "zod";
import { addAudit, actionsForIncident, incidentById, insertAction } from "@/lib/db/queries";
import { memoFor, verifyAttestation } from "@/lib/attest";
import { guardMutation, internalError, readJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({ signature: z.string().min(32).max(200) });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = guardMutation(req, { key: "incident.attest.confirm", limit: 10, windowMs: 60_000 });
  if (denied) return denied;
  const raw = await readJson(req);
  if (!raw.ok) return raw.response;
  const { id } = await params;
  try {
    const parsed = Body.safeParse(raw.body);
    if (!parsed.success) return NextResponse.json({ ok: false, error: "Signature is required." }, { status: 400 });
    const incident = await incidentById(id);
    if (!incident) return NextResponse.json({ ok: false, error: "Incident not found." }, { status: 404 });
    const prepared = (await actionsForIncident(id)).find((action) => action.kind === "attest_prepared");
    const preparedWallet = (prepared?.payload as { wallet?: unknown } | null)?.wallet;
    if (typeof preparedWallet !== "string") {
      return NextResponse.json({ ok: false, error: "Prepare an attestation before confirming it." }, { status: 400 });
    }
    const { memo: expectedMemo } = memoFor(incident);
    const check = await verifyAttestation(parsed.data.signature, id, expectedMemo, preparedWallet);
    await insertAction({
      incidentId: id,
      tokenMint: incident.tokenMint,
      kind: "attest",
      status: check.ok ? "confirmed" : "error",
      payload: { signature: parsed.data.signature, wallet: preparedWallet, ...check },
    });
    await addAudit({
      kind: "action",
      tokenMint: incident.tokenMint,
      incidentId: id,
      tool: "memo.verify",
      endpoint: "solana:getTransaction",
      status: check.ok ? "ok" : "error",
      detail: { signature: parsed.data.signature, wallet: preparedWallet, memo: check.memo, error: check.error },
    });
    return NextResponse.json({ ok: check.ok, check, explorer: `https://solscan.io/tx/${parsed.data.signature}` });
  } catch (err) {
    return internalError("api.incident.attest.confirm", err);
  }
}
