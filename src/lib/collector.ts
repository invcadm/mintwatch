import * as cg from "./coingecko";
import { EvidenceRecorder } from "./evidence";
import { FIXTURE_TOKENS, fixtureData, fixtureHolders, fixtureHoldersChart, fixtureInfo, fixtureLargestAccounts, fixtureMintState, fixtureOhlcv, fixturePools, fixtureSimplePrice, fixtureToken, type FixtureToken } from "./fixtures";
import type { RawBundle } from "./facts";
import { fetchLargestAccounts, fetchMintState } from "./solana";
import type { Evidence } from "./types";

export type CollectMode = "live" | "fixture" | "demo" | "rpc";

export type TokenIdentity = {
  mint: string;
  name: string;
  symbol: string;
  decimals: number;
};

export type DemoAuthority = { present: boolean; address: string | null; createdAt?: number };

export type CollectResult = {
  bundle: RawBundle;
  evidence: Evidence[];
  mode: CollectMode;
  simulated: boolean;
  recorder: EvidenceRecorder;
};

const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isValidMint(mint: string): boolean {
  return MINT_RE.test(mint);
}

function fixtureFor(identity: TokenIdentity): FixtureToken {
  return (
    fixtureToken(identity.mint) ?? {
      ...FIXTURE_TOKENS[0],
      mint: identity.mint,
      name: identity.name || "Fixture token",
      symbol: identity.symbol || "FIXTURE",
      decimals: identity.decimals || 9,
    }
  );
}

function topPool(bundlePools: unknown): Record<string, unknown> | null {
  const data = (bundlePools as { data?: unknown[] } | null)?.data;
  if (!Array.isArray(data)) return null;
  const attrs = data
    .map((p) => (p as { attributes?: Record<string, unknown> })?.attributes)
    .filter((a): a is Record<string, unknown> => Boolean(a));
  if (!attrs.length) return null;
  return attrs.sort((a, b) => Number(b.reserve_in_usd ?? 0) - Number(a.reserve_in_usd ?? 0))[0];
}

export async function collectToken(
  identity: TokenIdentity,
  opts: { mode: CollectMode; demoAuthority?: DemoAuthority | null },
): Promise<CollectResult> {
  const { mode } = opts;
  const recorder = new EvidenceRecorder(identity.mint, mode === "demo" ? "demo" : mode === "fixture" ? "fixture" : "live");
  const simulated = mode === "fixture" || mode === "demo";
  const bundle: RawBundle = {
    info: null,
    data: null,
    holders: null,
    pools: null,
    chart: null,
    ohlcv: null,
    simple: null,
    mintState: null,
    largest: null,
  };
  let metaEvidenceId: string | undefined;

  if (mode === "rpc") {
    /* --------------------------- Solana RPC only ---------------------------- */
    const mintRaw = await recorder.capture<unknown>(
      { source: "solana", endpoint: "solana-rpc:getAccountInfo", tool: "sol.mintState", params: { mint: identity.mint }, note: "jsonParsed mint account" },
      async () => ({ data: (await fetchMintState(identity.mint)).raw }),
    );
    bundle.mintState = mintRaw;
    metaEvidenceId = recorder.items.at(-1)?.id;

    const largestRaw = await recorder.capture<unknown>(
      { source: "solana", endpoint: "solana-rpc:getTokenLargestAccounts", tool: "sol.largestAccounts", params: { mint: identity.mint }, note: "top-10 token accounts" },
      async () => ({ data: (await fetchLargestAccounts(identity.mint)).raw }),
    );
    bundle.largest = largestRaw;

    if (opts.demoAuthority) {
      const synthetic = buildSyntheticMintState(mintRaw, identity, opts.demoAuthority);
      bundle.mintState = synthetic;
      await recorder.capture(
        {
          source: "demo",
          endpoint: "demo://authority-rotation",
          tool: "demo.rotateAuthority",
          params: { mint: identity.mint, present: opts.demoAuthority.present, authority: opts.demoAuthority.address },
          note: "SIMULATED authority state for the demo — not read from chain",
          simulated: true,
        },
        async () => ({ data: synthetic }),
      );
      metaEvidenceId = recorder.items.at(-1)?.id;
    }
  } else if (mode === "fixture") {
    const f = fixtureFor(identity);
    const note = "fixture replay — not live market data";
    const fake = (endpoint: string, tool: string, params: Record<string, unknown>, value: unknown) =>
      recorder.capture({ source: "coingecko", endpoint, tool, params, note, simulated: true }, async () => ({ data: value }));

    await Promise.all([
      fake("GET /onchain/networks/solana/tokens/{address}/info", "cg.tokenInfo", { address: identity.mint }, fixtureInfo(f)),
      fake("GET /onchain/networks/solana/tokens/{address}", "cg.tokenData", { address: identity.mint }, fixtureData(f)),
      fake("GET /onchain/networks/solana/tokens/{address}/top_holders", "cg.topHolders", { address: identity.mint }, fixtureHolders(f)),
      fake("GET /onchain/networks/solana/tokens/{address}/pools", "cg.tokenPools", { address: identity.mint }, fixturePools(f)),
      fake("GET /onchain/networks/solana/tokens/{address}/holders_chart", "cg.holdersChart", { address: identity.mint, days: 7 }, fixtureHoldersChart(f)),
      fake("GET /simple/token_price/solana", "cg.cexPrice", { contract_addresses: identity.mint }, fixtureSimplePrice(f)),
    ]);
    bundle.info = fixtureInfo(f);
    bundle.data = fixtureData(f);
    bundle.holders = fixtureHolders(f);
    bundle.pools = fixturePools(f);
    bundle.chart = fixtureHoldersChart(f);
    bundle.simple = fixtureSimplePrice(f);
    await recorder.capture(
      { source: "coingecko", endpoint: `GET /onchain/networks/solana/pools/{pool}/ohlcv/hour`, tool: "cg.poolOhlcv", params: { pool: f.pool, timeframe: "hour" }, note, simulated: true },
      async () => ({ data: fixtureOhlcv(f) }),
    );
    bundle.ohlcv = fixtureOhlcv(f);
    await recorder.capture(
      { source: "solana", endpoint: "solana-rpc:getAccountInfo", tool: "sol.mintState", params: { mint: identity.mint }, note, simulated: true },
      async () => ({ data: fixtureMintState(f) }),
    );
    let fixtureMint = fixtureMintState(f);
    metaEvidenceId = recorder.items.at(-1)?.id;
    if (opts.demoAuthority) {
      fixtureMint = buildSyntheticMintState(fixtureMint, identity, opts.demoAuthority);
      await recorder.capture(
        {
          source: "demo",
          endpoint: "demo://authority-rotation",
          tool: "demo.rotateAuthority",
          params: { mint: identity.mint, present: opts.demoAuthority.present, authority: opts.demoAuthority.address },
          note: "SIMULATED authority state for the demo — fixture mode",
          simulated: true,
        },
        async () => ({ data: fixtureMint }),
      );
      metaEvidenceId = recorder.items.at(-1)?.id;
    }
    bundle.mintState = fixtureMint;
    await recorder.capture(
      { source: "solana", endpoint: "solana-rpc:getTokenLargestAccounts", tool: "sol.largestAccounts", params: { mint: identity.mint }, note, simulated: true },
      async () => ({ data: fixtureLargestAccounts(f) }),
    );
    bundle.largest = fixtureLargestAccounts(f);
  } else {
    /* ------------------------------- CoinGecko ------------------------------- */
    const info = await recorder.capture<unknown>(
      { source: "coingecko", endpoint: "GET /onchain/networks/solana/tokens/{address}/info", tool: "cg.tokenInfo", params: { address: identity.mint }, maxAgeMs: 300_000 },
      async () => {
        const r = await cg.tokenInfo("solana", identity.mint);
        return { data: r.value, ageMs: r.ageMs, stale: r.stale };
      },
    );
    const data = await recorder.capture<unknown>(
      { source: "coingecko", endpoint: "GET /onchain/networks/solana/tokens/{address}", tool: "cg.tokenData", params: { address: identity.mint }, maxAgeMs: 300_000 },
      async () => {
        const r = await cg.tokenData("solana", identity.mint);
        return { data: r.value, ageMs: r.ageMs, stale: r.stale };
      },
    );

    const [holders, pools, chart, simple] = await Promise.all([
      recorder.capture<unknown>(
        { source: "coingecko", endpoint: "GET /onchain/networks/solana/tokens/{address}/top_holders", tool: "cg.topHolders", params: { address: identity.mint }, maxAgeMs: 300_000 },
        async () => {
          const r = await cg.topHolders("solana", identity.mint);
          return { data: r.value, ageMs: r.ageMs, stale: r.stale };
        },
      ),
      recorder.capture<unknown>(
        { source: "coingecko", endpoint: "GET /onchain/networks/solana/tokens/{address}/pools", tool: "cg.tokenPools", params: { address: identity.mint }, maxAgeMs: 300_000 },
        async () => {
          const r = await cg.tokenPools("solana", identity.mint);
          return { data: r.value, ageMs: r.ageMs, stale: r.stale };
        },
      ),
      recorder.capture<unknown>(
        { source: "coingecko", endpoint: "GET /onchain/networks/solana/tokens/{address}/holders_chart", tool: "cg.holdersChart", params: { address: identity.mint, days: 7 }, maxAgeMs: 600_000 },
        async () => {
          const r = await cg.holdersChart("solana", identity.mint, 7);
          return { data: r.value, ageMs: r.ageMs, stale: r.stale };
        },
      ),
      recorder.capture<unknown>(
        { source: "coingecko", endpoint: "GET /simple/token_price/solana", tool: "cg.cexPrice", params: { contract_addresses: identity.mint }, maxAgeMs: 300_000 },
        async () => {
          const r = await cg.simpleTokenPrice("solana", [identity.mint]);
          return { data: r.value, ageMs: r.ageMs, stale: r.stale };
        },
      ),
    ]);

    bundle.info = info;
    bundle.data = data;
    bundle.holders = holders;
    bundle.pools = pools;
    bundle.chart = chart;
    bundle.simple = simple;

    const pool = topPool(pools);
    if (pool?.address) {
      const poolAddress = String(pool.address);
      const ohlcv = await recorder.capture<unknown>(
        { source: "coingecko", endpoint: "GET /onchain/networks/solana/pools/{pool}/ohlcv/hour", tool: "cg.poolOhlcv", params: { pool: poolAddress, timeframe: "hour", limit: 48 }, maxAgeMs: 300_000 },
        async () => {
          const r = await cg.poolOhlcv("solana", poolAddress, "hour", 1, 48);
          return { data: r.value, ageMs: r.ageMs, stale: r.stale };
        },
      );
      bundle.ohlcv = ohlcv;
    }

    /* --------------------------------- Solana -------------------------------- */
    const mintRaw = await recorder.capture<unknown>(
      { source: "solana", endpoint: "solana-rpc:getAccountInfo", tool: "sol.mintState", params: { mint: identity.mint }, note: "jsonParsed mint account" },
      async () => ({ data: (await fetchMintState(identity.mint)).raw }),
    );
    bundle.mintState = mintRaw;
    metaEvidenceId = recorder.items.at(-1)?.id;

    const largest = await recorder.capture<unknown>(
      { source: "solana", endpoint: "solana-rpc:getTokenLargestAccounts", tool: "sol.largestAccounts", params: { mint: identity.mint }, note: "top-10 token accounts" },
      async () => ({ data: (await fetchLargestAccounts(identity.mint)).raw }),
    );
    bundle.largest = largest;

    if (opts.demoAuthority) {
      const synthetic = buildSyntheticMintState(mintRaw, identity, opts.demoAuthority);
      // Reflect the simulated state in the parsed bundle, but keep the real RPC
      // read in the ledger next to it so the UI can show both.
      bundle.mintState = synthetic;
      await recorder.capture(
        {
          source: "demo",
          endpoint: "demo://authority-rotation",
          tool: "demo.rotateAuthority",
          params: { mint: identity.mint, present: opts.demoAuthority.present, authority: opts.demoAuthority.address },
          note: "SIMULATED authority state for the demo — not read from chain",
          simulated: true,
        },
        async () => ({ data: synthetic }),
      );
      metaEvidenceId = recorder.items.at(-1)?.id;
    }
  }

  if (metaEvidenceId) {
    bundle.meta = { mintStateEvidenceId: metaEvidenceId };
  }

  return { bundle, evidence: recorder.items, mode, simulated, recorder };
}

function buildSyntheticMintState(
  real: unknown,
  identity: TokenIdentity,
  authority: DemoAuthority,
): unknown {
  const base =
    real && typeof real === "object"
      ? JSON.parse(JSON.stringify(real))
      : fixtureMintState(fixtureFor(identity));
  try {
    const info = base.value.data.parsed.info as Record<string, unknown>;
    info.mintAuthority = authority.present ? authority.address ?? "DemoAuthority111111111111111111111111111111" : null;
    info.freezeAuthority = null;
  } catch {
    return fixtureMintState(fixtureFor(identity), authority.present ? authority.address : null);
  }
  return base;
}

/** Used by the add-token form before any watchlist row exists. */
export async function previewToken(mint: string): Promise<{ name: string; symbol: string; imageUrl: string | null; decimals: number } | null> {
  if (!isValidMint(mint)) return null;
  try {
    const r = await cg.tokenInfo("solana", mint);
    const attrs = (r.value as { data?: { attributes?: Record<string, unknown> } })?.data?.attributes;
    if (!attrs) return null;
    return {
      name: String(attrs.name ?? "Unknown token"),
      symbol: String(attrs.symbol ?? "???"),
      imageUrl: typeof attrs.image_url === "string" ? attrs.image_url : null,
      decimals: Number(attrs.decimals ?? 9),
    };
  } catch {
    return null;
  }
}
