import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyButton } from "@/components/copy-button";
import { PriceChart } from "@/components/price-chart";
import { ScanButton } from "@/components/scan-button";
import { ArrowLeft, ArrowUpRight, Shield } from "@/components/icons";
import {
  Delta,
  Panel,
  RiskDial,
  SectionHead,
  SeverityPill,
  SourceBadge,
  TokenAvatar,
  riskTone,
} from "@/components/ui";
import {
  evidenceForSnapshot,
  getPolicy,
  getTokenRow,
  latestSnapshot,
  previousSnapshot,
  recentIncidents,
  toToken,
} from "@/lib/db/queries";
import { getDemoAuthority } from "@/lib/demo";
import { evaluateRules } from "@/lib/rules";
import { money, pct, pctAbs, shortAddress, timeAgo } from "@/lib/format";
import type { FactMap } from "@/lib/types";

export const dynamic = "force-dynamic";

function Fact({ label, value }: { label: string; value: React.ReactNode; source?: string }) {
  return (
    <div className="px-5 py-4">
      <p className="text-[10px] uppercase tracking-[0.08em] text-faint">{label}</p>
      <div className="mt-1.5 text-[15px] font-medium tabular tracking-[-0.02em] text-ink sm:text-[18px] sm:tracking-[-0.025em]">{value}</div>
    </div>
  );
}

export default async function TokenPage({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  const row = await getTokenRow(mint);
  if (!row) notFound();
  const token = toToken(row);
  const snapshot = await latestSnapshot(mint);
  const prev = snapshot ? await previousSnapshot(mint, snapshot.fetchedAt) : null;
  const policy = await getPolicy();
  const incidents = await recentIncidents(12, { mint });
  const demo = await getDemoAuthority(mint);
  const evidence = snapshot ? await evidenceForSnapshot(snapshot.id) : [];
  const facts = (snapshot?.facts ?? {}) as FactMap;
  const summary = snapshot?.summary;
  const results = snapshot ? evaluateRules({ token, facts, policy }) : [];
  const score = summary?.riskScore ?? 0;
  const tone = riskTone(score);
  const cgMint = String(facts.cg_mint_authority_state?.value ?? "unknown");
  const rpcMint = String(facts.mint_authority_state?.value ?? "unknown");
  const rpcMintAddress = String(facts.mint_authority?.value ?? "none");
  const disagreement = Boolean(facts.authority_disagreement?.value);
  const observer = String(facts.authority_observer?.value ?? "Solana RPC");
  const freezeRpc = String(facts.freeze_authority_state?.value ?? "unknown");
  const freezeCg = String(facts.cg_freeze_authority_state?.value ?? "unknown");
  const dist = summary?.holdersDistribution ?? {};
  const top10 = Number(dist.top10 ?? summary?.top10Pct ?? 0);
  const rest = Object.entries(dist).filter(([k]) => k !== "top10");
  const stale = snapshot?.stale ?? true;
  const triggered = results.filter((r) => r.triggered);

  return (
    <div className="mx-auto max-w-[1120px] space-y-8 px-6 py-10">
      <Link href="/" className="inline-flex items-center gap-2 text-[13px] text-muted transition-colors hover:text-ink">
        <ArrowLeft className="h-3.5 w-3.5" /> Overview
      </Link>

      {/* Header */}
      <section className="border-b border-line pb-8">
        <p className="eyebrow">Under watch</p>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-8">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-4">
              <TokenAvatar symbol={token.symbol} imageUrl={token.imageUrl} size={54} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="font-display text-[clamp(2.2rem,4.5vw,3.2rem)] leading-none">{token.symbol.replace("$", "")}</h1>
                  {demo ? <span className="rounded border border-[#fed7aa] bg-[#fff7ed] px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-wider text-amber">simulated authority</span> : null}
                  {stale ? <span className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-wider text-muted">stale data</span> : null}
                  <span className="rounded border border-line px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-wider text-faint">{token.sourceMode}</span>
                </div>
                <p className="mt-2 text-[13px] text-muted">{token.name}</p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-[11px] text-faint">{mint}</span>
              <CopyButton value={mint} />
              <a href={`https://solscan.io/token/${mint}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-ink">
                Solscan <ArrowUpRight className="h-3 w-3" />
              </a>
              <span className="text-line2">·</span>
              {token.sourceMode === "rpc" ? (
                <span className="rounded border border-[#ddd3ff] bg-[#f6f2ff] px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-[#6d4aff]">rpc-only</span>
              ) : (
                <SourceBadge source="coingecko" />
              )}
              <SourceBadge source="solana" />
              <span className="text-[11px] text-muted">last scan {timeAgo(token.lastScanAt)}</span>
            </div>
          </div>

          <div className="flex items-center gap-5 rounded-[14px] border border-line bg-surface px-5 py-4">
            <RiskDial score={score} size={96} />
            <div>
              <p className="text-[10px] uppercase tracking-[0.08em] text-faint">Open incidents</p>
              <p className={`mt-1 text-[28px] font-semibold leading-none tabular tracking-[-0.04em] ${incidents.some((i) => i.status === "open") ? "text-amber" : "text-ink"}`}>
                {incidents.filter((i) => i.status === "open").length}
              </p>
              <p className="mt-1 text-[11px] text-muted">{triggered.length} rule trigger{triggered.length === 1 ? "" : "s"}</p>
              <div className="mt-3">
                <ScanButton mint={mint} label="Scan now" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {disagreement ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber/30 bg-amber/[0.06] px-4 py-3">
          <span className="flex h-7 w-7 items-center justify-center rounded-full border border-amber/30 text-amber">
            <Shield className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-amber">authority source disagreement</p>
            <p className="mt-0.5 text-[12px] text-muted">
              CoinGecko reports <span className="text-ink">{cgMint}</span>; the {observer.toLowerCase()} reports <span className="text-ink">{rpcMint}</span>.
              MintWatch keeps both and raises severity instead of silently choosing one.
            </p>
          </div>
        </div>
      ) : null}

      {/* Metrics */}
      <Panel className="grid grid-cols-2 divide-x divide-y divide-line sm:grid-cols-4">
        <Fact label="Price" value={money(summary?.priceUsd)} />
        <Fact label="Liquidity" value={money(summary?.liquidityUsd)} />
        <Fact label="FDV" value={money(summary?.fdvUsd)} />
        <Fact label="24h volume" value={money(summary?.volume24hUsd)} />
        <Fact label="Top ten" value={summary?.top10Pct === null || summary?.top10Pct === undefined ? "—" : `${summary.top10Pct.toFixed(2)}%`} />
        <Fact label="Holders" value={summary?.holderCount?.toLocaleString() ?? "—"} />
        <Fact label="GT score" value={summary?.gtScore?.toFixed(1) ?? "—"} />
        <Fact label="CEX / DEX" value={pct(facts.cex_dex_spread_pct ? Number(facts.cex_dex_spread_pct.value) : null)} />
      </Panel>

      <div className="grid gap-5 xl:grid-cols-[1.45fr_1fr]">
        <div className="space-y-5">
          {/* Chart */}
          <Panel className="overflow-hidden">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <p className="text-[11px] tracking-[0.06em] text-muted">Onchain price · hourly</p>
                <h2 className="mt-1.5 font-display text-[26px] text-ink">{summary?.poolName ?? "Largest pool"}</h2>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-right">
                  <p className="font-mono text-[8px] uppercase tracking-wider text-faint">1h</p>
                  <Delta value={summary?.change1hPct ?? null} />
                </div>
                <div className="text-right">
                  <p className="font-mono text-[8px] uppercase tracking-wider text-faint">24h</p>
                  <Delta value={summary?.change24hPct ?? null} />
                </div>
              </div>
            </div>
            <div className="px-2 pb-2 pt-4">
              <PriceChart series={summary?.priceSeries ?? []} positive={(summary?.change24hPct ?? 0) >= 0} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-2.5">
              <span className="font-mono text-[9px] uppercase tracking-wider text-faint">CoinGecko pool OHLCV · 48 candles</span>
              <span className="font-mono text-[9px] uppercase tracking-wider text-faint">
                {evidence.find((e) => e.endpoint.includes("/ohlcv/"))?.hash.slice(0, 12) ?? "no hash"}
              </span>
            </div>
          </Panel>

          {/* Rules */}
          <Panel className="overflow-hidden">
            <div className="flex flex-wrap items-end justify-between gap-2 border-b border-line px-5 py-4">
              <div>
                <p className="text-[12px] font-medium text-muted">Deterministic evaluation</p>
                <h2 className="mt-1 font-display text-[26px] text-ink">Rule status</h2>
              </div>
              <span className="text-[10px] uppercase tracking-[0.06em] text-faint">{triggered.length} triggered / {results.length} checked</span>
            </div>
            <div className="divide-y divide-line">
              {results.map((rule) => (
                <div key={rule.ruleId} className="grid grid-cols-[1fr_auto] items-start gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[12px] text-ink">{rule.title}</p>
                      {rule.triggered ? <SeverityPill severity={rule.severity} /> : <span className="font-mono text-[8px] uppercase tracking-wider text-faint">clear</span>}
                    </div>
                    <p className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-faint">{rule.reason}</p>
                  </div>
                  <span className={`mt-1 h-1.5 w-1.5 rounded-full ${rule.triggered ? severityToneClass(rule.severity) : "bg-line2"}`} />
                </div>
              ))}
            </div>
          </Panel>
        </div>

        <div className="space-y-5">
          {/* Authority */}
          <Panel className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="text-[12px] font-medium text-muted">Authority state</p>
              <span className={`text-[11px] font-medium ${disagreement ? "text-amber" : "text-positive"}`}>
                {disagreement ? "disagreement" : "sources agree"}
              </span>
            </div>
            <div className="divide-y divide-line">
              <div className="px-4 py-4">
                <div className="flex items-center justify-between">
                  <SourceBadge source="coingecko" />
                  <span className="font-mono text-[8px] uppercase tracking-wider text-faint">token info</span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div>
                    <p className="font-mono text-[8px] uppercase tracking-wider text-faint">mint authority</p>
                    <p className={`mt-1 text-[15px] font-medium uppercase ${cgMint === "present" ? "text-danger" : "text-positive"}`}>{cgMint}</p>
                  </div>
                  <div>
                    <p className="font-mono text-[8px] uppercase tracking-wider text-faint">freeze authority</p>
                    <p className={`mt-1 text-[15px] font-medium uppercase ${freezeCg === "present" ? "text-danger" : "text-positive"}`}>{freezeCg}</p>
                  </div>
                </div>
              </div>
              <div className="px-4 py-4">
                <div className="flex items-center justify-between">
                  <SourceBadge source={demo ? "demo" : "solana"} />
                  <span className="font-mono text-[8px] uppercase tracking-wider text-faint">{observer.toLowerCase()}</span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div>
                    <p className="font-mono text-[8px] uppercase tracking-wider text-faint">mint authority</p>
                    <p className={`mt-1 text-[15px] font-medium uppercase ${rpcMint === "present" ? "text-danger" : "text-positive"}`}>{rpcMint}</p>
                    <p className="mt-1 truncate font-mono text-[9px] text-muted">{rpcMintAddress}</p>
                  </div>
                  <div>
                    <p className="font-mono text-[8px] uppercase tracking-wider text-faint">freeze authority</p>
                    <p className={`mt-1 text-[15px] font-medium uppercase ${freezeRpc === "present" ? "text-danger" : "text-positive"}`}>{freezeRpc}</p>
                  </div>
                </div>
                {rpcMintAddress !== "none" ? <CopyButton value={rpcMintAddress} className="mt-2" /> : null}
              </div>
            </div>
            <div className="border-t border-line bg-surface px-4 py-2.5">
              <p className="font-mono text-[9px] leading-relaxed tracking-wide text-faint">
                RPC is the real-time source of truth; CoinGecko is the indexed cross-check. Disagreement raises severity and stays visible.
              </p>
            </div>
          </Panel>

          {/* Holders */}
          <Panel className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="text-[12px] font-medium text-muted">Holder distribution</p>
              <span className="text-[10px] uppercase tracking-[0.06em] text-faint">{summary?.holderCount?.toLocaleString() ?? "—"} holders</span>
            </div>
            <div className="p-4">
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-line/70">
                <div className="h-full bg-mint/80" style={{ width: `${Math.min(100, top10)}%` }} />
                {rest.map(([key, value], i) => (
                  <div
                    key={key}
                    className={`h-full ${["bg-amber/70", "bg-danger/60", "bg-line2"][i] ?? "bg-line2"}`}
                    style={{ width: `${Math.min(100, Number(value))}%` }}
                  />
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
                <span className="font-mono text-[9px] text-faint"><span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-mint/80" />top ten {pctAbs(top10)}</span>
                {rest.map(([key, value], i) => (
                  <span key={key} className="font-mono text-[9px] text-faint">
                    <span className={`mr-1.5 inline-block h-1.5 w-1.5 rounded-full ${["bg-amber/70", "bg-danger/60", "bg-line2"][i] ?? "bg-line2"}`} />
                    {key} {pctAbs(Number(value))}
                  </span>
                ))}
              </div>
              <div className="mt-4 space-y-2">
                {(summary?.topHolders ?? []).slice(0, 5).map((h) => (
                  <div key={`${h.rank}-${h.address}`} className="flex items-center gap-2">
                    <span className="w-4 font-mono text-[9px] text-faint">{h.rank}</span>
                    <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-muted">{shortAddress(h.address, 6, 5)}</span>
                    <span className="font-mono text-[10px] tabular text-ink">{pctAbs(h.percentage)}</span>
                    <span className="w-16 text-right font-mono text-[9px] tabular text-faint">{h.valueUsd ? money(h.valueUsd) : "—"}</span>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-line pt-2.5">
                <span className="font-mono text-[8px] uppercase tracking-wider text-faint">RPC largest account</span>
                <span className="font-mono text-[10px] tabular text-muted">{facts.rpc_top1_pct ? pctAbs(Number(facts.rpc_top1_pct.value)) : "—"}</span>
              </div>
            </div>
          </Panel>

          {/* Risk inputs */}
          <Panel className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-[12px] font-medium text-muted">Risk inputs</p>
              <span className={`text-[10px] uppercase tracking-[0.06em] ${tone.text}`}>{tone.label}</span>
            </div>
            <div className="mt-3 space-y-2.5">
              {[
                ["Mint authority", facts.mint_authority_state?.display ?? "—", Boolean(facts.mint_authority_present?.value)],
                ["Freeze authority", facts.freeze_authority_state?.display ?? "—", Boolean(facts.freeze_authority_present?.value)],
                ["Top-ten share", facts.top10_pct?.display ?? "—", top10 > 50],
                ["Liquidity", facts.liquidity_usd?.display ?? "—", (summary?.liquidityUsd ?? 0) < 100_000],
                ["GT score", facts.gt_score?.display ?? "—", (summary?.gtScore ?? 100) < 40],
                ["Liquidity delta", facts.liquidity_change_pct?.display ?? "—", (Number(facts.liquidity_change_pct?.value) ?? 0) < -20],
              ].map(([label, value, danger]) => (
                <div key={String(label)} className="flex items-center justify-between gap-3">
                  <span className="font-mono text-[9px] uppercase tracking-wider text-faint">{label}</span>
                  <span className={`font-mono text-[10px] tabular ${danger ? "text-amber" : "text-muted"}`}>{value}</span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>

      {/* Incidents */}
      <section>
        <SectionHead
          eyebrow="incident history"
          title="Receipts for this token"
          right={<Link href={`/incidents?mint=${mint}`} className="text-[13px] font-medium text-muted hover:text-ink">all →</Link>}
        />
        <Panel className="mt-4 overflow-hidden">
          {incidents.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-faint">quiet</p>
              <p className="mt-2 font-display text-[23px] text-ink">No incidents recorded.</p>
              <p className="mx-auto mt-1 max-w-md text-[12px] leading-relaxed text-muted">
                The rules have run on every snapshot. Nothing crossed policy. Use the demo lab to exercise an authority rotation on this token.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-line">
              {incidents.slice(0, 5).map((incident) => (
                <Link key={incident.id} href={`/incidents/${incident.id}`} className="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-surface">
                  <SeverityPill severity={incident.severity} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] text-ink">{incident.title}</p>
                    <p className="mt-0.5 font-mono text-[9px] text-faint">{incident.verifierReport?.ok ? `${incident.verifierReport.matched.length} matched · ${incident.verifierReport.claimsReviewed} claims verified` : "report"}</p>
                  </div>
                  <span className="shrink-0 font-mono text-[9px] uppercase tracking-wider text-faint">{timeAgo(incident.createdAt)}</span>
                </Link>
              ))}
            </div>
          )}
        </Panel>
      </section>

      {/* Evidence */}
      <section>
        <SectionHead eyebrow="evidence ledger" title="Every read that fed this page" right={<span className="font-mono text-[9px] uppercase tracking-wider text-faint">{evidence.length} entries</span>} />
        <Panel className="mt-4 overflow-hidden">
          <div className="divide-y divide-line">
            {evidence.map((e) => (
              <details key={e.id} className="group">
                <summary className="flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-surface">
                  <SourceBadge source={e.source} />
                  <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-muted">{e.endpoint}</span>
                  {e.stale ? <span className="font-mono text-[8px] uppercase tracking-wider text-amber">stale</span> : null}
                  {e.simulated ? <span className="font-mono text-[8px] uppercase tracking-wider text-amber">sim</span> : null}
                  <span className="font-mono text-[9px] tabular text-faint">{timeAgo(e.fetchedAt)}</span>
                  <span className="hidden font-mono text-[9px] text-faint sm:inline">{e.latencyMs}ms</span>
                  <span className="font-mono text-[9px] text-faint">{e.hash.slice(0, 10)}</span>
                </summary>
                <div className="border-t border-line bg-[#0b0d12] px-4 py-3">
                  <div className="mb-2 flex flex-wrap items-center gap-3 font-mono text-[9px] text-faint">
                    <span>params {JSON.stringify(e.params)}</span>
                    <span className="text-line2">|</span>
                    <span>sha256 {e.hash}</span>
                  </div>
                  <pre className="raw-json max-h-[360px] overflow-auto rounded-md border border-[#1e2328] bg-[#0b0d12] p-3">
                    {JSON.stringify(e.raw, null, 2)}
                  </pre>
                </div>
              </details>
            ))}
          </div>
        </Panel>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
        <p className="font-mono text-[9px] uppercase tracking-wide text-faint">
          snapshot {snapshot?.id ?? "none"} · {prev ? `previous ${timeAgo(prev.fetchedAt)}` : "first scan"}
        </p>
        <p className="font-mono text-[9px] uppercase tracking-wide text-faint">
          {prev ? "delta rules armed" : "baseline — delta rules need a prior snapshot"} · <span className="text-line2">sources labelled</span>
        </p>
      </div>
    </div>
  );
}

function severityToneClass(severity: string): string {
  if (severity === "critical") return "bg-danger";
  if (severity === "high") return "bg-amber";
  if (severity === "medium") return "bg-acid";
  return "bg-mint";
}
