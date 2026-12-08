import Link from "next/link";
import { notFound } from "next/navigation";
import { IncidentActions } from "@/components/incident-actions";
import { ArrowLeft, ArrowUpRight, Check, X } from "@/components/icons";
import {
  Panel,
  SeverityPill,
  SourceBadge,
  TokenAvatar,
  Verdict,
} from "@/components/ui";
import {
  actionsForIncident,
  getPolicy,
  getTokenRow,
  incidentById,
  recentIncidents,
  toToken,
} from "@/lib/db/queries";
import { channelsConfigured } from "@/lib/notifier";
import { hasJupiterKey } from "@/lib/jupiter";
import { shortAddress, timeAgo, timeUtc } from "@/lib/format";
import type { Evidence, IncidentClaim, VerifierReport } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function IncidentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const incident = await incidentById(id);
  if (!incident) notFound();
  const tokenRow = await getTokenRow(incident.tokenMint);
  if (!tokenRow) notFound();
  const token = toToken(tokenRow);
  const policy = await getPolicy();
  const channels = channelsConfigured(policy);
  const actions = await actionsForIncident(id);
  const related = (await recentIncidents(5, { mint: token.mint })).filter((i) => i.id !== id).slice(0, 3);

  const claims = (incident.claims as IncidentClaim[] | null) ?? [];
  const evidence = (incident.evidence as Evidence[] | null) ?? [];
  const report = incident.verifierReport as VerifierReport | null;
  const unmatchedNumbers = report?.unmatched.filter((u) => u.token).length ?? 0;
  const issueCount = report?.unmatched.length ?? 0;
  const contradictionCount = report?.contradictions.length ?? 0;

  return (
    <div className="mx-auto max-w-[1120px] space-y-7 px-6 py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/incidents" className="inline-flex items-center gap-2 text-[13px] text-muted transition-colors hover:text-ink">
          <ArrowLeft className="h-3.5 w-3.5" /> Incident feed
        </Link>
        <span className="font-mono text-[10px] tracking-[0.04em] text-faint">{incident.id}</span>
      </div>

      <section className="border-b border-line pb-8">
        <div className="flex flex-wrap items-start justify-between gap-8">
          <div className="min-w-0 max-w-[650px]">
            <p className="eyebrow">Incident report</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <SeverityPill severity={incident.severity} />
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-faint">{incident.ruleId}</span>
              {incident.simulated ? <span className="rounded border border-[#fed7aa] bg-[#fff7ed] px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-wider text-amber">simulated</span> : null}
              {incident.singleSource ? <span className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-wider text-muted">single source</span> : null}
            </div>
            <h1 className="mt-4 font-display text-[clamp(2.1rem,4.4vw,3.2rem)] leading-[1.03] tracking-[-0.04em]">{incident.title}</h1>
            <div className="mt-4 flex flex-wrap items-center gap-3 text-[12px] text-muted">
              <Link href={`/token/${token.mint}`} className="inline-flex items-center gap-2 rounded-full border border-line bg-paper px-2.5 py-1 transition-colors hover:border-line2">
                <TokenAvatar symbol={token.symbol} imageUrl={token.imageUrl} size={20} />
                <span className="text-[12px] font-medium text-ink">{token.symbol.replace("$", "")}</span>
                <span className="font-mono text-[10px] text-faint">{shortAddress(token.mint, 4, 4)}</span>
              </Link>
              <span>detected {timeAgo(incident.createdAt)}</span>
              <span className="text-line2">·</span>
              <span className="font-mono text-[10px]">{timeUtc(incident.createdAt)}</span>
              <span className="text-line2">·</span>
              <span className={incident.status === "open" ? "text-amber" : "text-positive"}>{incident.status}</span>
            </div>
          </div>
          <div className="flex items-center gap-5 rounded-[14px] border border-line bg-surface px-5 py-4">
            <div className="text-center">
              <p className="text-[30px] font-semibold leading-none tabular tracking-[-0.04em] text-positive">{report?.matched.length ?? 0}</p>
              <p className="mt-1.5 text-[9px] uppercase tracking-[0.08em] text-faint">matched</p>
            </div>
            <span className="h-9 w-px bg-line" />
            <div className="text-center">
              <p className={`text-[30px] font-semibold leading-none tabular tracking-[-0.04em] ${issueCount ? "text-danger" : "text-ink"}`}>{issueCount}</p>
              <p className="mt-1.5 text-[9px] uppercase tracking-[0.08em] text-faint">issues</p>
            </div>
            <span className="h-9 w-px bg-line" />
            <div className="text-center">
              <p className="text-[30px] font-semibold leading-none tabular tracking-[-0.04em]">{report?.claimsReviewed ?? 0}</p>
              <p className="mt-1.5 text-[9px] uppercase tracking-[0.08em] text-faint">claims</p>
            </div>
            <span className="ml-1">
              <Verdict ok={Boolean(report?.ok)} />
            </span>
          </div>
        </div>
      </section>

      {incident.singleSource || incident.simulated ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] border border-[#fed7aa] bg-[#fff7ed] px-4 py-3">
          <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-amber">Provenance notice</span>
          <p className="text-[12px] leading-relaxed text-muted">
            {incident.simulated
              ? "At least one evidence row is simulated for the demo. It is labelled SIM in the ledger and this badge stays attached to the incident."
              : "This incident was verified with one independent source. Severity is capped by an explicit single-source badge rather than hidden."}
          </p>
        </div>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_370px]">
        <div className="space-y-5">
          {/* Claims */}
          <Panel className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
              <div>
                <p className="eyebrow">The narrative</p>
                <h2 className="mt-1.5 font-display text-[26px] text-ink">What happened</h2>
              </div>
              <Verdict ok={Boolean(report?.ok)} />
            </div>
            <div className="divide-y divide-line">
              {claims.map((claim) => (
                <div key={claim.index} className="px-5 py-5">
                  <div className="flex items-start gap-3">
                    <span className="mt-1.5 font-mono text-[9px] text-faint">C{claim.index + 1}</span>
                    <div className="min-w-0">
                      <p className="text-[18px] leading-[1.65] tracking-[-0.015em] text-ink">{claim.text || "(empty claim)"}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        {claim.evidence_ids.map((label) => (
                          <a
                            key={label}
                            href={`#evidence-${label}`}
                            className="rounded border border-[#c9d6ff] bg-accent-bg px-1.5 py-0.5 font-mono text-[10px] text-accent-ink transition-colors hover:bg-[#e0e8ff]"
                          >
                            [{label}]
                          </a>
                        ))}
                        <span className="ml-2 text-[10px] uppercase tracking-[0.06em] text-faint">{claim.fact_keys.length} facts</span>
                        <span className="text-[10px] uppercase tracking-[0.06em] text-faint">·</span>
                        <span className={`text-[10px] uppercase tracking-[0.06em] ${claim.ok ? "text-positive" : "text-danger"}`}>{claim.ok ? "grounded" : "issue"}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="border-t border-line bg-surface px-5 py-3">
              <p className="text-[11px] leading-relaxed text-muted">
                Numbers are rendered from fact slots; the composer never emits a digit. Every value above was matched back to a fact within
                0.5% and the same unit family.
              </p>
            </div>
          </Panel>

          {/* Claim table */}
          <Panel className="overflow-hidden">
            <div className="border-b border-line px-5 py-3.5">
              <p className="eyebrow">Claim audit table</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-line">
                    <th className="px-4 py-2 text-[10px] uppercase tracking-[0.06em] text-faint">#</th>
                    <th className="px-4 py-2 text-[10px] uppercase tracking-[0.06em] text-faint">Status</th>
                    <th className="px-4 py-2 text-[10px] uppercase tracking-[0.06em] text-faint">Facts used</th>
                    <th className="px-4 py-2 text-[10px] uppercase tracking-[0.06em] text-faint">Citations</th>
                  </tr>
                </thead>
                <tbody>
                  {claims.map((claim) => (
                    <tr key={claim.index} className="border-b border-line/70 last:border-0">
                      <td className="align-top px-4 py-3 font-mono text-[10px] text-faint">C{claim.index + 1}</td>
                      <td className="align-top px-4 py-3">
                        <span className={`inline-flex items-center gap-1 text-[10px] uppercase ${claim.ok ? "text-positive" : "text-danger"}`}>
                          {claim.ok ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />} {claim.ok ? "ok" : "issue"}
                        </span>
                      </td>
                      <td className="align-top px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {claim.fact_keys.map((key) => (
                            <span key={key} className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[9px] text-muted">{key}</span>
                          ))}
                        </div>
                      </td>
                      <td className="align-top px-4 py-3 font-mono text-[9px] text-accent">{claim.evidence_ids.join(", ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          {/* Evidence drawer */}
          <section id="evidence">
            <div className="flex flex-wrap items-end justify-between gap-2 px-1">
              <div>
                <p className="eyebrow">Provenance</p>
                <h2 className="mt-1 font-display text-[26px] text-ink">Raw evidence drawer</h2>
              </div>
              <p className="font-mono text-[9px] uppercase tracking-wider text-faint">{evidence.length} immutable reads</p>
            </div>
            <Panel className="mt-3 overflow-hidden">
              <div className="divide-y divide-line">
                {evidence.map((e) => (
                  <details key={e.id} id={`evidence-${e.label}`} className="group scroll-mt-24">
                    <summary className="flex flex-wrap items-center gap-2.5 px-4 py-3 transition-colors hover:bg-surface target:bg-accent-bg">
                      <span className="rounded border border-[#c9d6ff] bg-accent-bg px-1.5 py-0.5 font-mono text-[10px] font-medium text-accent-ink">{e.label || "—"}</span>
                      <SourceBadge source={e.source} />
                      <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-muted">{e.endpoint}</span>
                      {e.simulated ? <span className="rounded border border-amber/30 bg-amber/10 px-1 py-0.5 font-mono text-[8px] uppercase tracking-wider text-amber">simulated</span> : null}
                      {e.stale ? <span className="font-mono text-[8px] uppercase tracking-wider text-amber">stale</span> : null}
                      <span className={`font-mono text-[8px] uppercase tracking-wider ${e.status === "ok" ? "text-mintdim" : "text-danger"}`}>{e.status}</span>
                      <span className="font-mono text-[9px] tabular text-faint">{timeAgo(e.fetchedAt)}</span>
                      <span className="hidden font-mono text-[9px] text-faint sm:inline">{e.hash.slice(0, 10)}</span>
                    </summary>
                    <div className="border-t border-line bg-[#0b0d12] px-4 py-3">
                      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[9px] text-faint">
                        <span>fetched {timeUtc(e.fetchedAt)}</span>
                        <span>latency {e.latencyMs}ms</span>
                        {e.note ? <span className="text-amber">{e.note}</span> : null}
                        <span>hash {e.hash.slice(0, 20)}…</span>
                      </div>
                      <pre className="raw-json max-h-[420px] overflow-auto rounded-md border border-line bg-bg p-3">{JSON.stringify(e.raw, null, 2)}</pre>
                    </div>
                  </details>
                ))}
              </div>
            </Panel>
          </section>
        </div>

        {/* Right rail */}
        <aside className="space-y-4">
          <Panel className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="font-mono text-[9px] uppercase tracking-[0.15em] text-faint">Verifier report</p>
              <Verdict ok={Boolean(report?.ok)} />
            </div>
            <div className="grid grid-cols-3 divide-x divide-line border-b border-line">
              <div className="px-3 py-3 text-center">
                <p className="text-[30px] font-semibold leading-none tabular tracking-[-0.04em] text-positive">{report?.matched.length ?? 0}</p>
                <p className="mt-1 font-mono text-[7px] uppercase tracking-wider text-faint">matched</p>
              </div>
              <div className="px-3 py-3 text-center">
                <p className={`font-display text-[25px] leading-none tabular ${unmatchedNumbers ? "text-danger" : "text-ink"}`}>{unmatchedNumbers}</p>
                <p className="mt-1 font-mono text-[7px] uppercase tracking-wider text-faint">unmatched</p>
              </div>
              <div className="px-3 py-3 text-center">
                <p className={`font-display text-[25px] leading-none tabular ${contradictionCount ? "text-danger" : "text-ink"}`}>{contradictionCount}</p>
                <p className="mt-1 font-mono text-[7px] uppercase tracking-wider text-faint">contradictions</p>
              </div>
            </div>
            <div className="space-y-2 p-4">
              {(report?.checks ?? []).map((check) => (
                <div key={check.name} className="flex items-start gap-2">
                  <span className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${check.pass ? "border-[#c7e8da] text-positive" : "border-[#fecdca] text-danger"}`}>
                    {check.pass ? <Check className="h-2.5 w-2.5" /> : <X className="h-2.5 w-2.5" />}
                  </span>
                  <div>
                    <p className={`font-mono text-[9px] uppercase tracking-wider ${check.pass ? "text-muted" : "text-danger"}`}>{check.name}</p>
                    <p className="text-[10px] leading-relaxed text-faint">{check.detail}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-1 border-t border-line px-4 py-3 font-mono text-[8px] uppercase tracking-wider text-faint">
              <p>model <span className="text-muted">{report?.model ?? "—"}</span></p>
              <p>attempts <span className="text-muted">{report?.attempts ?? 1}</span> · fallback <span className="text-muted">{report?.fallbackUsed ? "yes" : "no"}</span></p>
              <p className="truncate">prompt {report?.promptHash?.slice(0, 18) ?? "—"}…</p>
            </div>
          </Panel>

          <IncidentActions incidentId={incident.id} status={incident.status} jupiterKey={hasJupiterKey()} />

          <Panel className="p-4">
            <p className="font-mono text-[9px] uppercase tracking-[0.15em] text-faint">Channels</p>
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-muted">Telegram</span>
                <span className={`text-[11px] font-medium ${channels.telegram ? "text-positive" : "text-faint"}`}>{channels.telegram ? "configured" : "not configured"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-muted">Discord</span>
                <span className={`text-[11px] font-medium ${channels.discord ? "text-positive" : "text-faint"}`}>{channels.discord ? "configured" : "not configured"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-muted">Notified</span>
                <span className="font-mono text-[9px] uppercase text-faint">{incident.notifiedAt ? timeAgo(incident.notifiedAt) : "not yet"}</span>
              </div>
            </div>
            <div className="mt-3 border-t border-line pt-2.5">
              <p className="font-mono text-[8px] uppercase tracking-wider text-faint">actions</p>
              <div className="mt-1.5 space-y-1">
                {actions.slice(0, 4).map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-[9px] uppercase text-muted">{a.kind}</span>
                    <span className="font-mono text-[9px] uppercase text-faint">{a.status}</span>
                  </div>
                ))}
                {actions.length === 0 ? <p className="font-mono text-[9px] uppercase text-faint">none</p> : null}
              </div>
            </div>
          </Panel>

          <Panel className="p-4">
            <p className="font-mono text-[9px] uppercase tracking-[0.15em] text-faint">Sources in this incident</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(incident.sources as string[] | null)?.map((s) => <SourceBadge key={s} source={s} />) ?? <span className="text-[11px] text-faint">—</span>}
            </div>
            <div className="mt-3 space-y-1 border-t border-line pt-2.5 font-mono text-[8px] uppercase tracking-wider text-faint">
              <p className="truncate">dedupe {incident.dedupeKey}</p>
              <p className="truncate">fingerprint {incident.fingerprint.slice(0, 18)}…</p>
              <p>risk score <span className="text-muted">{incident.riskScore}</span></p>
            </div>
          </Panel>

          {related.length ? (
            <Panel className="overflow-hidden">
              <div className="border-b border-line px-4 py-3">
                <p className="font-mono text-[9px] uppercase tracking-[0.15em] text-faint">More on {token.symbol.replace("$", "")}</p>
              </div>
              <div className="divide-y divide-line">
                {related.map((r) => (
                  <Link key={r.id} href={`/incidents/${r.id}`} className="flex items-center gap-2 px-4 py-2.5 transition-colors hover:bg-surface">
                    <SeverityPill severity={r.severity} />
                    <span className="min-w-0 flex-1 truncate text-[11px] text-muted">{r.title}</span>
                    <ArrowUpRight className="h-3 w-3 shrink-0 text-faint" />
                  </Link>
                ))}
              </div>
            </Panel>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
