import { addAudit, insertAction, markIncidentNotified } from "./db/queries";
import type { Policy } from "./policy";
import type { IncidentClaim, Token } from "./types";
import type { IncidentRow } from "./db/queries";

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");

export function channelsConfigured(policy: Policy): { telegram: boolean; discord: boolean } {
  return {
    telegram: policy.channels.telegram && Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID),
    discord: policy.channels.discord && Boolean(process.env.DISCORD_WEBHOOK_URL),
  };
}

function severityPrefix(severity: string): string {
  if (severity === "critical") return "CRITICAL";
  if (severity === "high") return "HIGH";
  if (severity === "medium") return "MEDIUM";
  return "NOTICE";
}

export function incidentMessage(
  incident: Pick<IncidentRow, "id" | "severity" | "title" | "createdAt">,
  token: Pick<Token, "symbol" | "name">,
  claims: IncidentClaim[],
): string {
  const link = `${APP_URL}/incidents/${incident.id}`;
  const body = claims.slice(0, 2).map((c) => `• ${c.text}`).join("\n");
  return [
    `MINTWATCH ${severityPrefix(incident.severity)}`,
    `${token.symbol} — ${incident.title}`,
    "",
    body,
    "",
    `Evidence & verifier report: ${link}`,
  ].join("\n");
}

async function sendTelegram(text: string): Promise<{ ok: boolean; detail: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return { ok: false, detail: "Telegram is not configured" };
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { ok: false, detail: `Telegram ${res.status}: ${(await res.text()).slice(0, 200)}` };
    return { ok: true, detail: "sent" };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}

async function sendDiscord(text: string): Promise<{ ok: boolean; detail: string }> {
  const url = process.env.DISCORD_WEBHOOK_URL;
  if (!url) return { ok: false, detail: "Discord is not configured" };
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { ok: false, detail: `Discord ${res.status}` };
    return { ok: true, detail: "sent" };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}

/** Idempotent notification. A failure never blocks incident persistence. */
export async function notifyIncident(
  incident: IncidentRow,
  token: Token,
  claims: IncidentClaim[],
  policy: Policy,
): Promise<{ sent: boolean; results: Record<string, string> }> {
  if (incident.notifiedAt) return { sent: false, results: { skipped: "already notified" } };
  const configured = channelsConfigured(policy);
  const text = incidentMessage(incident, token, claims);

  if (!configured.telegram && !configured.discord) {
    await insertAction({
      incidentId: incident.id,
      tokenMint: token.mint,
      kind: "notify",
      status: "skipped",
      payload: { reason: "no channel configured" },
    });
    return { sent: false, results: { skipped: "no channel configured" } };
  }

  const results: Record<string, string> = {};
  if (configured.telegram) {
    const r = await sendTelegram(text);
    results.telegram = r.detail;
  }
  if (configured.discord) {
    const r = await sendDiscord(text);
    results.discord = r.detail;
  }
  const sent = Object.values(results).some((v) => v === "sent");
  await insertAction({
    incidentId: incident.id,
    tokenMint: token.mint,
    kind: "notify",
    status: sent ? "sent" : "error",
    payload: results,
  });
  if (sent) await markIncidentNotified(incident.id);
  await addAudit({
    kind: "action",
    tokenMint: token.mint,
    incidentId: incident.id,
    tool: "notify",
    endpoint: "telegram+discord",
    status: sent ? "ok" : "error",
    detail: results,
  });
  return { sent, results };
}

export const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

export function appUrl(): string {
  return APP_URL;
}
