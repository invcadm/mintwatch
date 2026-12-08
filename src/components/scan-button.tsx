"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function ScanButton({
  mint,
  label = "Run scan",
  className = "",
}: {
  mint?: string;
  label?: string;
  className?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(mint ? { mint } : {}),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        results?: Array<{ ok: boolean; riskScore: number; incidents: unknown[]; error?: string }>;
      };
      if (!res.ok) throw new Error(data.error ?? `scan failed (${res.status})`);
      if (data.results) {
        const incidents = data.results.reduce((n, r) => n + (r.incidents?.length ?? 0), 0);
        const failed = data.results.filter((r) => !r.ok).length;
        setResult(`${data.results.length} scanned · ${incidents} incident${incidents === 1 ? "" : "s"}${failed ? ` · ${failed} error` : ""}`);
      } else {
        setResult("scan complete");
      }
      router.refresh();
      setTimeout(() => setResult(null), 5000);
    } catch (err) {
      setResult(err instanceof Error ? err.message : "scan failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-3">
      <button type="button" onClick={run} disabled={busy} className={`btn-primary ${className}`}>
        <span className={`h-1.5 w-1.5 rounded-full bg-white/70 ${busy ? "animate-ping" : "live-dot"}`} />
        {busy ? "Scanning…" : label}
      </button>
      {result ? <span className="text-[11px] text-muted">{result}</span> : null}
    </span>
  );
}
