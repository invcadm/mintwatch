import { NextResponse } from "next/server";
import { z } from "zod";
import { addAudit, getPolicy, getTokenRow, incidentById, insertAction, latestSnapshot, toToken } from "@/lib/db/queries";
import { prepareExitQuote } from "@/lib/exit";
import { fetchOrder, hasJupiterKey, USDC_MINT } from "@/lib/jupiter";
import { guardMutation, internalError, readJson } from "@/lib/http";
import type { FactMap } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const Body = z.object({
  usdAmount: z.number().min(10).max(10_000_000).optional(),
  taker: z.string().regex(MINT_RE).optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = guardMutation(req, { key: "incident.exit", limit: 15, windowMs: 60_000 });
  if (denied) return denied;
  const raw = await readJson(req);
  if (!raw.ok) return raw.response;
  const { id } = await params;
  try {
    const parsed = Body.safeParse(raw.body ?? {});
    if (!parsed.success) return NextResponse.json({ ok: false, error: "Invalid exit request." }, { status: 400 });
    const incident = await incidentById(id);
    if (!incident) return NextResponse.json({ ok: false, error: "Incident not found." }, { status: 404 });
    const tokenRow = await getTokenRow(incident.tokenMint);
    if (!tokenRow) return NextResponse.json({ ok: false, error: "Token not found." }, { status: 404 });
    const token = toToken(tokenRow);
    const snapshot = await latestSnapshot(token.mint);
    if (!snapshot) return NextResponse.json({ ok: false, error: "No snapshot available." }, { status: 409 });
    const facts = snapshot.facts as FactMap;
    const policy = await getPolicy();
    const usdAmount = parsed.data.usdAmount ?? policy.exitQuoteUsd;
    const taker = parsed.data.taker ?? null;

    const price = Number(facts.price_usd?.value ?? 0);
    if (!price || price <= 0) return NextResponse.json({ ok: false, error: "No verified price fact for this token." }, { status: 409 });
    const amountTokens = usdAmount / price;
    const decimals = Number.isInteger(token.decimals) && token.decimals >= 0 && token.decimals <= 18 ? token.decimals : 9;
    const amountRaw = BigInt(Math.max(1, Math.floor(amountTokens * 10 ** decimals))).toString();

    if (taker && hasJupiterKey()) {
      try {
        const { order, raw: orderRaw } = await fetchOrder({
          inputMint: token.mint,
          outputMint: USDC_MINT,
          amount: amountRaw,
          taker,
          slippageBps: 100,
        });
        await insertAction({
          incidentId: id,
          tokenMint: token.mint,
          kind: "exit_order",
          status: "prepared",
          payload: { order, raw: orderRaw, usdAmount, amountTokens, taker, requiresSignature: true },
        });
        await addAudit({
          kind: "action",
          tokenMint: token.mint,
          incidentId: id,
          tool: "jup.order",
          endpoint: "GET /swap/v2/order",
          status: "ok",
          detail: { usdAmount, amountRaw, outAmount: order.outAmount, taker },
        });
        return NextResponse.json({
          ok: true,
          quote: order,
          transaction: order.transaction,
          amountTokens,
          usdNotional: usdAmount,
          outputUsd: Number(order.outAmount) / 1e6,
          status: "prepared",
        });
      } catch (err) {
        await addAudit({
          kind: "action",
          tokenMint: token.mint,
          incidentId: id,
          tool: "jup.order",
          endpoint: "GET /swap/v2/order",
          status: "error",
          detail: { error: err instanceof Error ? err.message : String(err) },
        });
      }
    }

    const quote = await prepareExitQuote({ token, facts, policy, incidentId: id, usdAmount });
    if (!quote.ok) return NextResponse.json({ ok: false, error: "Exit quote unavailable.", status: "error" }, { status: 502 });
    return NextResponse.json({
      ok: true,
      quote: quote.quote,
      amountTokens: quote.amountTokens,
      usdNotional: quote.usdNotional,
      outputUsd: quote.outputUsd,
      status: "quote-only",
    });
  } catch (err) {
    return internalError("api.incident.exit", err);
  }
}
