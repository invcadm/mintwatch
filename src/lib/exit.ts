import { addAudit, insertAction } from "./db/queries";
import { fetchQuote, type JupiterQuote } from "./jupiter";
import { USDC_MINT } from "./jupiter";
import type { Policy } from "./policy";
import type { FactMap, Token } from "./types";

export type ExitQuoteResult =
  | {
      ok: true;
      actionId: string;
      quote: JupiterQuote;
      amountRaw: string;
      amountTokens: number;
      usdNotional: number;
      outputUsd: number;
      usdcMint: string;
    }
  | { ok: false; actionId: string; error: string };

/**
 * "Prepare exit" never signs. It assembles a quote the human can inspect and,
 * if a wallet is connected later, hand to Phantom.
 */
export async function prepareExitQuote(params: {
  token: Token;
  facts: FactMap;
  policy: Policy;
  incidentId: string;
  usdAmount?: number;
}): Promise<ExitQuoteResult> {
  const { token, facts, policy, incidentId } = params;
  const price = Number(facts.price_usd?.value ?? 0);
  const usd = params.usdAmount ?? policy.exitQuoteUsd;
  if (!price || !Number.isFinite(price) || price <= 0) {
    const actionId = await insertAction({
      incidentId,
      tokenMint: token.mint,
      kind: "exit_quote",
      status: "error",
      payload: { error: "No price fact available" },
    });
    return { ok: false, actionId, error: "No price fact available" };
  }
  const tokens = usd / price;
  const decimals = Number.isInteger(token.decimals) && token.decimals >= 0 && token.decimals <= 18 ? token.decimals : 9;
  const amountRaw = BigInt(Math.max(1, Math.floor(tokens * 10 ** decimals))).toString();

  try {
    const { quote, raw } = await fetchQuote({
      inputMint: token.mint,
      outputMint: USDC_MINT,
      amount: amountRaw,
      slippageBps: 100,
    });
    const outputUsd = Number(quote.outAmount) / 1e6;
    const actionId = await insertAction({
      incidentId,
      tokenMint: token.mint,
      kind: "exit_quote",
      status: "prepared",
      payload: {
        quote,
        raw,
        amountRaw,
        amountTokens: tokens,
        usdNotional: usd,
        outputUsd,
        usdcMint: USDC_MINT,
        taker: null,
        requiresSignature: true,
      },
    });
    await addAudit({
      kind: "action",
      tokenMint: token.mint,
      incidentId,
      tool: "jup.quote",
      endpoint: "GET /swap/v1/quote",
      status: "ok",
      detail: { amountRaw, usdNotional: usd, outAmount: quote.outAmount, impact: quote.priceImpactPct },
    });
    return { ok: true, actionId, quote, amountRaw, amountTokens: tokens, usdNotional: usd, outputUsd, usdcMint: USDC_MINT };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const actionId = await insertAction({
      incidentId,
      tokenMint: token.mint,
      kind: "exit_quote",
      status: "error",
      payload: { error: message, usdNotional: usd },
    });
    await addAudit({
      kind: "action",
      tokenMint: token.mint,
      incidentId,
      tool: "jup.quote",
      endpoint: "GET /swap/v1/quote",
      status: "error",
      detail: { error: message },
    });
    return { ok: false, actionId, error: message };
  }
}
