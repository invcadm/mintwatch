export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const SOL_MINT = "So11111111111111111111111111111111111111112";

const V1 = (process.env.JUPITER_V1_API_URL || "https://lite-api.jup.ag/swap/v1").replace(/\/$/, "");
const V2 = (process.env.JUPITER_API_URL || "https://api.jup.ag/swap/v2").replace(/\/$/, "");
const KEY = process.env.JUPITER_API_KEY?.trim();

export type JupiterQuote = {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string | null;
  priceImpactPct: number;
  slippageBps: number;
  route: string[];
  source: "v1" | "v2";
  fetchedAt: number;
};

export type JupiterOrder = JupiterQuote & {
  transaction: string;
  requestId: string | null;
};

function headers(extra: Record<string, string> = {}) {
  return { accept: "application/json", ...(KEY ? { "x-api-key": KEY } : {}), ...extra };
}

function num(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

/** Jupiter reports price impact as a fraction (0.0001 = 0.01%). Guard against percent. */
function normalizeImpact(raw: unknown): number {
  const n = num(raw);
  if (n === null || n < 0) return 0;
  return n <= 1 ? n * 100 : n;
}

function routeOf(raw: unknown): string[] {
  const data = raw as { routePlan?: Array<{ swapInfo?: { label?: string } }> } | null;
  return (data?.routePlan ?? []).map((r) => r.swapInfo?.label ?? "").filter(Boolean);
}

export async function fetchQuote(params: {
  inputMint: string;
  outputMint: string;
  amount: string;
  slippageBps?: number;
}): Promise<{ raw: unknown; quote: JupiterQuote }> {
  const url = new URL(`${V1}/quote`);
  url.searchParams.set("inputMint", params.inputMint);
  url.searchParams.set("outputMint", params.outputMint);
  url.searchParams.set("amount", params.amount);
  url.searchParams.set("slippageBps", String(params.slippageBps ?? 100));
  url.searchParams.set("restrictIntermediateTokens", "true");
  const res = await fetch(url, {
    headers: headers(),
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Jupiter quote ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const raw = (await res.json()) as Record<string, unknown>;
  if (typeof raw.outAmount !== "string") throw new Error("Jupiter quote missing outAmount");
  return {
    raw,
    quote: {
      inputMint: params.inputMint,
      outputMint: params.outputMint,
      inAmount: String(raw.inAmount ?? params.amount),
      outAmount: String(raw.outAmount),
      otherAmountThreshold: typeof raw.otherAmountThreshold === "string" ? raw.otherAmountThreshold : null,
      priceImpactPct: normalizeImpact(raw.priceImpactPct),
      slippageBps: Number(raw.slippageBps ?? params.slippageBps ?? 100),
      route: routeOf(raw),
      source: "v1",
      fetchedAt: Date.now(),
    },
  };
}

export async function fetchOrder(params: {
  inputMint: string;
  outputMint: string;
  amount: string;
  taker: string;
  slippageBps?: number;
}): Promise<{ raw: unknown; order: JupiterOrder }> {
  if (!KEY) throw new Error("Jupiter Swap v2 requires JUPITER_API_KEY");
  const url = new URL(`${V2}/order`);
  url.searchParams.set("inputMint", params.inputMint);
  url.searchParams.set("outputMint", params.outputMint);
  url.searchParams.set("amount", params.amount);
  url.searchParams.set("taker", params.taker);
  url.searchParams.set("slippageBps", String(params.slippageBps ?? 100));
  const res = await fetch(url, {
    headers: headers(),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Jupiter order ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const raw = (await res.json()) as Record<string, unknown>;
  if (typeof raw.transaction !== "string") throw new Error("Jupiter order missing transaction");
  return {
    raw,
    order: {
      inputMint: params.inputMint,
      outputMint: params.outputMint,
      inAmount: String(raw.inAmount ?? params.amount),
      outAmount: String(raw.outAmount ?? "0"),
      otherAmountThreshold: null,
      priceImpactPct: normalizeImpact(raw.priceImpactPct),
      slippageBps: Number(params.slippageBps ?? 100),
      route: routeOf(raw),
      source: "v2",
      fetchedAt: Date.now(),
      transaction: raw.transaction,
      requestId: typeof raw.requestId === "string" ? raw.requestId : null,
    },
  };
}

export function hasJupiterKey(): boolean {
  return Boolean(KEY);
}
