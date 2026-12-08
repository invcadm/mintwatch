import { NextResponse } from "next/server";
import { dashboardStats, getTokens, incidentCountsForTokens, latestSnapshot, recentIncidents } from "@/lib/db/queries";
import { getBudget, getWorkerStatus } from "@/lib/status";
import { isFixtureMode } from "@/lib/coingecko";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const [tokens, stats, counts, budget, worker, incidents] = await Promise.all([
    getTokens(),
    dashboardStats(),
    incidentCountsForTokens(),
    getBudget(),
    getWorkerStatus(),
    recentIncidents(8),
  ]);
  const cards = await Promise.all(
    tokens.map(async (t) => {
      const snap = await latestSnapshot(t.mint);
      return {
        mint: t.mint,
        symbol: t.symbol,
        name: t.name,
        riskScore: snap?.summary.riskScore ?? t.lastRiskScore ?? 0,
        lastScanAt: t.lastScanAt,
        openIncidents: counts[t.mint] ?? 0,
        priceUsd: snap?.summary.priceUsd ?? null,
        liquidityUsd: snap?.summary.liquidityUsd ?? null,
        stale: snap?.stale ?? true,
      };
    }),
  );
  return NextResponse.json({
    ok: true,
    mode: isFixtureMode() ? "fixture" : "live",
    stats,
    budget,
    worker,
    tokens: cards,
    incidents: incidents.map((i) => ({ id: i.id, tokenMint: i.tokenMint, severity: i.severity, title: i.title, createdAt: i.createdAt, status: i.status })),
  });
}
