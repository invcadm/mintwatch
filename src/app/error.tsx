"use client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-[1120px] flex-col items-start justify-center px-6 py-24">
      <p className="eyebrow text-danger">Watch fault</p>
      <h1 className="mt-4 max-w-[16ch] font-display text-[clamp(2.4rem,5vw,3.6rem)] leading-[1.03] tracking-[-0.04em]">
        A read failed somewhere.
      </h1>
      <p className="mt-4 max-w-[50ch] text-[15px] leading-relaxed text-muted">
        The incident evidence is still in SQLite. Retry the render; if the upstream is down, the stale-on-error cache and fixture mode can carry
        the demo.
      </p>
      <p className="mt-5 rounded-[10px] border border-[#fecdca] bg-[#fef3f2] px-3 py-2 font-mono text-[11px] text-danger">
        Reference: {error.digest ?? "unavailable — check the server log"}
      </p>
      <button type="button" onClick={reset} className="btn-primary mt-6">
        Retry
      </button>
    </div>
  );
}
