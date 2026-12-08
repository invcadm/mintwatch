"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { VerifierReport } from "@/lib/types";

type TokenOption = { mint: string; symbol: string; name: string };
type Authority = { present: boolean; address: string | null; createdAt: number };
type EnvStatus = {
  coingecko: string;
  rpc: string;
  jupiterKey: boolean;
  telegram: boolean;
  discord: boolean;
  llm: string;
  llmConfigured: boolean;
  demoMode: boolean;
  appUrl: string;
  nodeEnv: string;
};

type DemoResponse = {
  ok?: boolean;
  error?: string;
  state?: Authority;
  authorities?: Record<string, Authority>;
  result?: { incidents?: { id: string; title: string; severity: string }[]; riskScore?: number; ok?: boolean; error?: string };
  challenge?: { claim: string; report: VerifierReport; evidenceCount: number; tokenMint: string | null };
  cleared?: { incidents: number; snapshots: number; evidence: number };
};

export function DemoLab({
  tokens,
  authorities,
  env,
}: {
  tokens: TokenOption[];
  authorities: Record<string, Authority>;
  env: EnvStatus;
}) {
  const router = useRouter();
  const [mint, setMint] = useState(tokens[0]?.mint ?? "");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<DemoResponse["challenge"] | null>(null);
  const [created, setCreated] = useState<{ id: string; title: string; severity: string }[]>([]);

  async function call(action: string, extra: Record<string, unknown> = {}) {
    setBusy(action);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/demo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, mint, ...extra }),
      });
      const data = (await res.json()) as DemoResponse;
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Demo action failed");
      return data;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function rotate() {
    const data = await call("rotate", { address: address.trim() || undefined });
    if (!data) return;
    const incidents = data.result?.incidents ?? [];
    setCreated(incidents);
    setMessage(
      incidents.length
        ? `Scan complete — ${incidents.length} incident${incidents.length > 1 ? "s" : ""} created.`
        : "Scan complete — the detector stayed quiet. Check the cooldown or clear the simulation and retry.",
    );
    setAddress("");
    router.refresh();
  }

  async function clear(mintToClear = mint) {
    const data = await call("clear", { mint: mintToClear });
    if (!data) return;
    setCreated([]);
    setMessage("Simulated authority cleared. The next scan reads real chain state.");
    router.refresh();
  }

  async function reset() {
    if (!window.confirm("Reset deletes stored incidents, snapshots and evidence, then rescans. Continue?")) return;
    const data = await call("reset");
    if (!data) return;
    setCreated([]);
    setChallenge(null);
    setMessage(`Cleared ${data.cleared?.incidents ?? 0} incidents, ${data.cleared?.snapshots ?? 0} snapshots, ${data.cleared?.evidence ?? 0} evidence rows. Rescan complete.`);
    router.refresh();
  }

  async function runChallenge() {
    const data = await call("challenge");
    if (!data?.challenge) return;
    setChallenge(data.challenge);
    setMessage(data.challenge.report.ok ? "Unexpected: fabricated draft passed. Investigate." : "Fabricated draft rejected. That is the point.");
    router.refresh();
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
      <div className="space-y-5">
        <section className="panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
            <div>
              <p className="text-[13px] font-medium text-amber">Simulated event</p>
              <h2 className="mt-1.5 font-display text-[25px] text-ink">Rotate a mint authority</h2>
            </div>
            <span className="rounded-full border border-[#fed7aa] bg-[#fff7ed] px-2.5 py-1 text-[10px] uppercase tracking-[0.06em] text-amber">labelled sim everywhere</span>
          </div>
          <div className="space-y-4 p-5">
            <p className="text-[13px] leading-relaxed text-muted">
              Pick a watched token and inject a simulated authority state. The collector still reads CoinGecko live; the authority read is
              overridden, stored as a separate <span className="font-mono text-amber">demo://</span> evidence row, and flagged SIM. The rule engine and
              verifier then run exactly as they would in production.
            </p>
            <div className="grid gap-3 sm:grid-cols-[1fr_1.2fr]">
              <label className="block">
                <span className="text-[11px] font-medium text-muted">Token</span>
                <select
                  value={mint}
                  onChange={(e) => setMint(e.target.value)}
                  className="mt-1.5 w-full rounded-[8px] border border-line bg-paper px-2.5 py-2.5 text-[12px] text-ink focus:border-accent focus:outline-none"
                >
                  {tokens.map((t) => (
                    <option key={t.mint} value={t.mint}>
                      {t.symbol.replace("$", "")} — {t.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-[11px] font-medium text-muted">New authority (optional)</span>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="auto-generate a base58 address"
                  spellCheck={false}
                  className="mt-1.5 w-full rounded-[8px] border border-line bg-paper px-2.5 py-2.5 font-mono text-[11px] text-ink placeholder:text-faint focus:border-accent focus:outline-none"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={rotate}
                disabled={busy !== null || !env.demoMode}
                className="btn-primary"
              >
                {busy === "rotate" ? "Injecting + scanning…" : "Rotate authority"}
              </button>
              <button
                type="button"
                onClick={() => clear()}
                disabled={busy !== null || !env.demoMode}
                className="btn-secondary"
              >
                {busy === "clear" ? "Clearing…" : "Clear simulation"}
              </button>
              <button
                type="button"
                onClick={reset}
                disabled={busy !== null || !env.demoMode}
                className="btn-secondary ml-auto text-danger"
              >
                {busy === "reset" ? "Resetting…" : "Reset + rescan"}
              </button>
            </div>
            {Object.keys(authorities).length ? (
              <div className="rounded-[10px] border border-[#fed7aa] bg-[#fff7ed] p-3">
                <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-amber">Active simulations</p>
                <div className="mt-2 space-y-1.5">
                  {Object.entries(authorities).map(([key, value]) => {
                    const token = tokens.find((t) => t.mint === key);
                    return (
                      <div key={key} className="flex items-center gap-2">
                        <span className="text-[11px] font-medium text-muted">{token?.symbol.replace("$", "") ?? key.slice(0, 4)}</span>
                        <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-faint">{value.address ?? "none"}</span>
                        <button type="button" onClick={() => clear(key)} className="text-[10px] text-amber hover:underline">clear</button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
            {message ? <p className="text-[12px] leading-relaxed text-positive">{message}</p> : null}
            {error ? <p className="text-[12px] leading-relaxed text-danger">{error}</p> : null}
            {created.length ? (
              <div className="space-y-1.5 rounded-[10px] border border-[#c9d6ff] bg-accent-bg p-3">
                <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-accent-ink">New incidents</p>
                {created.map((incident) => (
                  <Link key={incident.id} href={`/incidents/${incident.id}`} className="flex items-center justify-between gap-3 rounded-[8px] border border-[#c9d6ff] bg-paper px-2.5 py-1.5 hover:border-accent/40">
                    <span className="truncate text-[11px] text-muted">{incident.title}</span>
                    <span className="shrink-0 text-[10px] font-medium text-accent">open →</span>
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
        </section>

        <section className="panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
            <div>
              <p className="text-[13px] font-medium text-danger">Adversarial check</p>
              <h2 className="mt-1.5 font-display text-[25px] text-ink">Challenge the verifier</h2>
            </div>
            <span className="text-[10px] uppercase tracking-[0.06em] text-faint">fabricated draft → must fail</span>
          </div>
          <div className="p-5">
            <p className="text-[13px] leading-relaxed text-muted">
              Injects a draft claiming the deployer withdrew <span className="font-mono text-danger">$12.4M</span> in the last hour. The verifier
              checks the number against the current fact ledger, checks the time window, and rejects it.
            </p>
            <button
              type="button"
              onClick={runChallenge}
              disabled={busy !== null || !tokens.length}
              className="mt-4 rounded-[10px] border border-[#fecdca] bg-[#fef3f2] px-4 py-2.5 text-[12px] font-medium text-danger transition-colors hover:bg-[#fee4e2] disabled:opacity-40"
            >
              {busy === "challenge" ? "Verifying…" : "Inject fabricated draft"}
            </button>

            {challenge ? (
              <div className="mt-4 rounded-[12px] border border-line bg-surface p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.06em] ${challenge.report.ok ? "border-[#fecdca] text-danger" : "border-[#c7e8da] bg-positive-bg text-positive"}`}>
                    {challenge.report.ok ? "unexpected pass" : "rejected"}
                  </span>
                  <span className="text-[10px] uppercase tracking-[0.06em] text-faint">{challenge.evidenceCount} evidence rows checked</span>
                </div>
                <p className="mt-3 text-[17px] italic text-muted">“{challenge.claim}”</p>
                <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3">
                  <div>
                    <p className="text-[22px] font-semibold tabular text-positive">{challenge.report.matched.length}</p>
                    <p className="text-[9px] uppercase tracking-[0.06em] text-faint">matched</p>
                  </div>
                  <div>
                    <p className="text-[22px] font-semibold tabular text-danger">{challenge.report.unmatched.filter((u) => u.token).length}</p>
                    <p className="text-[9px] uppercase tracking-[0.06em] text-faint">unmatched</p>
                  </div>
                  <div>
                    <p className="text-[22px] font-semibold tabular text-ink">{challenge.report.checks.filter((c) => c.pass).length}/{challenge.report.checks.length}</p>
                    <p className="text-[9px] uppercase tracking-[0.06em] text-faint">checks pass</p>
                  </div>
                </div>
                <div className="mt-3 space-y-1.5">
                  {challenge.report.checks.map((check) => (
                    <div key={check.name} className="flex items-start gap-2">
                      <span className={`mt-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border text-[9px] ${check.pass ? "border-[#c7e8da] text-positive" : "border-[#fecdca] text-danger"}`}>
                        {check.pass ? "✓" : "×"}
                      </span>
                      <p className="text-[11px] leading-relaxed text-muted">
                        <span className={check.pass ? "text-ink" : "text-danger"}>{check.name}:</span> {check.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </section>

        <section className="panel p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="eyebrow">What this exercises</p>
              <h2 className="mt-1.5 font-display text-[23px] text-ink">The whole reliability path</h2>
            </div>
            <span className="rounded-full border border-[#c9d6ff] bg-accent-bg px-2 py-1 text-[10px] font-medium uppercase tracking-[0.06em] text-accent-ink">real pipeline</span>
          </div>
          <div className="mt-4 grid gap-4 border-t border-line pt-4 sm:grid-cols-3">
            {[
              ["Rule engine", "Reads the injected authority state against the previous snapshot. No model in the decision."],
              ["Investigator", "Re-reads mint state and CoinGecko info; every call becomes evidence with a hash."],
              ["Verifier", "Renders slots, matches numbers, checks citations and time windows before persistence."],
            ].map(([title, body]) => (
              <div key={title}>
                <p className="text-[12px] font-medium text-ink">{title}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted">{body}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="space-y-5">
        <section className="panel p-5">
          <div className="flex items-center justify-between">
            <p className="eyebrow">Environment</p>
            <span className={`text-[10px] uppercase tracking-[0.06em] ${env.demoMode ? "text-amber" : "text-faint"}`}>{env.demoMode ? "demo enabled" : "demo locked"}</span>
          </div>
          <div className="mt-3 divide-y divide-line">
            {[
              ["CoinGecko", env.coingecko, env.coingecko === "live"],
              ["Solana RPC", env.rpc, true],
              ["Composer", env.llm, env.llmConfigured],
              ["Jupiter key", env.jupiterKey ? "configured" : "keyless quote", env.jupiterKey],
              ["Telegram", env.telegram ? "configured" : "not configured", env.telegram],
              ["Discord", env.discord ? "configured" : "not configured", env.discord],
              ["Runtime", env.nodeEnv, true],
            ].map(([label, value, ok]) => (
              <div key={String(label)} className="flex items-center justify-between gap-3 py-2.5">
                <span className="text-[11px] text-muted">{label}</span>
                <span className={`max-w-[190px] truncate text-[11px] font-medium ${ok ? "text-positive" : "text-muted"}`}>{value}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 border-t border-line pt-3 text-[10px] leading-relaxed text-muted">
            Without an LLM key the deterministic composer runs. The verifier is identical for both paths — it is the boundary, not a fallback.
          </p>
        </section>

        <section className="panel p-5">
          <p className="eyebrow">Three-minute demo</p>
          <ol className="mt-3 space-y-3">
            {[
              ["0:00", "Open the overview. Three positions, one risk score each, source badges on every authority row."],
              ["0:35", "Open a healthy token. CoinGecko and RPC agree; the evidence ledger is one click deep."],
              ["0:55", "Return here, rotate a mint authority, watch the incident appear within one scan."],
              ["1:25", "Open the incident. Every sentence has [E#] chips; click through to raw JSON and hashes."],
              ["1:55", "Challenge the verifier with $12.4M. Show the unmatched number and the checks."],
              ["2:15", "Prepare exit. Show the Jupiter quote; connect Phantom for an unsigned transaction."],
              ["2:35", "Send the alert (if Telegram is configured) and close on the loop."],
            ].map(([time, text]) => (
              <li key={time} className="flex gap-3">
                <span className="shrink-0 font-mono text-[10px] tabular text-accent">{time}</span>
                <span className="text-[11px] leading-relaxed text-muted">{text}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="overflow-hidden rounded-[12px] border border-[#1e2328] bg-[#0b0d12] p-4 text-white">
          <p className="text-[10px] uppercase tracking-[0.08em] text-white/40">Terminal alternative</p>
          <pre className="mt-2.5 overflow-x-auto font-mono text-[11px] leading-relaxed text-white/75">
{`npm run demo:simulate -- rotate
npm run demo:simulate -- clear`}
          </pre>
          <p className="mt-2.5 border-t border-white/10 pt-2.5 text-[10px] leading-relaxed text-white/45">
            Real devnet rotation: <span className="font-mono text-white/70">npm run demo:rotate-authority</span>. The lab simulation exists so the
            demo never depends on a faucet.
          </p>
        </section>
      </div>
    </div>
  );
}
