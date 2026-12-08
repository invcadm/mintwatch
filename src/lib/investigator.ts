import * as cg from "./coingecko";
import { formatFactValue } from "./format";
import type { EvidenceRecorder } from "./evidence";
import type { FactMap, RuleResult, Token } from "./types";
import type { Fact } from "./types";
import { fetchMintState } from "./solana";

type TradeRaw = { data?: Array<{ attributes?: { kind?: string; block_timestamp?: string; volume_in_usd?: string } }> };

/**
 * Bounded investigator. It is a whitelist of follow-up reads, not an open
 * browser: authority incidents re-read chain state, market incidents pull the
 * pool, candles and recent trades. Every call goes through the same evidence
 * recorder, so investigation is auditable too.
 */
export async function investigate(
  rule: RuleResult,
  token: Token,
  recorder: EvidenceRecorder,
  facts: FactMap,
): Promise<FactMap> {
  const added: FactMap = {};
  const now = Date.now();

  const add = (
    key: string,
    label: string,
    value: number | string,
    unit: Fact["unit"],
    evidenceId: string | null,
    method: string,
    window?: Fact["window"],
  ) => {
    if (!evidenceId) return;
    added[key] = {
      key,
      label,
      value,
      unit,
      display: formatFactValue(unit, value),
      evidence: [evidenceId],
      method,
      derived: true,
      capturedAt: now,
      window,
    };
  };

  const captureTrades = async () => {
    const raw = await recorder.capture<unknown>(
      {
        source: "coingecko",
        endpoint: "GET /onchain/networks/solana/tokens/{address}/trades",
        tool: "cg.tokenTrades",
        params: { address: token.mint, minUsd: 0, window: "1h" },
        maxAgeMs: 300_000,
      },
      async () => {
        const r = await cg.tokenTrades("solana", token.mint, 0);
        return { data: r.value, ageMs: r.ageMs, stale: r.stale };
      },
    );
    const evidenceId = recorder.items.at(-1)?.id ?? null;
    if (!raw) return;
    const trades = (raw as TradeRaw).data ?? [];
    const cutoff = now - 3_600_000;
    let buys = 0;
    let sells = 0;
    for (const trade of trades) {
      const a = trade.attributes;
      if (!a) continue;
      const t = a.block_timestamp ? Date.parse(a.block_timestamp) : NaN;
      if (Number.isFinite(t) && t < cutoff) continue;
      if (a.kind === "buy") buys += 1;
      if (a.kind === "sell") sells += 1;
    }
    if (buys + sells > 0) {
      add("recent_buy_trades", "Buy trades (recent sample)", buys, "count", evidenceId, "CoinGecko trades");
      add("recent_sell_trades", "Sell trades (recent sample)", sells, "count", evidenceId, "CoinGecko trades");
      add("sell_trade_share_pct", "Sell share of recent trades", (sells / (buys + sells)) * 100, "pct", evidenceId, "CoinGecko trades", "1h");
    }
  };

  switch (rule.ruleId) {
    case "mint-authority-rotation":
    case "authority-source-conflict":
    case "freeze-authority": {
      if (!facts.mint_authority_present || !recorder.items.some((e) => e.source === "demo")) {
        const raw = await recorder.capture<unknown>(
          {
            source: "solana",
            endpoint: "solana-rpc:getAccountInfo:recheck",
            tool: "sol.recheckMint",
            params: { mint: token.mint, purpose: "authority recheck" },
          },
          async () => ({ data: (await fetchMintState(token.mint)).raw }),
        );
        const evidenceId = recorder.items.at(-1)?.id ?? null;
        const info = (raw as { value?: { data?: { parsed?: { info?: Record<string, unknown> } } } } | null)?.value?.data?.parsed?.info;
        if (info) {
          const authority = typeof info.mintAuthority === "string" ? info.mintAuthority : null;
          add("authority_recheck_state", "Authority recheck", authority ? "present" : "absent", "text", evidenceId, "Solana RPC recheck");
          add("authority_recheck_authority", "Authority recheck address", authority ?? "none", "text", evidenceId, "Solana RPC recheck");
        }
      }
      await recorder.capture(
        {
          source: "coingecko",
          endpoint: "GET /onchain/networks/solana/tokens/{address}/info",
          tool: "cg.tokenInfo",
          params: { address: token.mint, purpose: "authority cross-check" },
          maxAgeMs: 300_000,
        },
        async () => {
          const r = await cg.tokenInfo("solana", token.mint);
          return { data: r.value, ageMs: r.ageMs, stale: r.stale };
        },
      );
      break;
    }
    case "liquidity-drain": {
      const raw = await recorder.capture<unknown>(
        {
          source: "coingecko",
          endpoint: "GET /onchain/networks/solana/tokens/{address}/pools",
          tool: "cg.tokenPools",
          params: { address: token.mint, purpose: "liquidity confirmation" },
          maxAgeMs: 300_000,
        },
        async () => {
          const r = await cg.tokenPools("solana", token.mint);
          return { data: r.value, ageMs: r.ageMs, stale: r.stale };
        },
      );
      const pool = (raw as { data?: Array<{ attributes?: { address?: string; reserve_in_usd?: string } }> } | null)?.data?.[0]?.attributes;
      if (pool?.address) {
        const poolAddress = pool.address;
        const ohlcv = await recorder.capture<unknown>(
          {
            source: "coingecko",
            endpoint: "GET /onchain/networks/solana/pools/{pool}/ohlcv/hour",
            tool: "cg.poolOhlcv",
            params: { pool: poolAddress, purpose: "liquidity window" },
            maxAgeMs: 300_000,
          },
          async () => {
            const r = await cg.poolOhlcv("solana", poolAddress, "hour", 1, 24);
            return { data: r.value, ageMs: r.ageMs, stale: r.stale };
          },
        );
        const evidenceId = recorder.items.at(-1)?.id ?? null;
        const list = (ohlcv as { data?: { attributes?: { ohlcv_list?: unknown[] } } } | null)?.data?.attributes?.ohlcv_list;
        if (Array.isArray(list) && list.length) {
          const volume = list.reduce<number>((sum, row) => sum + (Array.isArray(row) ? Number(row[5] ?? 0) : 0), 0);
          if (Number.isFinite(volume) && volume > 0) add("ohlcv_volume_24h_usd", "24h pool volume (candles)", volume, "usd", evidenceId, "CoinGecko OHLCV", "24h");
        }
      }
      await captureTrades();
      break;
    }
    case "holder-spike":
    case "holder-concentration": {
      await recorder.capture(
        {
          source: "coingecko",
          endpoint: "GET /onchain/networks/solana/tokens/{address}/top_holders",
          tool: "cg.topHolders",
          params: { address: token.mint, purpose: "holder confirmation" },
          maxAgeMs: 300_000,
        },
        async () => {
          const r = await cg.topHolders("solana", token.mint);
          return { data: r.value, ageMs: r.ageMs, stale: r.stale };
        },
      );
      await captureTrades();
      break;
    }
    case "price-crash":
    case "cex-dex-spread": {
      await captureTrades();
      break;
    }
    default: {
      await recorder.capture(
        {
          source: "coingecko",
          endpoint: "GET /onchain/networks/solana/tokens/{address}/info",
          tool: "cg.tokenInfo",
          params: { address: token.mint, purpose: "rule confirmation" },
          maxAgeMs: 300_000,
        },
        async () => {
          const r = await cg.tokenInfo("solana", token.mint);
          return { data: r.value, ageMs: r.ageMs, stale: r.stale };
        },
      );
      break;
    }
  }

  return added;
}
