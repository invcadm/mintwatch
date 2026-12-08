"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function SeedButton({ label = "Seed watchlist", className = "" }: { label?: string; className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-center gap-2">
      <button
        type="button"
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const res = await fetch("/api/demo", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ action: "seed" }),
            });
            const data = (await res.json()) as { ok?: boolean; error?: string };
            if (!res.ok || !data.ok) throw new Error(data.error ?? "Seed failed");
            router.refresh();
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
          } finally {
            setBusy(false);
          }
        }}
        disabled={busy}
        className={`btn-primary ${className}`}
      >
        {busy ? "Seeding + scanning…" : label}
      </button>
      {error ? <span className="text-[11px] text-danger">{error}</span> : null}
    </span>
  );
}
