import { KeyInfoSchema, hasApiKey, keyInfo } from "./coingecko";
import { getSystemState } from "./db/queries";
import { solanaRpcHost } from "./solana";
import { hasJupiterKey } from "./jupiter";
import { llmConfig } from "./composer";
import { channelsConfigured } from "./notifier";
import { getPolicy } from "./db/queries";

export type Budget = {
  plan: string;
  limitPerMinute: number;
  monthlyCredit: number;
  used: number;
  remaining: number;
};

export async function getBudget(): Promise<Budget | null> {
  if (!hasApiKey()) return null;
  try {
    const result = await keyInfo();
    const parsed = KeyInfoSchema.safeParse(result.value);
    if (!parsed.success) return null;
    const d = parsed.data;
    return {
      plan: d.plan ?? "unknown",
      limitPerMinute: d.api_key_rate_limit_request_per_minute ?? d.rate_limit_request_per_minute ?? 0,
      monthlyCredit: d.api_key_monthly_call_credit ?? d.monthly_call_credit ?? 0,
      used: d.api_key_current_total_monthly_calls ?? d.current_total_monthly_calls ?? 0,
      remaining: d.current_remaining_monthly_calls ?? 0,
    };
  } catch {
    return null;
  }
}

export async function getWorkerStatus(): Promise<{ alive: boolean; heartbeat: number | null; lastRun: unknown }> {
  const heartbeat = await getSystemState<{ at: number }>("worker:heartbeat");
  const lastRun = await getSystemState("worker:lastRun");
  return {
    alive: Boolean(heartbeat && Date.now() - heartbeat.at < 3 * 60_000),
    heartbeat: heartbeat?.at ?? null,
    lastRun,
  };
}

export async function environmentStatus() {
  const llm = llmConfig();
  const policy = await getPolicy();
  const channels = channelsConfigured(policy);
  return {
    coingecko: hasApiKey() ? "live" : "fixture",
    rpc: solanaRpcHost(),
    jupiterKey: hasJupiterKey(),
    telegram: channels.telegram,
    discord: channels.discord,
    llm: llm.configured ? `${llm.provider}/${llm.model}` : "deterministic template",
    llmConfigured: llm.configured,
    demoMode: process.env.DEMO_MODE !== "false",
    appUrl: process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
    nodeEnv: process.env.NODE_ENV ?? "development",
  };
}
