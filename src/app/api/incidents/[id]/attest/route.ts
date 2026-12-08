import { NextResponse } from "next/server";
import { z } from "zod";
import { addAudit, incidentById, insertAction } from "@/lib/db/queries";
import { buildAttestationTransaction } from "@/lib/attest";
import { guardMutation, internalError, readJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const Body = z.object({ wallet: z.string().regex(MINT_RE) });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = guardMutation(req, { key: "incident.attest", limit: 10, windowMs: 60_000 });
  if (denied) return denied;
  const raw = await readJson(req);
  if (!raw.ok) return raw.response;
  const { id } = await params;
  try {
    const parsed = Body.safeParse(raw.body);
    if (!parsed.success) return NextResponse.json({ ok: false, error: "A wallet address is required." }, { status: 400 });
    const incident = await incidentById(id);
    if (!incident) return NextResponse.json({ ok: false, error: "Incident not found." }, { status: 404 });
    const wallet = parsed.data.wallet;
    const built = await buildAttestationTransaction(incident, wallet);
    await insertAction({
      incidentId: id,
      tokenMint: incident.tokenMint,
      kind: "attest_prepared",
      status: "prepared",
      payload: { memo: built.memo, digest: built.digest, wallet, cluster: built.cluster },
    });
    await addAudit({ kind: "action", tokenMint: incident.tokenMint, incidentId: id, tool: "memo.prepare", endpoint: "solana:memo", status: "ok", detail: { memo: built.memo, digest: built.digest } });
    return NextResponse.json({ ok: true, ...built });
  } catch (err) {
    return internalError("api.incident.attest", err);
  }
}
