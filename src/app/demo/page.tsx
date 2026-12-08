import { DemoLab } from "@/components/demo-lab";
import { SeedButton } from "@/components/seed-button";
import { EmptyState } from "@/components/ui";
import { getTokens } from "@/lib/db/queries";
import { listDemoAuthorities } from "@/lib/demo";
import { environmentStatus } from "@/lib/status";

export const dynamic = "force-dynamic";
export const metadata = { title: "Demo lab" };

export default async function DemoPage() {
  const tokens = await getTokens();
  const authorities = await listDemoAuthorities();
  const env = await environmentStatus();

  return (
    <div className="mx-auto max-w-[1120px] space-y-8 px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="max-w-[760px]">
          <div className="flex items-center gap-2">
            <p className="eyebrow">Demo lab</p>
            <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] uppercase tracking-[0.06em] text-muted">simulation labelled</span>
          </div>
          <h1 className="mt-4 font-display text-[clamp(2.4rem,5vw,3.6rem)] leading-[1.03] tracking-[-0.045em]">
            Turn a token dangerous.
            <span className="block font-normal italic text-muted">Watch the verifier catch it.</span>
          </h1>
          <p className="mt-5 max-w-[58ch] text-[15px] leading-relaxed text-muted">
            Inject a single simulated authority change, then run the real collector, rule engine, investigator, composer and verifier. Nothing
            about the evidence path is bypassed.
          </p>
        </div>
        <SeedButton label="Seed watchlist" />
      </div>

      {tokens.length === 0 ? (
        <EmptyState title="No tokens to simulate." action={<SeedButton label="Seed three reference tokens" />}>
          Seed the watchlist first. Then return here to rotate an authority and exercise the full pipeline.
        </EmptyState>
      ) : (
        <DemoLab
          tokens={tokens.map((t) => ({ mint: t.mint, symbol: t.symbol, name: t.name }))}
          authorities={authorities}
          env={env}
        />
      )}

      <div className="grid gap-6 border-t border-line pt-8 md:grid-cols-3">
        <div>
          <p className="eyebrow">What is real</p>
          <p className="mt-2 text-[12px] leading-relaxed text-muted">
            CoinGecko market, holder and pool reads; Solana RPC mint state; Jupiter quotes; the rule engine, evidence hashes, verifier and
            incident persistence.
          </p>
        </div>
        <div>
          <p className="eyebrow">What is simulated</p>
          <p className="mt-2 text-[12px] leading-relaxed text-muted">
            Only the injected mint-authority override. It is a separate <span className="font-mono text-amber">demo://</span> evidence row with a
            SIM badge; the real RPC read remains in the ledger beside it.
          </p>
        </div>
        <div>
          <p className="eyebrow">What never happens</p>
          <p className="mt-2 text-[12px] leading-relaxed text-muted">
            No autonomous signature, no fund movement, no hidden threshold change, no un-cited sentence in an incident.
          </p>
        </div>
      </div>
    </div>
  );
}
