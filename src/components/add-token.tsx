"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function AddToken() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mint, setMint] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/tokens", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mint: mint.trim() }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; token?: { symbol: string } };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Could not add token");
      setMessage(`${data.token?.symbol ?? "Token"} added and scanned.`);
      setMint("");
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <button type="button" onClick={() => setOpen((v) => !v)} className="btn-secondary">
        {open ? "Close" : "+ Watch token"}
      </button>
      {open ? (
        <form onSubmit={submit} className="flex w-full flex-col gap-2 rounded-[14px] border border-line bg-paper p-4 shadow-[0_12px_40px_-24px_rgba(11,13,18,0.25)] sm:w-[420px]">
          <label className="text-[12px] font-medium text-muted" htmlFor="mint-input">
            Solana mint address
          </label>
          <div className="flex gap-2">
            <input
              id="mint-input"
              value={mint}
              onChange={(e) => setMint(e.target.value)}
              placeholder="DezXAZ8z…"
              spellCheck={false}
              className="min-w-0 flex-1 rounded-[8px] border border-line bg-paper px-3 py-2 font-mono text-[12px] text-ink placeholder:text-faint focus:border-accent focus:outline-none"
            />
            <button type="submit" disabled={busy || mint.trim().length < 32} className="btn-primary px-3.5 py-2">
              {busy ? "…" : "Add"}
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-faint">CoinGecko identity is read first; Solana RPC supplies authority state.</p>
        </form>
      ) : null}
      {message ? <p className="text-[11px] text-positive">{message}</p> : null}
      {error ? <p className="max-w-[420px] text-right text-[11px] text-danger">{error}</p> : null}
    </div>
  );
}
