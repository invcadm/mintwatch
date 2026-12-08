import Link from "next/link";
import { ScanButton } from "@/components/scan-button";
import { ArrowUpRight } from "@/components/icons";
import {
  EmptyState,
  SeverityPill,
  SourceBadge,
  TokenAvatar,
} from "@/components/ui";
import { dashboardStats, getTokens, recentIncidents } from "@/lib/db/queries";
import { timeAgo } from "@/lib/format";
import type { IncidentClaim } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function IncidentsPage({ searchParams }: { searchParams: Promise<{ status?: string; mint?: string }> }) {
  const params = await searchParams;
  const tokens = await getTokens(true);
  const all = await recentIncidents(100, { mint: params.mint });
  const status = params.status ?? "all";
  const filtered = status === "all" ? all : all.filter((i) => i.status === status);
  const stats = await dashboardStats();
  const counts = {
    critical: all.filter((i) => i.severity === "critical").length,
    high: all.filter((i) => i.severity === "high").length,
    verified: all.filter((i) => i.verifierReport?.ok).length,
    simulated: all.filter((i) => i.simulated).length,
  };
  const selectedToken = params.mint ? tokens.find((t) => t.mint === params.mint) : null;

  return (
    <div className="mx-auto max-w-[1120px] space-y-8 px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="max-w-[720px]">
          <p className="eyebrow">Incidents</p>
          <h1 className="mt-4 font-display text-[clamp(2.4rem,5vw,3.6rem)] leading-[1.03] tracking-[-0.045em]">
            Receipts, not rumors.
            <span className="block font-normal italic text-muted">Open the evidence.</span>
          </h1>
          <p className="mt-5 max-w-[52ch] text-[15px] leading-relaxed text-muted">
            Every row is a rule that fired, a narrative that passed the verifier, and a ledger of upstream reads. Nothing here is a model
            assertion without a source.
          </p>
        </div>
        <ScanButton label="Run a watch cycle" />
      </div>

      <div className="grid grid-cols-2 divide-x divide-line border-y border-line md:grid-cols-4">
        {[
          ["open", stats.openIncidents.toString().padStart(2, "0"), "open incidents"],
          ["critical", counts.critical.toString().padStart(2, "0"), "critical"],
          ["verified", counts.verified.toString().padStart(2, "0"), "verified reports"],
          ["simulated", counts.simulated.toString().padStart(2, "0"), "simulated"],
        ].map(([key, value, label], i) => (
          <div key={key} className={`px-4 py-5 ${i === 0 ? "pl-0" : ""}`}>
            <p className="text-[10px] uppercase tracking-[0.08em] text-faint">{label}</p>
            <p className={`mt-1.5 text-[30px] font-semibold leading-none tabular tracking-[-0.04em] ${key === "critical" && counts.critical ? "text-danger" : key === "verified" ? "text-positive" : "text-ink"}`}>{value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div className="flex flex-wrap gap-1">
          {[
            ["all", "All"],
            ["open", "Open"],
            ["acknowledged", "Acknowledged"],
          ].map(([key, label]) => (
            <Link
              key={key}
              href={`/incidents${key === "all" ? "" : `?status=${key}`}${params.mint ? `${key === "all" ? "?" : "&"}mint=${params.mint}` : ""}`}
              className={`rounded-full px-3 py-1.5 text-[12px] transition-colors ${
                status === key ? "bg-accent-bg text-accent-ink" : "text-muted hover:text-ink"
              }`}
            >
              {label}
            </Link>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedToken ? (
            <Link href="/incidents" className="inline-flex items-center gap-2 rounded-full border border-line px-2.5 py-1 text-[11px] text-muted hover:text-ink">
              {selectedToken.symbol.replace("$", "")} <span className="text-faint">×</span>
            </Link>
          ) : (
            tokens.slice(0, 5).map((t) => (
              <Link key={t.mint} href={`/incidents?mint=${t.mint}`} className="rounded-full border border-line px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-line2 hover:text-ink">
                {t.symbol.replace("$", "")}
              </Link>
            ))
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No incidents match."
          action={
            <Link href="/demo" className="btn-primary">
              Open the demo lab
            </Link>
          }
        >
          The detector is armed but quiet. A healthy token produces no incident. Simulate an authority rotation to see the full
          detect → investigate → compose → verify → persist path.
        </EmptyState>
      ) : (
        <div className="border-t border-line">
          {filtered.map((incident) => {
            const token = tokens.find((t) => t.mint === incident.tokenMint);
            const claims = (incident.claims as IncidentClaim[] | null) ?? [];
            return (
              <Link
                key={incident.id}
                href={`/incidents/${incident.id}`}
                className="group grid gap-4 border-b border-line py-6 transition-colors hover:bg-surface/60 sm:grid-cols-[110px_1fr_auto] sm:items-start sm:gap-6"
              >
                <div>
                  <SeverityPill severity={incident.severity} />
                  <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.06em] text-faint">{incident.ruleId}</p>
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted">
                    <TokenAvatar symbol={token?.symbol ?? "?"} imageUrl={token?.imageUrl} size={18} />
                    <span className="font-medium text-ink">{token?.symbol.replace("$", "") ?? incident.tokenMint.slice(0, 6)}</span>
                    <span className="text-line2">·</span>
                    <span>{timeAgo(incident.createdAt)}</span>
                    {incident.simulated ? <span className="text-amber">simulated</span> : null}
                    {incident.singleSource ? <span>single source</span> : null}
                  </div>
                  <h3 className="mt-2 text-[17px] font-medium tracking-[-0.02em]">{incident.title}</h3>
                  <p className="mt-1 line-clamp-1 max-w-[64ch] text-[13px] leading-relaxed text-muted">{claims[0]?.text ?? incident.summary}</p>
                </div>
                <div className="flex items-center gap-3 sm:flex-col sm:items-end">
                  <div className="flex items-center gap-1.5">
                    {(incident.sources as string[] | null)?.slice(0, 2).map((s) => <SourceBadge key={s} source={s} />)}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-muted">
                    <span className={incident.verifierReport?.ok ? "text-positive" : "text-danger"}>
                      {incident.verifierReport?.ok ? `${incident.verifierReport.matched.length} matched` : "unverified"}
                    </span>
                    <span className="text-line2">·</span>
                    <span>{claims.length} claims</span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-faint transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      <div className="border-t border-line pt-10">
        <p className="eyebrow">Principle</p>
        <h2 className="mt-3 font-display text-[clamp(1.7rem,3vw,2.2rem)] leading-[1.08] tracking-[-0.035em]">Quiet when it should be.</h2>
        <div className="mt-6 grid gap-6 md:grid-cols-3">
          <p className="text-[13px] leading-relaxed text-muted">
            Incidents are deduped by rule, token and change bucket, then cooldown-gated. Acknowledged incidents do not re-alert on the same data.
          </p>
          <p className="text-[13px] leading-relaxed text-muted">
            Critical incidents require two independent sources or carry a visible single-source badge. Simulated evidence is always labelled.
          </p>
          <p className="text-[13px] leading-relaxed text-muted">
            The narrative is rejected if a number does not match a fact, a claim has no citation, or a temporal claim has no supporting window.
          </p>
        </div>
      </div>
    </div>
  );
}
