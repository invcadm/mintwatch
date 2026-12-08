import { PolicyForm } from "@/components/policy-form";
import { getTokens, getPolicy } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export const metadata = { title: "Policy" };

export default async function PolicyPage() {
  const policy = await getPolicy();
  const tokens = await getTokens();

  return (
    <div className="mx-auto max-w-[1120px] space-y-8 px-6 py-10">
      <div className="max-w-[760px]">
        <p className="eyebrow">Policy</p>
        <h1 className="mt-4 font-display text-[clamp(2.4rem,5vw,3.6rem)] leading-[1.03] tracking-[-0.045em]">
          Set the tripwires.
          <span className="block font-normal italic text-muted">The model does not decide.</span>
        </h1>
        <p className="mt-5 max-w-[56ch] text-[15px] leading-relaxed text-muted">
          Thresholds, cooldowns and channels live here. The rule engine is deterministic; the model is only asked to describe what the rules
          already found.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {[
          ["01", "Thresholds", "Each rule compares typed facts to these numbers. No LLM decides a threshold."],
          ["02", "Cooldown", `A dedupe key suppresses repeat incidents for ${policy.cooldownMinutes} minutes by default.`],
          ["03", "Channels", "Telegram and Discord are opt-in. Missing credentials are reported, never silently swallowed."],
        ].map(([n, t, b]) => (
          <div key={n} className="rounded-[12px] border border-line bg-surface p-4">
            <span className="font-mono text-[10px] tracking-[0.08em] text-accent">{n}</span>
            <h2 className="mt-1.5 text-[15px] font-medium tracking-[-0.015em]">{t}</h2>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">{b}</p>
          </div>
        ))}
      </div>

      <PolicyForm initial={policy} tokens={tokens.map((t) => ({ mint: t.mint, symbol: t.symbol }))} />
    </div>
  );
}
