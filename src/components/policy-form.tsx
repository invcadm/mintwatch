"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Policy } from "@/lib/policy";
import { RULES } from "@/lib/rules";

function Num({
  label,
  value,
  onChange,
  suffix,
  hint,
  step = 1,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  suffix?: string;
  hint?: string;
  step?: number;
}) {
  return (
    <label className="block">
      <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-faint">{label}</span>
      <span className="mt-1.5 flex items-center rounded-[8px] border border-line bg-paper px-2.5 transition-colors focus-within:border-accent">
        <input
          type="number"
          value={Number.isFinite(value) ? value : 0}
          step={step}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-full bg-transparent py-2 text-[13px] tabular text-ink focus:outline-none"
        />
        {suffix ? <span className="pl-1 font-mono text-[9px] uppercase text-faint">{suffix}</span> : null}
      </span>
      {hint ? <span className="mt-1 block text-[10px] leading-relaxed text-faint">{hint}</span> : null}
    </label>
  );
}

function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex w-full items-start justify-between gap-4 rounded-[8px] border border-line bg-surface px-3 py-2.5 text-left transition-colors hover:border-line2"
    >
      <span>
        <span className="block text-[12px] text-ink">{label}</span>
        {description ? <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">{description}</span> : null}
      </span>
      <span
        className={`mt-0.5 flex h-4 w-7 shrink-0 items-center rounded-full border px-0.5 transition-colors ${
          checked ? "border-accent/40 bg-accent-bg" : "border-line2 bg-paper"
        }`}
      >
        <span className={`h-2.5 w-2.5 rounded-full transition-transform ${checked ? "translate-x-3 bg-accent" : "translate-x-0 bg-faint"}`} />
      </span>
    </button>
  );
}

export function PolicyForm({ initial, tokens }: { initial: Policy; tokens: { mint: string; symbol: string }[] }) {
  const router = useRouter();
  const [policy, setPolicy] = useState<Policy>(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const setThreshold = (key: keyof Policy["thresholds"], value: number) =>
    setPolicy((p) => ({ ...p, thresholds: { ...p.thresholds, [key]: value } }));

  async function save() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/policy", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(policy),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Could not save policy");
      setMessage("Policy saved. The next scan uses these thresholds.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="panel p-5 lg:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Thresholds</p>
            <h2 className="mt-1.5 font-display text-[24px] text-ink">What counts as dangerous</h2>
          </div>
          <p className="max-w-sm text-right text-[11px] leading-relaxed text-muted">
            Rules read these values only. The model never sets a threshold and never fetches data.
          </p>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 md:grid-cols-3 xl:grid-cols-5">
          <Num label="Top-10 ceiling" value={policy.thresholds.top10Pct} onChange={(n) => setThreshold("top10Pct", n)} suffix="%" />
          <Num label="Largest holder" value={policy.thresholds.top1Pct} onChange={(n) => setThreshold("top1Pct", n)} suffix="%" />
          <Num label="Liquidity floor" value={policy.thresholds.minLiquidityUsd} onChange={(n) => setThreshold("minLiquidityUsd", n)} suffix="usd" step={1000} />
          <Num label="GT score floor" value={policy.thresholds.minGtScore} onChange={(n) => setThreshold("minGtScore", n)} suffix="score" />
          <Num label="Dev holding" value={policy.thresholds.devHoldingPct} onChange={(n) => setThreshold("devHoldingPct", n)} suffix="%" />
          <Num label="1h price crash" value={policy.thresholds.priceCrash1hPct} onChange={(n) => setThreshold("priceCrash1hPct", n)} suffix="%" hint="Use a negative number." />
          <Num label="24h price crash" value={policy.thresholds.priceCrash24hPct} onChange={(n) => setThreshold("priceCrash24hPct", n)} suffix="%" />
          <Num label="Liquidity drain" value={policy.thresholds.liquidityDrain24hPct} onChange={(n) => setThreshold("liquidityDrain24hPct", n)} suffix="%" />
          <Num label="Holder spike" value={policy.thresholds.holderSpikePct} onChange={(n) => setThreshold("holderSpikePct", n)} suffix="pp" />
          <Num label="CEX/DEX spread" value={policy.thresholds.cexDexSpreadPct} onChange={(n) => setThreshold("cexDexSpreadPct", n)} suffix="%" />
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        <section className="panel p-5 lg:p-6">
          <p className="eyebrow">Cadence</p>
          <h2 className="mt-1.5 font-display text-[24px] text-ink">How often it looks</h2>
          <div className="mt-5 grid grid-cols-2 gap-4">
            <Num label="Scan interval" value={policy.scanIntervalSeconds} onChange={(n) => setPolicy((p) => ({ ...p, scanIntervalSeconds: n }))} suffix="sec" step={5} />
            <Num label="Incident cooldown" value={policy.cooldownMinutes} onChange={(n) => setPolicy((p) => ({ ...p, cooldownMinutes: n }))} suffix="min" />
            <Num label="Stale after" value={policy.staleAfterSeconds} onChange={(n) => setPolicy((p) => ({ ...p, staleAfterSeconds: n }))} suffix="sec" />
            <Num label="Exit quote size" value={policy.exitQuoteUsd} onChange={(n) => setPolicy((p) => ({ ...p, exitQuoteUsd: n }))} suffix="usd" step={100} />
          </div>
          <div className="mt-4 space-y-2">
            <Toggle
              label="Telegram alerts"
              description="Requires TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID."
              checked={policy.channels.telegram}
              onChange={(v) => setPolicy((p) => ({ ...p, channels: { ...p.channels, telegram: v } }))}
            />
            <Toggle
              label="Discord alerts"
              description="Requires DISCORD_WEBHOOK_URL."
              checked={policy.channels.discord}
              onChange={(v) => setPolicy((p) => ({ ...p, channels: { ...p.channels, discord: v } }))}
            />
            <Toggle
              label="Auto-prepare exit quote"
              description="Still never signs. Attaches a Jupiter quote to new incidents."
              checked={policy.autoPrepareExit}
              onChange={(v) => setPolicy((p) => ({ ...p, autoPrepareExit: v }))}
            />
          </div>

          <div className="mt-5 border-t border-line pt-4">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">per-token cooldown</p>
              <span className="font-mono text-[8px] uppercase tracking-wider text-faint">minutes</span>
            </div>
            <div className="mt-2.5 space-y-2">
              {tokens.map((token) => {
                const override = policy.tokenOverrides[token.mint];
                return (
                  <div key={token.mint} className="flex items-center gap-2">
                    <span className="w-14 font-mono text-[10px] uppercase text-muted">{token.symbol}</span>
                    <div className="flex flex-1 items-center rounded-md border border-line bg-paper px-2">
                      <input
                        type="number"
                        min={1}
                        value={override?.cooldownMinutes ?? policy.cooldownMinutes}
                        onChange={(e) => {
                          const value = Number(e.target.value);
                          setPolicy((p) => ({
                            ...p,
                            tokenOverrides: {
                              ...p.tokenOverrides,
                              [token.mint]: { ...(p.tokenOverrides[token.mint] ?? {}), cooldownMinutes: value },
                            },
                          }));
                        }}
                        className="w-full bg-transparent py-1.5 text-[12px] tabular text-ink focus:outline-none"
                      />
                    </div>
                    {override?.cooldownMinutes ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPolicy((p) => {
                            const next = { ...p.tokenOverrides };
                            delete next[token.mint];
                            return { ...p, tokenOverrides: next };
                          })
                        }
                        className="font-mono text-[8px] uppercase tracking-wider text-faint hover:text-danger"
                      >
                        reset
                      </button>
                    ) : (
                      <span className="font-mono text-[8px] uppercase tracking-wider text-faint">global</span>
                    )}
                  </div>
                );
              })}
              {tokens.length === 0 ? <p className="text-[10px] text-faint">No watched tokens yet.</p> : null}
            </div>
          </div>
        </section>

        <section className="panel p-5 lg:p-6">
          <p className="eyebrow">Rule surface</p>
          <h2 className="mt-1.5 font-display text-[24px] text-ink">What the watchdog checks</h2>
          <div className="mt-5 space-y-2">
            {RULES.map((rule) => (
              <Toggle
                key={rule.id}
                label={rule.name}
                description={rule.description}
                checked={policy.rules[rule.id] !== false}
                onChange={(v) => setPolicy((p) => ({ ...p, rules: { ...p.rules, [rule.id]: v } }))}
              />
            ))}
          </div>
        </section>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-panel px-4 py-3">
        <p className="max-w-xl text-[11px] leading-relaxed text-muted">
          Policy changes are logged and applied on the next scheduler tick. Incidents already stored keep the verifier report they were
          verified with.
        </p>
        <div className="flex items-center gap-3">
          {message ? <span className="font-mono text-[9px] uppercase tracking-wider text-mint">{message}</span> : null}
          {error ? <span className="font-mono text-[9px] uppercase tracking-wider text-danger">{error}</span> : null}
          <button
            type="button"
            onClick={save}
            disabled={busy}
            className="btn-primary"
          >
            {busy ? "Saving…" : "Save policy"}
          </button>
        </div>
      </div>
    </div>
  );
}
