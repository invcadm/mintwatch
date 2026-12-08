import Link from "next/link";
import { Panel } from "@/components/ui";
import { auditStats, recentAudit } from "@/lib/db/queries";
import { getBudget, getWorkerStatus } from "@/lib/status";
import { timeAgo, timeUtc } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Audit log" };

const KIND_TONE: Record<string, string> = {
  tool: "text-accent",
  llm: "text-[#6d4aff]",
  action: "text-amber",
  scan: "text-[#0b7ea8]",
  worker: "text-faint",
  system: "text-muted",
};

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ kind?: string; status?: string }> }) {
  const params = await searchParams;
  const rows = await recentAudit(180);
  const stats = await auditStats();
  const budget = await getBudget();
  const worker = await getWorkerStatus();
  const filtered = rows.filter((r) => (!params.kind || r.kind === params.kind) && (!params.status || r.status === params.status));
  const kinds = [...new Set(rows.map((r) => r.kind))];

  return (
    <div className="mx-auto max-w-[1120px] space-y-8 px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="max-w-[760px]">
          <p className="eyebrow">Audit log</p>
          <h1 className="mt-4 font-display text-[clamp(2.4rem,5vw,3.6rem)] leading-[1.03] tracking-[-0.045em]">
            Every call, on the record.
            <span className="block font-normal italic text-muted">Trust is a paper trail.</span>
          </h1>
          <p className="mt-5 max-w-[56ch] text-[15px] leading-relaxed text-muted">
            Tool reads, cache ages, LLM attempts, verifier rejections and human actions are written before they are trusted. This is the
            watchdog&apos;s own paper trail.
          </p>
        </div>
        <div className="rounded-[12px] border border-line bg-surface px-4 py-3">
          <p className="text-[10px] uppercase tracking-[0.08em] text-faint">Worker</p>
          <p className={`mt-1 text-[13px] font-medium ${worker.alive ? "text-positive" : "text-amber"}`}>
            {worker.alive ? "Heartbeat ok" : "Idle / starting"}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">{worker.heartbeat ? timeAgo(worker.heartbeat) : "no heartbeat yet"}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 divide-x divide-line border-y border-line md:grid-cols-4">
        {[
          ["tool calls (24h)", stats.calls.toLocaleString(), "all audited operations"],
          ["errors (24h)", stats.errors.toLocaleString(), "retried, degraded or rejected"],
          ["avg latency", `${stats.avgLatency}ms`, "tool round-trip"],
          ["credits used", budget ? budget.used.toLocaleString() : "—", budget ? `of ${budget.monthlyCredit.toLocaleString()} / mo` : "fixture mode"],
        ].map(([label, value, sub], i) => (
          <div key={label} className={`px-4 py-5 ${i === 0 ? "pl-0" : ""}`}>
            <p className="text-[10px] uppercase tracking-[0.08em] text-faint">{label}</p>
            <p className="mt-1.5 text-[28px] font-semibold leading-none tabular tracking-[-0.04em]">{value}</p>
            <p className="mt-1.5 text-[10px] text-muted">{sub}</p>
          </div>
        ))}
      </div>

      {budget ? (
        <Panel className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-medium text-muted">CoinGecko Analyst budget <span className="text-faint">· {budget.plan}</span></p>
            <p className="font-mono text-[10px] text-accent">{budget.limitPerMinute} rpm</p>
          </div>
          <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-line">
            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(2, Math.min(100, (budget.used / budget.monthlyCredit) * 100))}%` }} />
          </div>
          <div className="mt-2 flex justify-between text-[10px] text-muted">
            <span>{budget.used.toLocaleString()} calls this month</span>
            <span>{budget.remaining.toLocaleString()} remaining</span>
          </div>
        </Panel>
      ) : null}

      <div className="flex flex-wrap items-center gap-1.5 border-b border-line pb-3">
        <Link href="/audit" className={`rounded-full px-3 py-1.5 text-[12px] transition-colors ${!params.kind && !params.status ? "bg-accent-bg text-accent-ink" : "text-muted hover:text-ink"}`}>All</Link>
        {kinds.map((kind) => (
          <Link key={kind} href={`/audit?kind=${kind}`} className={`rounded-full px-3 py-1.5 text-[12px] capitalize transition-colors ${params.kind === kind ? "bg-accent-bg text-accent-ink" : "text-muted hover:text-ink"}`}>
            {kind === "llm" ? "LLM" : kind}
          </Link>
        ))}
        <Link href="/audit?status=error" className={`ml-auto rounded-full px-3 py-1.5 text-[12px] transition-colors ${params.status === "error" ? "bg-[#fef3f2] text-danger" : "text-muted hover:text-danger"}`}>
          Errors only
        </Link>
      </div>

      <Panel className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] border-collapse text-left">
            <thead>
              <tr className="border-b border-line bg-surface">
                {["time", "kind", "tool", "endpoint", "token", "status", "latency", "credits"].map((h) => (
                  <th key={h} className="px-3 py-2.5 text-[10px] uppercase tracking-[0.06em] text-faint">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => (
                <tr key={row.id} className="border-b border-line/70 align-top last:border-0 hover:bg-surface/70">
                  <td className="whitespace-nowrap px-3 py-2.5 text-[10px] tabular text-faint">
                    <span title={timeUtc(row.ts)}>{timeAgo(row.ts)}</span>
                  </td>
                  <td className={`px-3 py-2.5 text-[10px] font-medium capitalize ${KIND_TONE[row.kind] ?? "text-muted"}`}>{row.kind}</td>
                  <td className="px-3 py-2.5 text-[11px] text-muted">{row.tool ?? "—"}</td>
                  <td className="max-w-[280px] px-3 py-2.5">
                    <details>
                      <summary className="truncate text-[11px] text-muted hover:text-ink">{row.endpoint ?? "—"}</summary>
                      <pre className="raw-json mt-1 max-h-40 overflow-auto rounded border border-[#1e2328] bg-[#0b0d12] p-2">{JSON.stringify(row.detail ?? {}, null, 2)}</pre>
                    </details>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[9px] text-faint">{row.tokenMint ? `${row.tokenMint.slice(0, 4)}…${row.tokenMint.slice(-4)}` : "—"}</td>
                  <td className="px-3 py-2.5">
                    <span className={`text-[10px] font-medium capitalize ${row.status === "ok" ? "text-positive" : row.status === "skipped" ? "text-faint" : "text-amber"}`}>{row.status}</span>
                  </td>
                  <td className="px-3 py-2.5 text-[10px] tabular text-faint">{row.latencyMs === null ? "—" : `${row.latencyMs}ms`}</td>
                  <td className="px-3 py-2.5 text-[10px] tabular text-faint">{row.credits ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="font-mono text-[9px] uppercase tracking-wider text-faint">no rows</p>
            <p className="mt-2 text-[12px] text-muted">Run a watch cycle to populate the audit ledger.</p>
          </div>
        ) : null}
      </Panel>

      <p className="text-[11px] leading-relaxed text-muted">
        Detail payloads include cache age, hashes, verifier issues and prompt hashes. Expand a row to inspect the JSON. No API keys are ever written to this table.
      </p>
    </div>
  );
}
