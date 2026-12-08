import type { Policy } from "./policy";
import type { Evidence, FactMap, RuleResult, Severity, Token } from "./types";

export type RuleDefinition = {
  id: string;
  name: string;
  description: string;
  family: "authority" | "liquidity" | "holders" | "price" | "quality" | "source";
  defaultSeverity: Severity;
  stateRule?: boolean;
};

export const RULES: RuleDefinition[] = [
  {
    id: "mint-authority-rotation",
    name: "Mint authority rotation",
    description: "Mint authority reappeared or moved to a different address since the previous snapshot.",
    family: "authority",
    defaultSeverity: "critical",
    stateRule: true,
  },
  {
    id: "authority-source-conflict",
    name: "Authority source conflict",
    description: "CoinGecko and Solana RPC disagree about whether a mint or freeze authority exists.",
    family: "source",
    defaultSeverity: "high",
    stateRule: true,
  },
  {
    id: "freeze-authority",
    name: "Freeze authority present",
    description: "A freeze authority can stop transfers of the token.",
    family: "authority",
    defaultSeverity: "high",
    stateRule: true,
  },
  {
    id: "honeypot",
    name: "Honeypot screen",
    description: "CoinGecko's token screen flags the asset as a honeypot.",
    family: "quality",
    defaultSeverity: "critical",
    stateRule: true,
  },
  {
    id: "liquidity-drain",
    name: "Liquidity drain",
    description: "Reserve liquidity fell sharply relative to the previous stored snapshot.",
    family: "liquidity",
    defaultSeverity: "high",
    stateRule: true,
  },
  {
    id: "holder-spike",
    name: "Holder concentration spike",
    description: "Top-10 ownership jumped by more than the configured number of percentage points.",
    family: "holders",
    defaultSeverity: "high",
    stateRule: true,
  },
  {
    id: "price-crash",
    name: "Price crash",
    description: "Price change over 1h or 24h breached the configured drawdown threshold.",
    family: "price",
    defaultSeverity: "high",
    stateRule: true,
  },
  {
    id: "holder-concentration",
    name: "Holder concentration",
    description: "Top-10 or largest-holder share is above the configured ceiling.",
    family: "holders",
    defaultSeverity: "medium",
    stateRule: true,
  },
  {
    id: "gt-score-low",
    name: "Low GeckoTerminal score",
    description: "CoinGecko's GT score is below the policy floor.",
    family: "quality",
    defaultSeverity: "medium",
    stateRule: true,
  },
  {
    id: "dev-holding",
    name: "Developer holding",
    description: "The recorded developer wallet still controls a large share of supply.",
    family: "holders",
    defaultSeverity: "medium",
    stateRule: true,
  },
  {
    id: "thin-liquidity",
    name: "Thin liquidity",
    description: "Reserve liquidity is below the policy minimum.",
    family: "liquidity",
    defaultSeverity: "medium",
    stateRule: true,
  },
  {
    id: "cex-dex-spread",
    name: "CEX / DEX divergence",
    description: "The CoinGecko simple price diverges from the onchain pool price.",
    family: "price",
    defaultSeverity: "medium",
    stateRule: true,
  },
];

export type RuleInput = {
  token: Token;
  facts: FactMap;
  policy: Policy;
  now?: number;
};

const n = (facts: FactMap, key: string): number | null => {
  const f = facts[key];
  return f && typeof f.value === "number" ? f.value : null;
};
const s = (facts: FactMap, key: string): string | null => {
  const f = facts[key];
  return f && typeof f.value === "string" ? f.value : null;
};
const b = (facts: FactMap, key: string): boolean | null => {
  const f = facts[key];
  return f && typeof f.value === "boolean" ? f.value : null;
};

function factsAndEvidence(facts: FactMap, keys: string[]): { factKeys: string[]; evidenceIds: string[] } {
  const present = keys.filter((k) => facts[k]);
  const ids = [...new Set(present.flatMap((k) => facts[k].evidence))];
  return { factKeys: present, evidenceIds: ids };
}

function result(
  def: RuleDefinition,
  triggered: boolean,
  opts: {
    severity: Severity;
    title: string;
    dedupeKey: string;
    reason: string;
    factKeys?: string[];
    evidenceIds?: string[];
    scoreImpact?: number;
  },
): RuleResult {
  return {
    ruleId: def.id,
    triggered,
    severity: triggered ? opts.severity : "info",
    title: opts.title,
    dedupeKey: opts.dedupeKey,
    reason: opts.reason,
    factKeys: opts.factKeys ?? [],
    evidenceIds: opts.evidenceIds ?? [],
    scoreImpact: opts.scoreImpact ?? 0,
    stateRule: def.stateRule ?? false,
  };
}

/**
 * Pure rule engine. No network, no clock beyond `now`, no LLM. Deterministic
 * inputs produce deterministic incidents, which is what makes the watchdog
 * testable and explainable.
 */
export function evaluateRules(input: RuleInput): RuleResult[] {
  const { token, facts, policy } = input;
  const now = input.now ?? Date.now();
  const day = Math.floor(now / 86_400_000);
  const out: RuleResult[] = [];
  const defs = new Map(RULES.map((r) => [r.id, r]));
  const enabled = (id: string) => policy.rules[id] !== false;

  /* --------------------------- mint authority rotation -------------------------- */
  {
    const def = defs.get("mint-authority-rotation")!;
    const prevState = s(facts, "prev_mint_authority_state");
    const current = s(facts, "mint_authority");
    const currentState = s(facts, "mint_authority_state");
    const prevAddress = s(facts, "prev_mint_authority");
    let triggered = false;
    let title = "Mint authority rotation";
    let reason = "Mint authority is unchanged.";
    if (currentState === "present" && prevState === "absent") {
      triggered = true;
      title = "Mint authority reactivated";
      reason = "The mint authority was absent in the previous snapshot and is present now.";
    } else if (currentState === "present" && prevState === "present" && current && prevAddress && current !== prevAddress) {
      triggered = true;
      title = "Mint authority rotated";
      reason = "The mint authority address changed between snapshots.";
    }
    const gathered = factsAndEvidence(facts, [
      "mint_authority",
      "mint_authority_state",
      "prev_mint_authority",
      "prev_mint_authority_state",
      "cg_mint_authority_state",
      "authority_disagreement",
      "authority_observer",
      "liquidity_usd",
      "pool_count",
      "risk_score",
    ]);
    out.push(
      result(def, triggered && enabled(def.id), {
        severity: "critical",
        title,
        dedupeKey: `mint-authority-rotation:${token.mint}:${current ?? "unknown"}`,
        reason,
        ...gathered,
        scoreImpact: triggered ? 30 : 0,
      }),
    );
  }

  /* ------------------------------ source conflict ----------------------------- */
  {
    const def = defs.get("authority-source-conflict")!;
    const rotation = out.find((r) => r.ruleId === "mint-authority-rotation");
    const triggered = b(facts, "authority_disagreement") === true && !rotation?.triggered;
    const gathered = factsAndEvidence(facts, [
      "authority_disagreement",
      "authority_disagreement_detail",
      "cg_mint_authority_state",
      "cg_mint_authority_value",
      "mint_authority_state",
      "mint_authority",
      "authority_observer",
      "liquidity_usd",
      "risk_score",
    ]);
    out.push(
      result(def, triggered && enabled(def.id), {
        severity: "high",
        title: "CoinGecko and RPC disagree on authority",
        dedupeKey: `authority-source-conflict:${token.mint}:${day}`,
        reason: s(facts, "authority_disagreement_detail") ?? "Sources disagree.",
        ...gathered,
        scoreImpact: triggered ? 14 : 0,
      }),
    );
  }

  /* -------------------------------- freeze authority -------------------------- */
  {
    const def = defs.get("freeze-authority")!;
    const state = s(facts, "freeze_authority_state");
    const prev = s(facts, "prev_freeze_authority_state");
    const address = s(facts, "freeze_authority") ?? "unknown";
    const triggered = state === "present";
    const activated = triggered && prev === "absent";
    const gathered = factsAndEvidence(facts, [
      "freeze_authority_state",
      "freeze_authority",
      "prev_freeze_authority_state",
      "cg_freeze_authority_state",
      "authority_observer",
      "liquidity_usd",
      "risk_score",
    ]);
    out.push(
      result(def, triggered && enabled(def.id), {
        severity: activated ? "critical" : "high",
        title: activated ? "Freeze authority activated" : "Freeze authority present",
        dedupeKey: `freeze-authority:${token.mint}:${address}:${day}`,
        reason: triggered
          ? "A freeze authority can halt transfers, turning a market exit into a queue."
          : "No freeze authority is set.",
        ...gathered,
        scoreImpact: triggered ? 12 : 0,
      }),
    );
  }

  /* ---------------------------------- honeypot -------------------------------- */
  {
    const def = defs.get("honeypot")!;
    const state = (s(facts, "honeypot_state") ?? "unknown").toLowerCase();
    const triggered = state === "true" || state === "yes";
    const gathered = factsAndEvidence(facts, [
      "honeypot_state",
      "top10_pct",
      "liquidity_usd",
      "gt_score",
      "risk_score",
    ]);
    out.push(
      result(def, triggered && enabled(def.id), {
        severity: "critical",
        title: "Honeypot flagged",
        dedupeKey: `honeypot:${token.mint}:${day}`,
        reason: triggered ? "CoinGecko reports the token as a honeypot." : `Honeypot screen: ${state}.`,
        ...gathered,
        scoreImpact: triggered ? 35 : 0,
      }),
    );
  }

  /* -------------------------------- liquidity drain --------------------------- */
  {
    const def = defs.get("liquidity-drain")!;
    const change = n(facts, "liquidity_change_pct");
    const threshold = -Math.abs(policy.thresholds.liquidityDrain24hPct);
    const triggered = change !== null && change <= threshold;
    const severity: Severity = change !== null && change <= -60 ? "critical" : change !== null && change <= -40 ? "high" : "medium";
    const bucket = change === null ? "na" : Math.floor(Math.abs(change) / 10);
    const gathered = factsAndEvidence(facts, [
      "liquidity_change_pct",
      "liquidity_usd",
      "prev_liquidity_usd",
      "top_pool_liquidity_usd",
      "top_pool_name",
      "price_change_1h_pct",
      "risk_score",
    ]);
    out.push(
      result(def, triggered && enabled(def.id), {
        severity,
        title: "Liquidity draining",
        dedupeKey: `liquidity-drain:${token.mint}:${bucket}:${day}`,
        reason:
          change === null
            ? "No comparable previous snapshot."
            : `Liquidity moved ${change.toFixed(2)}% since the previous snapshot.`,
        ...gathered,
        scoreImpact: triggered ? 18 : 0,
      }),
    );
  }

  /* --------------------------------- holder spike ----------------------------- */
  {
    const def = defs.get("holder-spike")!;
    const delta = n(facts, "top10_change_pp");
    const threshold = policy.thresholds.holderSpikePct;
    const triggered = delta !== null && delta >= threshold;
    const gathered = factsAndEvidence(facts, [
      "top10_change_pp",
      "top10_pct",
      "prev_top10_pct",
      "top1_pct",
      "liquidity_usd",
      "risk_score",
    ]);
    out.push(
      result(def, triggered && enabled(def.id), {
        severity: delta !== null && delta >= 15 ? "critical" : "high",
        title: "Top-10 ownership spiking",
        dedupeKey: `holder-spike:${token.mint}:${delta === null ? "na" : Math.floor(delta / 5)}:${day}`,
        reason:
          delta === null
            ? "No comparable previous snapshot."
            : `Top-10 share moved ${delta.toFixed(2)} percentage points.`,
        ...gathered,
        scoreImpact: triggered ? 15 : 0,
      }),
    );
  }

  /* ---------------------------------- price crash ----------------------------- */
  {
    const def = defs.get("price-crash")!;
    const h1 = n(facts, "price_change_1h_pct");
    const h24 = n(facts, "price_change_24h_pct");
    const t1 = policy.thresholds.priceCrash1hPct;
    const t24 = policy.thresholds.priceCrash24hPct;
    const triggered = (h1 !== null && h1 <= t1) || (h24 !== null && h24 <= t24);
    const severity: Severity = h1 !== null && h1 <= -35 ? "critical" : "high";
    const gathered = factsAndEvidence(facts, [
      "price_change_1h_pct",
      "price_change_24h_pct",
      "price_usd",
      "liquidity_usd",
      "top10_pct",
      "risk_score",
    ]);
    out.push(
      result(def, triggered && enabled(def.id), {
        severity,
        title: "Price crash",
        dedupeKey: `price-crash:${token.mint}:${h1 === null ? "na" : Math.floor(h1 / 10)}:${day}`,
        reason: triggered
          ? `1h change ${h1?.toFixed(2) ?? "—"}%, 24h change ${h24?.toFixed(2) ?? "—"}%.`
          : `1h change ${h1?.toFixed(2) ?? "—"}%, 24h change ${h24?.toFixed(2) ?? "—"}%.`,
        ...gathered,
        scoreImpact: triggered ? 14 : 0,
      }),
    );
  }

  /* ------------------------------- holder concentration ----------------------- */
  {
    const def = defs.get("holder-concentration")!;
    const top10 = n(facts, "top10_pct");
    const top1 = n(facts, "top1_pct") ?? n(facts, "rpc_top1_pct");
    const triggered =
      (top10 !== null && top10 >= policy.thresholds.top10Pct) ||
      (top1 !== null && top1 >= policy.thresholds.top1Pct);
    const severity: Severity = top10 !== null && top10 >= 65 ? "high" : top1 !== null && top1 >= 30 ? "high" : "medium";
    const gathered = factsAndEvidence(facts, ["top10_pct", "top1_pct", "rpc_top1_pct", "holder_count", "gt_score", "risk_score"]);
    out.push(
      result(def, triggered && enabled(def.id), {
        severity,
        title: "Holder concentration above policy",
        dedupeKey: `holder-concentration:${token.mint}:${top10 === null ? "na" : Math.floor(top10 / 10)}:${day}`,
        reason: `Top-10 share ${top10?.toFixed(2) ?? "—"}%, largest holder ${top1?.toFixed(2) ?? "—"}%.`,
        ...gathered,
        scoreImpact: triggered ? 9 : 0,
      }),
    );
  }

  /* --------------------------------- GT score low ----------------------------- */
  {
    const def = defs.get("gt-score-low")!;
    const gt = n(facts, "gt_score");
    const triggered = gt !== null && gt < policy.thresholds.minGtScore;
    const gathered = factsAndEvidence(facts, ["gt_score", "top10_pct", "liquidity_usd", "risk_score"]);
    out.push(
      result(def, triggered && enabled(def.id), {
        severity: gt !== null && gt < 25 ? "high" : "medium",
        title: "Low GeckoTerminal score",
        dedupeKey: `gt-score-low:${token.mint}:${gt === null ? "na" : Math.floor(gt / 10)}:${day}`,
        reason: `GT score ${gt?.toFixed(1) ?? "—"} against a floor of ${policy.thresholds.minGtScore}.`,
        ...gathered,
        scoreImpact: triggered ? 7 : 0,
      }),
    );
  }

  /* -------------------------------- dev holding ------------------------------- */
  {
    const def = defs.get("dev-holding")!;
    const dev = n(facts, "dev_holding_pct");
    const triggered = dev !== null && dev >= policy.thresholds.devHoldingPct;
    const gathered = factsAndEvidence(facts, ["dev_holding_pct", "top10_pct", "liquidity_usd", "risk_score"]);
    out.push(
      result(def, triggered && enabled(def.id), {
        severity: dev !== null && dev >= 30 ? "high" : "medium",
        title: "Developer holds material supply",
        dedupeKey: `dev-holding:${token.mint}:${dev === null ? "na" : Math.floor(dev / 5)}:${day}`,
        reason: `Developer holding ${dev?.toFixed(2) ?? "—"}%.`,
        ...gathered,
        scoreImpact: triggered ? 6 : 0,
      }),
    );
  }

  /* ------------------------------- thin liquidity ----------------------------- */
  {
    const def = defs.get("thin-liquidity")!;
    const liq = n(facts, "liquidity_usd");
    const min = policy.thresholds.minLiquidityUsd;
    const triggered = liq !== null && liq < min;
    const gathered = factsAndEvidence(facts, ["liquidity_usd", "volume_24h_usd", "top10_pct", "risk_score"]);
    out.push(
      result(def, triggered && enabled(def.id), {
        severity: liq !== null && liq < min / 5 ? "high" : "medium",
        title: "Liquidity below policy floor",
        dedupeKey: `thin-liquidity:${token.mint}:${liq === null ? "na" : Math.floor(liq / min)}:${day}`,
        reason: `Liquidity ${liq ?? "—"} against a floor of ${min}.`,
        ...gathered,
        scoreImpact: triggered ? 5 : 0,
      }),
    );
  }

  /* --------------------------------- CEX spread ------------------------------- */
  {
    const def = defs.get("cex-dex-spread")!;
    const spread = n(facts, "cex_dex_spread_pct");
    const threshold = policy.thresholds.cexDexSpreadPct;
    const triggered = spread !== null && Math.abs(spread) > threshold;
    const gathered = factsAndEvidence(facts, ["cex_price_usd", "price_usd", "cex_dex_spread_pct", "liquidity_usd", "risk_score"]);
    out.push(
      result(def, triggered && enabled(def.id), {
        severity: spread !== null && Math.abs(spread) > threshold * 2 ? "high" : "medium",
        title: "CEX and DEX prices diverging",
        dedupeKey: `cex-dex-spread:${token.mint}:${spread === null ? "na" : Math.floor(Math.abs(spread) / 5)}:${day}`,
        reason: `CEX/DEX spread ${spread?.toFixed(2) ?? "—"}% against a ${threshold}% threshold.`,
        ...gathered,
        scoreImpact: triggered ? 4 : 0,
      }),
    );
  }

  return out;
}

export function triggeredRules(results: RuleResult[]): RuleResult[] {
  return results.filter((r) => r.triggered);
}

export function evidenceSources(evidence: Evidence[], ids: string[]): string[] {
  const set = new Set<string>();
  for (const id of ids) {
    const e = evidence.find((x) => x.id === id);
    if (e) set.add(e.source);
  }
  return [...set];
}
