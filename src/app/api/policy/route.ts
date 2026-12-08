import { NextResponse } from "next/server";
import { z } from "zod";
import { addAudit, getPolicy, savePolicy } from "@/lib/db/queries";
import { ThresholdsSchema, TokenPolicyOverrideSchema, type Policy } from "@/lib/policy";
import { guardMutation, internalError, readJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PolicySchema = z
  .object({
    thresholds: ThresholdsSchema,
    cooldownMinutes: z.number().int().min(1).max(1440),
    scanIntervalSeconds: z.number().int().min(30).max(3600),
    staleAfterSeconds: z.number().int().min(30).max(3600),
    channels: z.object({ telegram: z.boolean(), discord: z.boolean() }).strict(),
    autoPrepareExit: z.boolean(),
    exitQuoteUsd: z.number().min(10).max(10_000_000),
    rules: z.record(z.string().max(64), z.boolean()),
    tokenOverrides: z
      .record(z.string().min(32).max(44), TokenPolicyOverrideSchema)
      .default({}),
  })
  .strict();

export async function GET() {
  return NextResponse.json({ ok: true, policy: await getPolicy() });
}

export async function PUT(req: Request) {
  const denied = guardMutation(req, { key: "policy.save", limit: 20, windowMs: 60_000 });
  if (denied) return denied;
  const raw = await readJson(req);
  if (!raw.ok) return raw.response;
  try {
    const parsed = PolicySchema.safeParse(raw.body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") },
        { status: 400 },
      );
    }
    const policy: Policy = parsed.data;
    await savePolicy(policy);
    await addAudit({
      kind: "action",
      tool: "policy.save",
      endpoint: "policy",
      status: "ok",
      detail: { cooldownMinutes: policy.cooldownMinutes, scanIntervalSeconds: policy.scanIntervalSeconds },
    });
    return NextResponse.json({ ok: true, policy });
  } catch (err) {
    return internalError("api.policy.put", err);
  }
}
