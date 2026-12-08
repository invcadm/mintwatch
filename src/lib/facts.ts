import { clamp, formatFactValue, money } from "./format";
import type { Policy } from "./policy";
import type { Evidence, Fact, FactMap, SnapshotSummary, Token } from "./types";

export type RawBundle = {
  info: unknown | null;
  data: unknown | null;
  holders: unknown | null;
  pools: unknown | null;
  chart: unknown | null;
  ohlcv: unknown | null;
  simple: unknown | null;
  mintState: unknown | null;
  largest: unknown | null;
  /** Provenance override when the mint state was simulated. */
  meta?: { mintStateEvidenceId?: string };
};

type Rec = Record<string, unknown>;

function rec(value: unknown): Rec | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Rec) : null;
}

function attrs(value: unknown): Rec | null {
  return rec(rec(value)?.data)?.attributes as Rec | null;
}

function nums(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function evidenceId(evidence: Evidence[], source: Evidence["source"], contains: string): string | null {
  return evidence.find((e) => e.source === source && e.endpoint.includes(contains))?.id ?? null;
}

function pickEvidence(ids: (string | null)[]): string[] {
  return [...new Set(ids.filter((x): x is string => Boolean(x)))];
}

export type FactInput = {
  token: Token;
  bundle: RawBundle;
  evidence: Evidence[];
  policy: Policy;
  prev?: { facts: FactMap; fetchedAt: number; evidenceId: string | null };
};

export function extractFacts(input: FactInput): { facts: FactMap; summary: SnapshotSummary } {
  const { token, bundle, evidence, prev } = input;
  const facts: FactMap = {};
  const now = Date.now();

  const info = attrs(bundle.info);
  const data = attrs(bundle.data);
  const holders = attrs(bundle.holders);
  const poolsData = Array.isArray(rec(bundle.pools)?.data) ? (rec(bundle.pools)?.data as unknown[]) : [];
  const chart = attrs(bundle.chart);
  const simpleRoot = rec(bundle.simple);
  const simple = simpleRoot ? (rec(simpleRoot[token.mint]) as Rec | null) : null;
  const mintRaw = rec(bundle.mintState);
  const mintInfo = rec(rec(rec(mintRaw?.value)?.data)?.parsed)?.info as Rec | undefined;

  const infoEv = evidenceId(evidence, "coingecko", "/info");
  const dataEv = evidenceId(evidence, "coingecko", `/tokens/${token.mint}`) ??
    evidence.find((e) => e.source === "coingecko" && e.endpoint.includes("/tokens/") && !e.endpoint.includes("/info") && !e.endpoint.includes("/top_holders") && !e.endpoint.includes("/pools") && !e.endpoint.includes("/holders_chart"))?.id ??
    null;
  const holdersEv = evidenceId(evidence, "coingecko", "/top_holders") ?? evidenceId(evidence, "coingecko", "/holders_chart");
  const poolsEv = evidenceId(evidence, "coingecko", "/pools");
  const simpleEv = evidenceId(evidence, "coingecko", "/simple/token_price");
  const rpcEv = bundle.meta?.mintStateEvidenceId ?? evidenceId(evidence, "solana", "solana-rpc");
  const largestEv = evidenceId(evidence, "solana", "getTokenLargestAccounts");

  const add = (
    key: string,
    label: string,
    value: number | string | boolean,
    unit: Fact["unit"],
    ids: (string | null)[],
    method: string,
    opts: { derived?: boolean; window?: Fact["window"] } = {},
  ) => {
    const ev = pickEvidence(ids);
    if (!ev.length) return;
    const fact: Fact = {
      key,
      label,
      value,
      unit,
      display: formatFactValue(unit, value),
      evidence: ev,
      method,
      derived: opts.derived,
      capturedAt: now,
      window: opts.window,
    };
    facts[key] = fact;
  };

  /* -------------------------------- identity -------------------------------- */
  if (info) {
    add("token_name", "Token name", String(info.name ?? token.name), "text", [infoEv], "CoinGecko token info");
    add("token_symbol", "Token symbol", String(info.symbol ?? token.symbol), "text", [infoEv], "CoinGecko token info");
  }

  /* --------------------------------- price ---------------------------------- */
  const price = nums(data?.price_usd) ?? (poolsData[0] ? nums(attrs(poolsData[0])?.base_token_price_usd) : null);
  const priceEv = nums(data?.price_usd) !== null ? dataEv : poolsEv;
  if (price !== null) add("price_usd", "Price", price, "usd", [priceEv], "CoinGecko token data");

  const fdv = nums(data?.fdv_usd);
  if (fdv !== null) add("fdv_usd", "Fully diluted valuation", fdv, "usd", [dataEv], "CoinGecko token data");
  const mcap = nums(data?.market_cap_usd);
  if (mcap !== null) add("market_cap_usd", "Market cap", mcap, "usd", [dataEv], "CoinGecko token data");
  const volume = nums(rec(data?.volume_usd)?.h24);
  if (volume !== null) add("volume_24h_usd", "24h volume", volume, "usd", [dataEv], "CoinGecko token data", { window: "24h" });

  /* -------------------------------- liquidity -------------------------------- */
  const poolAttrs = poolsData
    .map((p) => rec(rec(p)?.attributes))
    .filter((a): a is Rec => Boolean(a));
  let topPoolAddress: string | null = null;
  const poolsLiquidity = poolAttrs.reduce((sum, p) => sum + (nums(p.reserve_in_usd) ?? 0), 0);
  let liquidity = nums(data?.total_reserve_in_usd);
  let liquidityEv: (string | null)[] = [dataEv];
  if ((liquidity === null || liquidity === 0) && poolsLiquidity > 0) {
    liquidity = poolsLiquidity;
    liquidityEv = [poolsEv];
  }
  if (liquidity !== null && liquidity > 0) {
    add("liquidity_usd", "Liquidity", liquidity, "usd", liquidityEv, "CoinGecko reserve / pool reserves");
  }
  if (poolAttrs.length) {
    const sorted = [...poolAttrs].sort((a, b) => (nums(b.reserve_in_usd) ?? 0) - (nums(a.reserve_in_usd) ?? 0));
    const top = sorted[0];
    topPoolAddress = String(top.address ?? "");
    add("pool_count", "Pools", poolAttrs.length, "count", [poolsEv], "CoinGecko token pools");
    add("top_pool_name", "Largest pool", String(top.name ?? "unknown"), "text", [poolsEv], "CoinGecko token pools");
    const topLiq = nums(top.reserve_in_usd);
    if (topLiq !== null) add("top_pool_liquidity_usd", "Largest pool liquidity", topLiq, "usd", [poolsEv], "CoinGecko pool reserves");
    const h1 = nums(rec(top.price_change_percentage)?.h1);
    if (h1 !== null) add("price_change_1h_pct", "1h price change", h1, "pct", [poolsEv], "CoinGecko pool price change", { window: "1h" });
    const h24 = nums(rec(top.price_change_percentage)?.h24);
    if (h24 !== null) add("price_change_24h_pct", "24h price change", h24, "pct", [poolsEv], "CoinGecko pool price change", { window: "24h" });
  }

  /* --------------------------------- holders --------------------------------- */
  const distribution = rec(rec(info?.holders)?.distribution_percentage);
  const top10Info = nums(distribution?.top_10);
  const holderList = Array.isArray(holders?.holders) ? (holders?.holders as unknown[]) : [];
  const top10List = holderList
    .slice(0, 10)
    .reduce<number>((sum, h) => sum + (nums(rec(h)?.percentage) ?? 0), 0);
  const top10: number | null = top10Info ?? (top10List > 0 ? top10List : null);
  if (top10 !== null) add("top10_pct", "Top-10 holder share", top10, "pct", [infoEv ?? holdersEv], "CoinGecko holder distribution");
  const top1: number | null = holderList.length ? nums(rec(holderList[0])?.percentage) : null;
  if (top1 !== null) add("top1_pct", "Largest holder share", top1, "pct", [holdersEv], "CoinGecko top holders");
  for (const [key, label] of [
    ["11_20", "Holders 11–20"],
    ["21_40", "Holders 21–40"],
    ["rest", "Remaining holders"],
  ] as const) {
    const v = nums(distribution?.[key]);
    if (v !== null) add(`holders_${key}_pct`, label, v, "pct", [infoEv], "CoinGecko holder distribution");
  }
  const holderCount = nums(rec(info?.holders)?.count);
  if (holderCount !== null) add("holder_count", "Holders", holderCount, "count", [infoEv], "CoinGecko token info");

  const chartList = Array.isArray(chart?.token_holders_list) ? (chart?.token_holders_list as unknown[]) : [];
  let holdersSeries: { t: number; v: number }[] = [];
  if (chartList.length) {
    holdersSeries = chartList
      .map((p) => {
        if (!Array.isArray(p)) return null;
        const t = Date.parse(String(p[0]));
        const n = nums(p[1]);
        return Number.isFinite(t) && n !== null ? { t, v: n } : null;
      })
      .filter((x): x is { t: number; v: number } => Boolean(x));
    const last = holdersSeries.at(-1);
    if (last) add("holder_count", "Holders", last.v, "count", [evidenceId(evidence, "coingecko", "/holders_chart")], "CoinGecko holders chart");
    const cutoff = now - 24 * 3_600_000;
    const prior = [...holdersSeries].reverse().find((p) => p.t <= cutoff);
    if (last && prior) add("holder_count_change_24h", "Holder change (24h)", last.v - prior.v, "count", [evidenceId(evidence, "coingecko", "/holders_chart")], "CoinGecko holders chart", { derived: true, window: "24h" });
  }

  /* ---------------------------------- safety --------------------------------- */
  const gtScore = nums(info?.gt_score);
  if (gtScore !== null) add("gt_score", "GeckoTerminal score", gtScore, "score", [infoEv], "CoinGecko token info");
  const honeypotRaw = info?.is_honeypot;
  const honeypotState = typeof honeypotRaw === "boolean" ? String(honeypotRaw) : str(honeypotRaw) ?? "unknown";
  if (info) add("honeypot_state", "Honeypot screen", honeypotState, "text", [infoEv], "CoinGecko token info");
  const devHolding = nums(info?.developer_holding_percentage);
  if (devHolding !== null) add("dev_holding_pct", "Developer holding", devHolding, "pct", [infoEv], "CoinGecko token info");

  /* --------------------------------- authority -------------------------------- */
  const cgAuthorityRaw = info?.mint_authority;
  const cgAuthorityState = authorityState(cgAuthorityRaw);
  if (cgAuthorityState !== "unknown") {
    add("cg_mint_authority_state", "CoinGecko mint authority", cgAuthorityState, "text", [infoEv], "CoinGecko token info");
    add("cg_mint_authority_value", "CoinGecko mint authority value", String(cgAuthorityRaw ?? "unknown"), "text", [infoEv], "CoinGecko token info");
  }
  const cgFreezeRaw = info?.freeze_authority;
  const cgFreezeState = authorityState(cgFreezeRaw);
  if (cgFreezeState !== "unknown") {
    add("cg_freeze_authority_state", "CoinGecko freeze authority", cgFreezeState, "text", [infoEv], "CoinGecko token info");
  }

  const rpcMintAuthority = mintInfo ? (str(mintInfo.mintAuthority) ?? null) : null;
  const rpcFreezeAuthority = mintInfo ? (str(mintInfo.freezeAuthority) ?? null) : null;
  const rpcEvidence = evidence.find((e) => e.id === rpcEv);
  const observer = rpcEvidence?.source === "demo" ? "simulated demo override" : rpcEvidence?.simulated ? "fixture replay" : "Solana RPC";
  if (mintInfo) {
    add("authority_observer", "Authority observer", observer, "text", [rpcEv], "Evidence provenance");
    const mintPresent = Boolean(rpcMintAuthority);
    add("mint_authority_present", "Mint authority", mintPresent, "bool", [rpcEv], "Solana RPC getAccountInfo");
    add("mint_authority_state", "Mint authority state", mintPresent ? "present" : "absent", "text", [rpcEv], "Solana RPC getAccountInfo");
    add("mint_authority", "Mint authority address", rpcMintAuthority ?? "none", "text", [rpcEv], "Solana RPC getAccountInfo");
    const freezePresent = Boolean(rpcFreezeAuthority);
    add("freeze_authority_present", "Freeze authority", freezePresent, "bool", [rpcEv], "Solana RPC getAccountInfo");
    add("freeze_authority_state", "Freeze authority state", freezePresent ? "present" : "absent", "text", [rpcEv], "Solana RPC getAccountInfo");
    add("freeze_authority", "Freeze authority address", rpcFreezeAuthority ?? "none", "text", [rpcEv], "Solana RPC getAccountInfo");
    const supply = nums(mintInfo.supply);
    const decimals = nums(mintInfo.decimals) ?? token.decimals;
    if (supply !== null && supply > 0) add("token_supply", "Token supply", supply / 10 ** decimals, "token", [rpcEv], "Solana RPC getAccountInfo");
  }

  if (cgAuthorityState !== "unknown" && mintInfo) {
    const cgPresent = cgAuthorityState === "present";
    const rpcPresent = Boolean(rpcMintAuthority);
    const disagree = cgPresent !== rpcPresent;
    add(
      "authority_disagreement",
      "Authority source disagreement",
      disagree,
      "bool",
      [infoEv, rpcEv],
      "CoinGecko vs Solana RPC",
      { derived: true },
    );
    if (disagree) {
      add(
        "authority_disagreement_detail",
        "Disagreement detail",
        `CoinGecko reports ${cgAuthorityState}; the ${observer} reports ${rpcPresent ? "present" : "absent"}`,
        "text",
        [infoEv, rpcEv],
        "CoinGecko vs Solana RPC",
        { derived: true },
      );
    }
  }

  if (mintInfo) {
    const largestValue = rec(bundle.largest)?.value;
    const largestList = Array.isArray(largestValue) ? (largestValue as unknown[]) : [];
    const supplyUi = nums(mintInfo.supply) !== null ? (nums(mintInfo.supply) as number) / 10 ** (nums(mintInfo.decimals) ?? token.decimals) : null;
    const top = nums(rec(largestList[0])?.uiAmount);
    if (supplyUi && top !== null) {
      const p = (top / supplyUi) * 100;
      add("rpc_top1_pct", "Largest account share (RPC)", p, "pct", [largestEv], "Solana RPC getTokenLargestAccounts");
    }
  }

  /* ---------------------------------- CEX ----------------------------------- */
  const cex = nums(simple?.usd);
  if (cex !== null) {
    add("cex_price_usd", "CoinGecko simple price", cex, "usd", [simpleEv], "CoinGecko simple token price");
    if (price !== null && price > 0) {
      const spread = ((cex - price) / price) * 100;
      add("cex_dex_spread_pct", "CEX vs DEX spread", spread, "pct", [simpleEv, priceEv], "Derived from two CoinGecko prices", { derived: true });
    }
  }

  /* --------------------------------- previous -------------------------------- */
  if (prev) {
    const h = prev.evidenceId;
    const prevFact = (key: string, unit: Fact["unit"], label: string) => {
      const source = prev.facts[key];
      if (!source) return;
      add(`prev_${key}`, label, source.value, unit, [h], "Previous stored snapshot", { derived: true });
    };
    prevFact("mint_authority", "text", "Previous mint authority");
    prevFact("mint_authority_state", "text", "Previous mint authority state");
    prevFact("liquidity_usd", "usd", "Previous liquidity");
    prevFact("top10_pct", "pct", "Previous top-10 share");
    prevFact("price_usd", "usd", "Previous price");
    prevFact("freeze_authority_state", "text", "Previous freeze authority state");

    const elapsedH = (now - prev.fetchedAt) / 3_600_000;
    if (elapsedH <= 24.5) {
      const prevLiquidity = nums(prev.facts.liquidity_usd?.value);
      if (prevLiquidity && liquidity !== null && prevLiquidity > 0) {
        const change = ((liquidity - prevLiquidity) / prevLiquidity) * 100;
        add("liquidity_change_pct", "Liquidity change since previous scan", change, "pct", [liquidityEv[0] ?? null, h], "Derived from current and previous snapshots", { derived: true, window: "24h" });
      }
      const prevTop10 = nums(prev.facts.top10_pct?.value);
      if (prevTop10 !== null && top10 !== null) {
        add("top10_change_pp", "Top-10 share change since previous scan", top10 - prevTop10, "pct", [infoEv ?? holdersEv, h], "Derived from current and previous snapshots", { derived: true, window: "24h" });
      }
      const prevPrice = nums(prev.facts.price_usd?.value);
      if (prevPrice && price !== null) {
        add("price_change_since_prev_pct", "Price change since previous scan", ((price - prevPrice) / prevPrice) * 100, "pct", [priceEv, h], "Derived from current and previous snapshots", { derived: true, window: "24h" });
      }
    }
  }

  /* --------------------------------- summary -------------------------------- */
  const ohlcvAttrs = attrs(bundle.ohlcv);
  const ohlcvList = Array.isArray(ohlcvAttrs?.ohlcv_list) ? (ohlcvAttrs.ohlcv_list as unknown[]) : [];
  const priceSeries = ohlcvList
    .map((p) => (Array.isArray(p) ? { t: Number(p[0]) * 1000, c: Number(p[4]) } : null))
    .filter((x): x is { t: number; c: number } => Boolean(x) && Number.isFinite(x!.c))
    .sort((a, b) => a.t - b.t);

  const topHolders = holderList.slice(0, 10).map((h, i) => {
    const r = rec(h) ?? {};
    return {
      rank: nums(r.rank) ?? i + 1,
      address: String(r.address ?? ""),
      percentage: nums(r.percentage) ?? 0,
      valueUsd: nums(r.value),
    };
  });

  const riskScore = computeRiskScore(facts);
  add("risk_score", "Risk score", riskScore, "score", [rpcEv ?? infoEv ?? dataEv], "MintWatch rule engine", { derived: true });

  const summary: SnapshotSummary = {
    priceUsd: price,
    liquidityUsd: liquidity,
    top10Pct: top10,
    riskScore,
    change1hPct: facts.price_change_1h_pct ? Number(facts.price_change_1h_pct.value) : null,
    change24hPct: facts.price_change_24h_pct ? Number(facts.price_change_24h_pct.value) : null,
    poolName: facts.top_pool_name ? String(facts.top_pool_name.value) : null,
    poolAddress: topPoolAddress,
    priceSeries,
    holdersSeries: holdersSeries.slice(-96),
    holdersDistribution: {
      top10: top10 ?? 0,
      "11-20": nums(distribution?.["11_20"]) ?? 0,
      "21-40": nums(distribution?.["21_40"]) ?? 0,
      rest: nums(distribution?.rest) ?? 0,
    },
    topHolders,
    gtScore,
    gtVerified: Boolean(info?.gt_verified),
    cexPriceUsd: cex,
    holderCount: facts.holder_count ? Number(facts.holder_count.value) : null,
    volume24hUsd: volume,
    fdvUsd: fdv,
    marketCapUsd: mcap,
  };

  return { facts, summary };
}

function authorityState(value: unknown): "present" | "absent" | "unknown" {
  if (value === true) return "present";
  if (value === false) return "absent";
  if (typeof value !== "string") return "unknown";
  const v = value.trim().toLowerCase();
  if (["no", "false", "none", "revoked", "renounced", "null"].includes(v)) return "absent";
  if (["yes", "true", "present", "active"].includes(v)) return "present";
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) return "present";
  return "unknown";
}

export function computeRiskScore(facts: FactMap): number {
  let score = 6;
  const has = (k: string) => Boolean(facts[k]);
  const n = (k: string) => (facts[k] ? Number(facts[k].value) : null);
  const b = (k: string) => (facts[k] ? Boolean(facts[k].value) : null);

  if (b("mint_authority_present")) score += 26;
  if (b("freeze_authority_present")) score += 10;
  if (b("authority_disagreement")) score += 12;
  if (facts.honeypot_state && ["true", "yes"].includes(String(facts.honeypot_state.value).toLowerCase())) score += 32;

  const top10 = n("top10_pct");
  if (top10 !== null) {
    if (top10 > 70) score += 24;
    else if (top10 > 55) score += 18;
    else if (top10 > 40) score += 10;
    else if (top10 > 30) score += 4;
  }
  const top1 = n("top1_pct") ?? n("rpc_top1_pct");
  if (top1 !== null) {
    if (top1 > 30) score += 12;
    else if (top1 > 20) score += 7;
    else if (top1 > 10) score += 3;
  }
  const liq = n("liquidity_usd");
  if (liq !== null) {
    if (liq < 20_000) score += 18;
    else if (liq < 100_000) score += 11;
    else if (liq < 500_000) score += 5;
  }
  const gt = n("gt_score");
  if (gt !== null) {
    if (gt < 25) score += 15;
    else if (gt < 40) score += 9;
    else if (gt < 55) score += 3;
  }
  const h1 = n("price_change_1h_pct");
  if (h1 !== null && h1 <= -20) score += 12;
  else if (h1 !== null && h1 <= -10) score += 5;
  const h24 = n("price_change_24h_pct");
  if (h24 !== null && h24 <= -40) score += 12;
  else if (h24 !== null && h24 <= -25) score += 6;
  const dev = n("dev_holding_pct");
  if (dev !== null && dev > 15) score += 8;
  const spread = n("cex_dex_spread_pct");
  if (spread !== null && Math.abs(spread) > 5) score += 4;
  const drain = n("liquidity_change_pct");
  if (drain !== null && drain <= -30) score += 14;
  else if (drain !== null && drain <= -15) score += 7;
  const top10Delta = n("top10_change_pp");
  if (top10Delta !== null && top10Delta >= 8) score += 9;
  if (has("prev_mint_authority")) {
    const prev = String(facts.prev_mint_authority.value);
    const cur = facts.mint_authority ? String(facts.mint_authority.value) : "";
    const present = b("mint_authority_present");
    if (present === true && prev !== cur) score += 20;
  }
  return Math.round(clamp(score, 0, 100));
}

export function moneyFact(facts: FactMap, key: string): string {
  const fact = facts[key];
  if (!fact || typeof fact.value !== "number") return "—";
  return money(fact.value);
}
