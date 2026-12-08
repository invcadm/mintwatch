import { z } from "zod";
import { cache, type CacheResult } from "./cache";
const BASE = (process.env.COINGECKO_API_BASE ?? "https://pro-api.coingecko.com/api/v3").replace(/\/+$/, "");
const KEY = process.env.COINGECKO_API_KEY?.trim();
const PRO = BASE.includes("pro-api.coingecko.com");

export class CgError extends Error {
  constructor(
    readonly status: number,
    body: string,
  ) {
    super(`CoinGecko ${status || "network"}${body ? `: ${body.slice(0, 240)}` : ""}`);
    this.name = "CgError";
  }
  get retryable(): boolean {
    return this.status === 429 || this.status >= 500 || this.status === 0;
  }
}

export function hasApiKey(): boolean {
  return Boolean(KEY);
}

export function isFixtureMode(): boolean {
  return process.env.USE_FIXTURES === "1" || !KEY;
}

const limiter = new (class {
  private tokens = 5;
  private last = Date.now();
  async acquire() {
    for (;;) {
      const now = Date.now();
      this.tokens = Math.min(5, this.tokens + ((now - this.last) / 1000) * 5);
      this.last = now;
      if (this.tokens >= 1) {
        this.tokens -= 1;
        return;
      }
      await new Promise((r) => setTimeout(r, Math.max(25, Math.ceil(((1 - this.tokens) / 5) * 1000))));
    }
  }
})();

const breaker = { failures: 0, openUntil: 0 };

async function rawRequest<T>(
  path: string,
  params: Record<string, string | number | boolean | undefined>,
  ttlMs: number,
): Promise<CacheResult<T>> {
  const entries = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== "")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const qs = new URLSearchParams(entries.map(([k, v]) => [k, String(v)]));
  const query = qs.toString();
  const url = `${BASE}${path}${query ? `?${query}` : ""}`;
  const cacheKey = `cg:${path}:${query}`;

  return cache.wrapWithAge<T>(cacheKey, ttlMs, async () => {
    if (Date.now() < breaker.openUntil) {
      throw new CgError(0, "circuit breaker open after repeated upstream failures");
    }

    let lastErr: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      await limiter.acquire();
      try {
        const res = await fetch(url, {
          headers: {
            accept: "application/json",
            ...(KEY ? { [PRO ? "x-cg-pro-api-key" : "x-cg-demo-api-key"]: KEY } : {}),
          },
          cache: "no-store",
          signal: AbortSignal.timeout(20_000),
        });
        if (!res.ok) throw new CgError(res.status, await res.text());
        breaker.failures = 0;
        breaker.openUntil = 0;
        return (await res.json()) as T;
      } catch (err) {
        lastErr = err;
        const retryable = !(err instanceof CgError) || err.retryable;
        if (!retryable || attempt === 2) {
          // 4xx is a data/configuration answer, not an upstream outage.
          if (retryable) {
            breaker.failures += 1;
            if (breaker.failures >= 3) breaker.openUntil = Date.now() + 60_000;
          }
          break;
        }
        await new Promise((r) => setTimeout(r, 500 * 2 ** attempt + Math.random() * 250));
      }
    }
    throw lastErr;
  });
}

const seg = encodeURIComponent;

/* ------------------------------- endpoints -------------------------------- */

export function tokenInfo(network: string, address: string) {
  return rawRequest<unknown>(`/onchain/networks/${seg(network)}/tokens/${seg(address)}/info`, {}, 5 * 60_000);
}

export function tokenData(network: string, address: string) {
  return rawRequest<unknown>(`/onchain/networks/${seg(network)}/tokens/${seg(address)}`, {}, 45_000);
}

export function topHolders(network: string, address: string) {
  return rawRequest<unknown>(`/onchain/networks/${seg(network)}/tokens/${seg(address)}/top_holders`, {}, 5 * 60_000);
}

export function holdersChart(network: string, address: string, days = 7) {
  return rawRequest<unknown>(`/onchain/networks/${seg(network)}/tokens/${seg(address)}/holders_chart`, { days }, 10 * 60_000);
}

export function tokenPools(network: string, address: string) {
  return rawRequest<unknown>(`/onchain/networks/${seg(network)}/tokens/${seg(address)}/pools`, {}, 45_000);
}

export function poolOhlcv(
  network: string,
  pool: string,
  timeframe: "minute" | "hour" | "day" = "hour",
  aggregate = 1,
  limit = 48,
) {
  const tf = ["minute", "hour", "day"].includes(timeframe) ? timeframe : "hour";
  return rawRequest<unknown>(
    `/onchain/networks/${seg(network)}/pools/${seg(pool)}/ohlcv/${tf}`,
    { aggregate, limit },
    60_000,
  );
}

export function poolInfo(network: string, pool: string) {
  return rawRequest<unknown>(`/onchain/networks/${seg(network)}/pools/${seg(pool)}/info`, {}, 60_000);
}

export function tokenTrades(network: string, address: string, minUsd = 0) {
  return rawRequest<unknown>(
    `/onchain/networks/${seg(network)}/tokens/${seg(address)}/trades`,
    { trade_volume_in_usd_greater_than: minUsd },
    30_000,
  );
}

export function simpleTokenPrice(platform: string, addresses: string[]) {
  return rawRequest<unknown>(
    `/simple/token_price/${seg(platform)}`,
    {
      contract_addresses: addresses.join(","),
      vs_currencies: "usd",
      include_last_updated_at: "true",
    },
    30_000,
  );
}

export const KeyInfoSchema = z
  .object({
    plan: z.string().optional(),
    rate_limit_request_per_minute: z.number().optional(),
    monthly_call_credit: z.number().optional(),
    current_total_monthly_calls: z.number().optional(),
    current_remaining_monthly_calls: z.number().optional(),
    api_key_rate_limit_request_per_minute: z.number().optional(),
    api_key_monthly_call_credit: z.number().optional(),
    api_key_current_total_monthly_calls: z.number().optional(),
  })
  .loose();

export function keyInfo() {
  return rawRequest<unknown>(`/key`, {}, 5 * 60_000);
}

export function resetCircuit(): void {
  breaker.failures = 0;
  breaker.openUntil = 0;
}
