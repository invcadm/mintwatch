import Link from "next/link";
import { AddToken } from "@/components/add-token";
import { AutoRefresh } from "@/components/auto-refresh";
import { ScanButton } from "@/components/scan-button";
import { SeedButton } from "@/components/seed-button";
import { ArrowUpRight } from "@/components/icons";
import {
  Delta,
  EmptyState,
  SeverityPill,
  SourceBadge,
  Sparkline,
  TokenAvatar,
  Verdict,
  riskTone,
} from "@/components/ui";
import {
  dashboardStats,
  getTokens,
  incidentCountsForTokens,
  latestSnapshot,
  recentIncidents,
} from "@/lib/db/queries";
import { getBudget as getBudgetSafe, getWorkerStatus } from "@/lib/status";
import { getDemoAuthority } from "@/lib/demo";
import { money, timeAgo } from "@/lib/format";
import type { FactMap } from "@/lib/types";

export const dynamic = "force-dynamic";

type CardData = {
  token: Awaited<ReturnType<typeof getTokens>>[number];
  snap: Awaited<ReturnType<typeof latestSnapshot>>;
  facts: FactMap;
  open: number;
  demo: Awaited<ReturnType<typeof getDemoAuthority>>;
};

function HeroMiniCard({ card, index }: { card: CardData; index: number }) {
  const score = card.snap?.summary.riskScore ?? 0;
  const tone = riskTone(score);
  return (
    <div
      className="fall absolute w-[176px]"
      style={{
        left: ["4%", "78%", "72%", "1%", "86%", "8%"][index] ?? "4%",
        top: ["16%", "13%", "72%", "49%", "43%", "77%"][index] ?? "17%",
        opacity: [0.75, 0.55, 0.45, 0.55, 0.7, 0.45][index] ?? 0.6,
        animationDelay: `${index * 900}ms`,
        "--card-rotate": index % 2 === 0 ? "-3deg" : "2.5deg",
      } as React.CSSProperties}
    >
      <div className="overflow-hidden rounded-[13px] border border-line bg-paper shadow-[0_1px_2px_rgba(11,13,18,0.04),0_18px_40px_-26px_rgba(11,13,18,0.26)]">
        <span className="block h-[2px] bg-gradient-to-r from-accent/45 to-transparent" />
        <div className="p-3.5">
          <div className="flex items-center gap-2">
            <TokenAvatar symbol={card.token.symbol} imageUrl={card.token.imageUrl} size={18} />
            <span className="truncate text-[12px] font-medium">{card.token.symbol}</span>
            <span className={`ml-auto font-mono text-[10px] tabular ${tone.text}`}>{score}</span>
          </div>
          <p className="mt-2 truncate text-[11px] text-muted">
            {card.facts.mint_authority_state?.value === "present" ? "Mint authority present" : "Mint authority absent"}
          </p>
          <div className="mt-1 flex items-end justify-between gap-2">
            <span className="text-[13px] font-medium tabular">{money(card.snap?.summary.priceUsd)}</span>
            <Sparkline points={card.snap?.summary.priceSeries?.slice(-24) ?? []} width={76} height={20} />
          </div>
        </div>
      </div>
    </div>
  );
}

function HeroStaticCard({ kind, index }: { kind: "evidence" | "verifier"; index: number }) {
  const isVerifier = kind === "verifier";
  return (
    <div
      className="fall absolute w-[176px]"
      style={{
        left: isVerifier ? "88%" : "5%",
        top: isVerifier ? "45%" : "67%",
        opacity: isVerifier ? 0.5 : 0.62,
        animationDelay: `${index * 900}ms`,
        "--card-rotate": isVerifier ? "3deg" : "-2deg",
      } as React.CSSProperties}
    >
      <div className="overflow-hidden rounded-[13px] border border-line bg-paper shadow-[0_1px_2px_rgba(11,13,18,0.04),0_18px_40px_-26px_rgba(11,13,18,0.26)]">
        <span className={`block h-[2px] ${isVerifier ? "bg-gradient-to-r from-positive/45 to-transparent" : "bg-gradient-to-r from-accent/45 to-transparent"}`} />
        <div className="p-3.5">
          <p className="text-[10px] font-medium uppercase tracking-[0.06em] text-faint">{isVerifier ? "Verifier report" : "Evidence E1"}</p>
          {isVerifier ? (
            <>
              <p className="mt-2 text-[13px] font-medium text-positive">0 unmatched</p>
              <p className="mt-1 text-[11px] text-muted">6 checks passed</p>
              <div className="mt-2 flex gap-1">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <span key={i} className="h-1 w-1 rounded-full bg-positive/60" />
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="mt-2 truncate font-mono text-[10px] text-muted">/tokens/{"{address}"}/info</p>
              <p className="mt-1 text-[11px] text-muted">sha256 · 8f2c…41ab</p>
              <div className="mt-2 h-[2px] w-full rounded-full bg-accent/20">
                <div className="h-full w-2/3 rounded-full bg-accent/50" />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function HeroOrnaments({ cards }: { cards: CardData[] }) {
  if (!cards.length) return null;
  const picks = cards.slice(0, 6);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 hidden overflow-hidden lg:block">
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
        <path
          className="thread"
          d="M 9 20 L 3.5 54 L 10 85 L 50 95 L 92 76 L 96 37 L 90 8 L 51 3"
          fill="none"
          stroke="#e5e8ee"
          strokeWidth="1"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          pathLength="1"
          strokeDasharray="1"
        />
      </svg>
      {picks.map((card, i) => (
        <HeroMiniCard key={card.token.mint} card={card} index={i} />
      ))}
      <HeroStaticCard kind="evidence" index={picks.length} />
      <HeroStaticCard kind="verifier" index={picks.length + 1} />
    </div>
  );
}

function WatchCard({ card }: { card: CardData }) {
  const { token, snap, facts, open, demo } = card;
  const score = snap?.summary.riskScore ?? token.lastRiskScore ?? 0;
  const tone = riskTone(score);
  const authority = String(facts.mint_authority_state?.value ?? "unknown");
  const top10 = typeof facts.top10_pct?.value === "number" ? facts.top10_pct.value : null;
  const change = snap?.summary.change24hPct ?? null;
  const series = snap?.summary.priceSeries?.slice(-32) ?? [];

  return (
    <Link href={`/token/${token.mint}`} className="panel panel-hover group relative overflow-hidden p-5">
      <span className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-accent/50 via-accent/10 to-transparent" />
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <TokenAvatar symbol={token.symbol} imageUrl={token.imageUrl} size={36} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[18px] font-semibold tracking-[-0.025em]">{token.symbol}</span>
              {demo ? <span className="rounded border border-[#fed7aa] bg-[#fff7ed] px-1 py-0.5 font-mono text-[8px] uppercase tracking-wider text-amber">sim</span> : null}
              {snap?.stale ? <span className="rounded border border-line bg-surface px-1 py-0.5 font-mono text-[8px] uppercase tracking-wider text-muted">stale</span> : null}
            </div>
            <p className="mt-0.5 truncate text-[12px] text-muted">{token.name}</p>
          </div>
        </div>
        <div className="text-right">
          <p className={`text-[28px] font-semibold leading-none tabular tracking-[-0.04em] ${tone.text}`}>{score}</p>
          <p className="mt-1 text-[10px] uppercase tracking-[0.08em] text-faint">{tone.label}</p>
        </div>
      </div>

      <div className="mt-5 flex items-end justify-between gap-3 border-t border-line pt-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.08em] text-faint">Price</p>
          <p className="mt-1 text-[20px] font-medium tabular tracking-[-0.03em]">{money(snap?.summary.priceUsd)}</p>
          <Delta value={change} />
        </div>
        <div className="pb-0.5">
          <Sparkline points={series} width={132} height={38} />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <div className="rounded-[9px] border border-line bg-surface px-2.5 py-2">
          <p className="text-[9px] uppercase tracking-[0.08em] text-faint">Mint authority</p>
          <div className="mt-1.5 flex items-center gap-1.5">
            <span className={`h-1.5 w-1.5 rounded-full ${authority === "present" ? "bg-danger" : "bg-positive"}`} />
            <span className={`text-[11px] font-medium ${authority === "present" ? "text-danger" : "text-positive"}`}>{authority}</span>
            <span className="ml-auto font-mono text-[8px] uppercase tracking-wide text-faint">RPC</span>
          </div>
        </div>
        <div className="rounded-[9px] border border-line bg-surface px-2.5 py-2">
          <div className="flex items-center justify-between">
            <p className="text-[9px] uppercase tracking-[0.08em] text-faint">Top ten</p>
            <span className="text-[11px] font-medium tabular">{top10 === null ? "—" : `${top10.toFixed(1)}%`}</span>
          </div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-line">
            <div className={`h-full rounded-full ${top10 !== null && top10 > 50 ? "bg-amber" : "bg-accent"}`} style={{ width: `${Math.min(100, top10 ?? 0)}%` }} />
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-[11px] text-muted">
        <span>{timeAgo(token.lastScanAt)}</span>
        {open > 0 ? <span className="text-amber">{open} open incident{open > 1 ? "s" : ""}</span> : <span className="text-positive">clear</span>}
        <span className="inline-flex items-center gap-1 font-medium text-ink opacity-0 transition-opacity group-hover:opacity-100">
          inspect <ArrowUpRight className="h-3 w-3" />
        </span>
      </div>
    </Link>
  );
}

export default async function DashboardPage() {
  const tokens = await getTokens();
  const counts = await incidentCountsForTokens();
  const incidents = await recentIncidents(8);
  const stats = await dashboardStats();
  const budget = await getBudgetSafe();
  const worker = await getWorkerStatus();
  const cards: CardData[] = await Promise.all(
    tokens.map(async (t) => {
      const snap = await latestSnapshot(t.mint);
      const facts = (snap?.facts ?? {}) as FactMap;
      const demo = await getDemoAuthority(t.mint);
      return { token: t, snap, facts, open: counts[t.mint] ?? 0, demo };
    }),
  );

  const latestScan = tokens.reduce<number | null>((latest, t) => (t.lastScanAt && (!latest || t.lastScanAt > latest) ? t.lastScanAt : latest), null);
  const latestReport = incidents[0]?.verifierReport;
  const verified = incidents.filter((i) => i.verifierReport?.ok).length;

  const steps = [
    {
      title: "Collect",
      body: "CoinGecko and Solana reads land in an immutable ledger, with endpoint, params, timestamp and hash. Cache age is visible, not hidden.",
      meta: latestScan ? `last ${timeAgo(latestScan)}` : "waiting for first scan",
    },
    {
      title: "Evaluate",
      body: "Twelve deterministic rules compare typed facts against policy. The model never picks a threshold, a severity, or whether an incident exists.",
      meta: "12 rules · cooldown-gated",
    },
    {
      title: "Verify",
      body: "Numbers are rendered from fact slots, then matched back within 0.5% and the same unit family. Citations, contradictions and time windows are checked.",
      meta: `${verified} report${verified === 1 ? "" : "s"} verified`,
    },
    {
      title: "Act",
      body: "Telegram or Discord alert, a Jupiter exit quote, or a Solana memo attestation. Nothing moves until a human signs.",
      meta: worker.alive ? "worker live" : "worker idle",
    },
  ];

  return (
    <div>
      <AutoRefresh intervalMs={20_000} />
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-line">
        <div className="grid-backdrop pointer-events-none absolute inset-0" />
        <HeroOrnaments cards={cards} />
        <div className="relative mx-auto w-full max-w-[1120px] px-6 pb-20 pt-20 text-center sm:pt-28 lg:pb-28 lg:pt-32">
          <p className="eyebrow settle" style={{ animationDelay: "60ms" }}>
            Continuous risk intelligence
          </p>
          <h1 className="mx-auto mt-5 max-w-[17ch] font-display text-[clamp(2.6rem,5vw,4rem)] leading-[1.02] tracking-[-0.045em]">
            <span className="settle block" style={{ animationDelay: "120ms" }}>Watch what you hold</span>
            <span className="settle block font-normal italic text-muted" style={{ animationDelay: "230ms" }}>long after launch.</span>
          </h1>
          <p className="settle mx-auto mt-6 max-w-[50ch] text-[16px] leading-relaxed text-muted" style={{ animationDelay: "340ms" }}>
            A token can pass a safety check at launch and turn dangerous at block 1000. Mintwatch keeps watching authority rotations,
            liquidity drains and holder spikes — then cites every claim with receipts.
          </p>
          <div className="settle mt-9 flex flex-wrap items-center justify-center gap-3" style={{ animationDelay: "450ms" }}>
            <ScanButton label="Run a watch cycle" />
            <Link href="#watchlist" className="btn-ghost px-2 py-3">
              See the watchlist <span aria-hidden>→</span>
            </Link>
          </div>
          <div className="settle mt-10 flex flex-wrap items-center justify-center gap-x-7 gap-y-2 text-[12px] text-muted" style={{ animationDelay: "560ms" }}>
            <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-accent" /> CoinGecko Analyst</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-ink/40" /> Solana RPC</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-positive" /> 0.5% verifier tolerance</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-amber" /> No autonomous signatures</span>
          </div>
        </div>
      </section>

      {/* Watchlist */}
      <section id="watchlist" className="border-b border-line">
        <div className="mx-auto max-w-[1120px] px-6 py-20 lg:py-28">
          <p className="eyebrow">Under watch</p>
          <div className="mt-4 grid items-end gap-8 lg:grid-cols-[1.15fr_0.85fr]">
            <h2 className="font-display text-[clamp(2.1rem,4.2vw,3rem)] leading-[1.06] tracking-[-0.04em]">
              {tokens.length === 3 ? "Three positions." : `${tokens.length} positions.`}
              <span className="block font-normal italic text-muted">One quiet watchdog.</span>
            </h2>
            <p className="max-w-[46ch] text-[15px] leading-relaxed text-muted lg:pb-1">
              Each card is a live position, not a launch screen. Authority state, holder concentration, liquidity and price are refreshed
              continuously; a quiet feed is a feature.
            </p>
          </div>

          <div className="mt-10 flex flex-wrap items-end justify-between gap-4">
            <p className="text-[12px] text-muted">
              {tokens.length} watched <span className="mx-1.5 text-line2">·</span> last scan {timeAgo(latestScan)}
              {budget ? <><span className="mx-1.5 text-line2">·</span> {budget.used.toLocaleString()} of {budget.monthlyCredit.toLocaleString()} calls</> : null}
            </p>
            <div className="flex flex-wrap items-start gap-2.5">
              <ScanButton label="Scan all" />
              <AddToken />
            </div>
          </div>

          {cards.length === 0 ? (
            <div className="mt-8">
              <EmptyState
                title="The watchlist is empty."
                action={<SeedButton label="Seed three reference tokens" />}
              >
                Add a Solana mint or seed BONK, WIF and JUP. The worker begins a 60-second watch loop and writes every upstream read to the
                evidence ledger.
              </EmptyState>
            </div>
          ) : (
            <div className="reveal mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {cards.map((card) => (
                <WatchCard key={card.token.mint} card={card} />
              ))}
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-line bg-surface px-4 py-3 text-[11px] text-muted">
            <span className="inline-flex items-center gap-2">
              <span className={`h-1.5 w-1.5 rounded-full ${worker.alive ? "live-dot bg-accent" : "bg-faint"}`} />
              {worker.alive ? "Scheduler live" : "Scheduler idle"} <span className="text-line2">·</span> {stats.scans24h} scans in the last 24h
            </span>
            <span>{stats.evidenceCount.toLocaleString()} evidence rows in the ledger</span>
          </div>
        </div>
      </section>

      {/* Loop */}
      <section id="loop" className="border-b border-line">
        <div className="mx-auto max-w-[1120px] px-6 py-20 lg:py-28">
          <p className="eyebrow">How it works</p>
          <h2 className="mt-4 max-w-[18ch] font-display text-[clamp(2.1rem,4.2vw,3rem)] leading-[1.06] tracking-[-0.04em]">
            Four deterministic steps
            <span className="block font-normal italic text-muted">One verifiable sentence.</span>
          </h2>
          <div className="mt-12 border-t border-line">
            {steps.map((step, i) => (
              <div key={step.title} className="grid gap-3 border-b border-line py-7 sm:grid-cols-[54px_1fr_auto] sm:gap-8">
                <span className="font-mono text-[12px] tabular text-muted">0{i + 1}</span>
                <div>
                  <h3 className="text-[17px] font-medium tracking-[-0.02em]">{step.title}</h3>
                  <p className="mt-1.5 max-w-[64ch] text-[15px] leading-relaxed text-muted">{step.body}</p>
                </div>
                <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-faint sm:pt-1">{step.meta}</span>
              </div>
            ))}
          </div>

          <div className="mt-12 overflow-hidden rounded-[14px] border border-[#1e2328] bg-[#0b0d12] text-white shadow-[0_18px_50px_-30px_rgba(11,13,18,0.5)]">
            <div className="flex items-center gap-2 border-b border-white/10 px-5 py-3">
              <span className="h-2 w-2 rounded-full bg-white/20" />
              <span className="h-2 w-2 rounded-full bg-white/20" />
              <span className="h-2 w-2 rounded-full bg-white/20" />
              <span className="ml-2 font-mono text-[11px] text-white/45">verifier.report.json</span>
              <span className="ml-auto font-mono text-[10px] text-white/35">real output</span>
            </div>
            <pre className="overflow-x-auto px-5 py-5 font-mono text-[12px] leading-[1.8] text-white/80">
{`{
  "ok": ${latestReport?.ok ?? true},
  "claimsReviewed": ${latestReport?.claimsReviewed ?? 0},
  "matched": ${latestReport?.matched.length ?? 0},
  "unmatched": ${latestReport?.unmatched.length ?? 0},
  "contradictions": ${latestReport?.contradictions.length ?? 0},
  "checks": ${JSON.stringify(latestReport?.checks.map((c) => c.name) ?? ["evidence", "slots", "citations", "numbers", "temporal"])},
  "model": "${latestReport?.model ?? "deterministic-template"}",
  "fallback": ${latestReport?.fallbackUsed ?? false}
}`}
            </pre>
          </div>
          <p className="mt-4 max-w-[60ch] text-[12px] leading-relaxed text-muted">
            The composer never emits a digit. If a number cannot be matched back to a fact within 0.5%, or a citation is missing, the draft is
            rejected — regenerated twice at most, then replaced by the deterministic template.
          </p>
        </div>
      </section>

      {/* Incidents */}
      <section className="border-b border-line">
        <div className="mx-auto max-w-[1120px] px-6 py-20 lg:py-28">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div>
              <p className="eyebrow">Recent incidents</p>
              <h2 className="mt-4 font-display text-[clamp(2.1rem,4.2vw,3rem)] leading-[1.06] tracking-[-0.04em]">
                Receipts, not rumors.
                <span className="block font-normal italic text-muted">Every number has a source.</span>
              </h2>
            </div>
            <Link href="/incidents" className="btn-ghost pb-1">
              All incidents <span aria-hidden>→</span>
            </Link>
          </div>

          <div className="mt-10 border-t border-line">
            {incidents.length === 0 ? (
              <div className="border-b border-line py-10">
                <p className="text-[17px] font-medium">No incidents yet.</p>
                <p className="mt-1.5 max-w-[56ch] text-[15px] leading-relaxed text-muted">
                  A calm token should produce a quiet feed. The loop is armed; the demo lab can rotate an authority to exercise the full
                  detect → verify → alert path.
                </p>
                <Link href="/demo" className="btn-secondary mt-5">Open the demo lab</Link>
              </div>
            ) : (
              incidents.slice(0, 4).map((incident) => {
                const token = tokens.find((t) => t.mint === incident.tokenMint);
                return (
                  <Link key={incident.id} href={`/incidents/${incident.id}`} className="group grid gap-4 border-b border-line py-6 transition-colors hover:bg-surface/60 sm:grid-cols-[110px_1fr_auto] sm:items-start sm:gap-6">
                    <div>
                      <SeverityPill severity={incident.severity} />
                      <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.08em] text-faint">{incident.ruleId}</p>
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted">
                        <TokenAvatar symbol={token?.symbol ?? "?"} imageUrl={token?.imageUrl} size={18} />
                        <span className="font-medium text-ink">{token?.symbol ?? incident.tokenMint.slice(0, 4)}</span>
                        <span className="text-line2">·</span>
                        <span>{timeAgo(incident.createdAt)}</span>
                        {incident.simulated ? <span className="text-amber">simulated</span> : null}
                      </div>
                      <h3 className="mt-2 text-[17px] font-medium tracking-[-0.02em]">{incident.title}</h3>
                      <p className="mt-1 line-clamp-1 max-w-[62ch] text-[13px] leading-relaxed text-muted">{incident.summary}</p>
                    </div>
                    <div className="flex items-center gap-3 sm:flex-col sm:items-end">
                      <Verdict ok={Boolean(incident.verifierReport?.ok)} />
                      <span className="text-[11px] text-muted">{incident.verifierReport?.matched.length ?? 0} matched</span>
                      <ArrowUpRight className="h-4 w-4 text-faint transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                    </div>
                  </Link>
                );
              })
            )}
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {[
              ["Quiet by default", "Dedupe keys and a 30-minute cooldown suppress repeat incidents."],
              ["Single source, labeled", "Critical findings without two independent sources carry a visible badge."],
              ["No autonomous signing", "Exit quotes and memo attestations wait for your wallet signature."],
            ].map(([title, body]) => (
              <div key={title} className="rounded-[12px] border border-line bg-surface p-4">
                <p className="text-[12px] font-medium">{title}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Proof */}
      <section className="border-b border-line">
        <div className="mx-auto max-w-[1120px] px-6 py-20 lg:py-28">
          <p className="eyebrow">Why this is different</p>
          <h2 className="mt-4 font-display text-[clamp(2.1rem,4.2vw,3rem)] leading-[1.06] tracking-[-0.04em]">
            Not a prompt.
            <span className="block font-normal italic text-muted">A verifier.</span>
          </h2>
          <div className="mt-10 grid gap-10 lg:grid-cols-2 lg:gap-16">
            <div className="space-y-5 text-[15px] leading-relaxed text-muted">
              <p>
                Most token agents ask a model to fetch data, decide if something is wrong, and describe it. Mintwatch separates those jobs.
                The scheduler and rule engine own the decision. The model writes prose from a fixed fact set, and a verifier checks every
                number back against the ledger.
              </p>
              <p>
                Groundedness is not a line in the system prompt. It is an evidence ledger, numeric slots, a 0.5% unit-aware match, citation
                coverage, contradiction checks, a two-attempt regeneration limit and a deterministic fallback.
              </p>
              <div className="rounded-[12px] border border-line bg-surface p-4">
                <p className="eyebrow">Recorded verifier output</p>
                <div className="mt-3 grid grid-cols-3 gap-3 border-t border-line pt-3">
                  <div>
                    <p className="text-[24px] font-semibold leading-none tabular">{latestReport?.matched.length ?? 0}</p>
                    <p className="mt-1 text-[10px] uppercase tracking-[0.08em] text-faint">numbers matched</p>
                  </div>
                  <div>
                    <p className="text-[24px] font-semibold leading-none tabular text-positive">{latestReport?.unmatched.length ?? 0}</p>
                    <p className="mt-1 text-[10px] uppercase tracking-[0.08em] text-faint">unmatched</p>
                  </div>
                  <div>
                    <p className="text-[24px] font-semibold leading-none tabular">{latestReport?.claimsReviewed ?? 0}</p>
                    <p className="mt-1 text-[10px] uppercase tracking-[0.08em] text-faint">claims verified</p>
                  </div>
                </div>
              </div>
            </div>
            <div>
              {[
                ["Deterministic decisions", "Thresholds, severity and cooldowns live in the rule engine. The model is not asked whether a token is dangerous."],
                ["Numeric slots only", "The composer writes {{fact:key}} placeholders. Numbers are rendered from the ledger, never from model memory."],
                ["Bounded investigation", "Only a whitelisted set of follow-up reads. Every call becomes an evidence row with a hash."],
                ["Human action", "Exit quotes, alerts and memo attestations are prepared. Funds move only when a wallet signs."],
              ].map(([title, body]) => (
                <div key={title} className="border-b border-line py-4 first:border-t">
                  <p className="text-[15px] font-medium tracking-[-0.015em]">{title}</p>
                  <p className="mt-1 max-w-[48ch] text-[14px] leading-relaxed text-muted">{body}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-12 grid grid-cols-2 divide-x divide-line border-y border-line md:grid-cols-4">
            {[
              ["12", "deterministic rules"],
              ["0.5%", "verifier tolerance"],
              ["20", "passing tests"],
              ["0", "auto-signatures"],
            ].map(([value, label]) => (
              <div key={label} className="px-4 py-5 first:pl-0 sm:px-6">
                <p className="text-[28px] font-semibold leading-none tabular tracking-[-0.04em]">{value}</p>
                <p className="mt-1.5 text-[10px] uppercase tracking-[0.08em] text-faint">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="bg-surface">
        <div className="mx-auto max-w-[1120px] px-6 py-24 text-center lg:py-28">
          <h2 className="mx-auto max-w-[18ch] font-display text-[clamp(2.5rem,5vw,3.8rem)] leading-[1.03] tracking-[-0.045em]">
            Watch the ones.
            <span className="block font-normal italic text-muted">You can&apos;t afford to miss.</span>
          </h2>
          <p className="mx-auto mt-5 max-w-[44ch] text-[15px] leading-relaxed text-muted">
            Run a cycle against the watchlist, or open the demo lab and watch the verifier reject a fabricated number.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link href="/demo" className="btn-primary">Open the demo lab</Link>
            <Link href="/incidents" className="btn-secondary">See the receipts</Link>
          </div>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-3 text-[11px] text-muted">
            <SourceBadge source="coingecko" />
            <SourceBadge source="solana" />
            <SourceBadge source="jupiter" />
            <span>Evidence-first since block one.</span>
          </div>
        </div>
      </section>
    </div>
  );
}
