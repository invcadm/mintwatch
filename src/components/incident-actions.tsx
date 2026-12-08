"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Transaction, VersionedTransaction } from "@solana/web3.js";

type PhantomProvider = {
  isPhantom?: boolean;
  publicKey?: { toString(): string } | null;
  connect(opts?: { onlyIfTrusted?: boolean }): Promise<{ publicKey: { toString(): string } }>;
  disconnect(): Promise<void>;
  signAndSendTransaction(tx: unknown): Promise<{ signature: string }>;
};

declare global {
  interface Window {
    phantom?: { solana?: PhantomProvider };
    solana?: PhantomProvider;
  }
}

type QuoteResponse = {
  ok: boolean;
  error?: string;
  quote?: {
    inAmount: string;
    outAmount: string;
    priceImpactPct: number;
    route: string[];
    source: string;
  };
  transaction?: string;
  amountTokens?: number;
  outputUsd?: number;
  usdNotional?: number;
  status?: string;
};

function b64ToBytes(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

export function IncidentActions({
  incidentId,
  status,
  jupiterKey,
}: {
  incidentId: string;
  status: string;
  jupiterKey: boolean;
}) {
  const router = useRouter();
  const [phantom, setPhantom] = useState<PhantomProvider | null>(null);
  const [wallet, setWallet] = useState<string | null>(null);
  const [amount, setAmount] = useState("1000");
  const [busy, setBusy] = useState<string | null>(null);
  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const [attestation, setAttestation] = useState<{ memo: string; digest: string; cluster: string; signature?: string; verified?: boolean } | null>(null);
  const [attestBusy, setAttestBusy] = useState(false);

  useEffect(() => {
    const provider = window.phantom?.solana ?? (window.solana?.isPhantom ? window.solana : undefined) ?? null;
    setPhantom(provider);
    if (provider?.publicKey) setWallet(provider.publicKey.toString());
  }, []);

  async function connect() {
    if (!phantom) return;
    setError(null);
    try {
      const res = await phantom.connect();
      setWallet(res.publicKey.toString());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Wallet connection rejected");
    }
  }

  async function acknowledge() {
    setBusy("ack");
    setError(null);
    try {
      const res = await fetch(`/api/incidents/${incidentId}/ack`, { method: "POST" });
      if (!res.ok) throw new Error("Acknowledge failed");
      setMessage("Incident acknowledged.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function prepareExit() {
    setBusy("exit");
    setError(null);
    setQuote(null);
    setSignature(null);
    try {
      const res = await fetch(`/api/incidents/${incidentId}/exit`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ usdAmount: Number(amount) || 1000, taker: wallet }),
      });
      const data = (await res.json()) as QuoteResponse;
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Could not prepare exit");
      setQuote(data);
      if (data.transaction) setMessage("Unsigned transaction assembled. Nothing moves until you sign.");
      else if (jupiterKey && !wallet) setMessage("Connect Phantom to assemble an unsigned transaction.");
      else setMessage("Quote prepared. Human signature is required before any swap.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function signExit() {
    if (!phantom || !quote?.transaction) return;
    setBusy("sign");
    setError(null);
    try {
      const tx = VersionedTransaction.deserialize(b64ToBytes(quote.transaction));
      const result = await phantom.signAndSendTransaction(tx);
      setSignature(result.signature);
      setMessage("Signed and sent by you. MintWatch never holds the key.");
      await fetch(`/api/incidents/${incidentId}/exit/sent`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ signature: result.signature }),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Signature rejected");
    } finally {
      setBusy(null);
    }
  }

  async function sendAlert() {
    setBusy("alert");
    setError(null);
    try {
      const res = await fetch(`/api/incidents/${incidentId}/alert`, { method: "POST" });
      const data = (await res.json()) as { ok?: boolean; results?: Record<string, string>; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Alert failed");
      const entries = Object.entries(data.results ?? {});
      setMessage(entries.length ? `Alert: ${entries.map(([k, v]) => `${k} ${v}`).join(", ")}` : "Alert skipped");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function attest() {
    if (!phantom) return;
    if (!wallet) {
      await connect();
      return;
    }
    setAttestBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/incidents/${incidentId}/attest`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; transaction?: string; memo?: string; digest?: string; cluster?: string };
      if (!res.ok || !data.ok || !data.transaction || !data.memo) throw new Error(data.error ?? "Could not build attestation");
      const tx = Transaction.from(b64ToBytes(data.transaction));
      const sent = await phantom.signAndSendTransaction(tx);
      setAttestation({ memo: data.memo, digest: data.digest ?? "", cluster: data.cluster ?? "mainnet-beta", signature: sent.signature, verified: false });
      const confirm = await fetch(`/api/incidents/${incidentId}/attest/confirm`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ signature: sent.signature, memo: data.memo }),
      });
      const verified = (await confirm.json()) as { ok?: boolean; check?: { error?: string } };
      setAttestation((prev) => (prev ? { ...prev, verified: Boolean(verified.ok) } : prev));
      if (!verified.ok) setError(verified.check?.error ?? "Memo could not be verified yet. Check the explorer link.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Attestation failed");
    } finally {
      setAttestBusy(false);
    }
  }

  return (
    <div className="panel overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 py-3.5">
        <p className="eyebrow">Actions</p>
        <span className="text-[10px] uppercase tracking-[0.08em] text-muted">human signs</span>
      </div>
      <div className="space-y-4 p-4">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={acknowledge}
            disabled={busy !== null || status !== "open"}
            className="btn-secondary px-3 py-2 text-[11px]"
          >
            {status === "open" ? (busy === "ack" ? "Saving…" : "Acknowledge") : "Acknowledged"}
          </button>
          <button
            type="button"
            onClick={sendAlert}
            disabled={busy !== null}
            className="btn-secondary px-3 py-2 text-[11px]"
          >
            {busy === "alert" ? "Sending…" : "Send alert"}
          </button>
        </div>

        <div className="rounded-[10px] border border-line bg-surface p-3.5">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-medium text-ink">Prepare exit</p>
            {wallet ? (
              <span className="font-mono text-[10px] text-accent">{wallet.slice(0, 4)}…{wallet.slice(-4)}</span>
            ) : (
              <button type="button" onClick={connect} className="text-[10px] font-medium text-muted underline decoration-line2 underline-offset-2 hover:text-ink">
                Connect Phantom
              </button>
            )}
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
            Jupiter quote for a position size you choose. The transaction stays unsigned until you sign in your wallet.
          </p>
          <div className="mt-3 flex gap-2">
            <div className="flex flex-1 items-center rounded-[8px] border border-line bg-paper px-2.5">
              <span className="text-[11px] text-faint">$</span>
              <input
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                inputMode="decimal"
                className="w-full bg-transparent px-1.5 py-2 text-[12px] tabular text-ink focus:outline-none"
                aria-label="Exit notional in USD"
              />
            </div>
            <button
              type="button"
              onClick={prepareExit}
              disabled={busy !== null}
              className="rounded-[8px] bg-ink px-3.5 py-2 text-[11px] font-medium text-white disabled:opacity-40"
            >
              {busy === "exit" ? "Quoting…" : "Quote"}
            </button>
          </div>
          {quote?.ok ? (
            <div className="mt-3 space-y-2 border-t border-line pt-3">
              <div className="flex justify-between text-[11px]">
                <span className="text-faint">Expected out</span>
                <span className="font-mono tabular text-positive">${quote.outputUsd?.toFixed(2)} USDC</span>
              </div>
              <div className="flex justify-between text-[11px]">
                <span className="text-faint">Price impact</span>
                <span className="font-mono tabular text-ink">{quote.quote?.priceImpactPct.toFixed(3)}%</span>
              </div>
              <div className="flex justify-between text-[11px]">
                <span className="text-faint">Route</span>
                <span className="font-mono text-[10px] text-muted">{quote.quote?.route.slice(0, 3).join(" → ") || "Jupiter"}</span>
              </div>
              {quote.transaction ? (
                <button
                  type="button"
                  onClick={signExit}
                  disabled={busy !== null}
                  className="mt-1 w-full rounded-[8px] bg-ink px-3 py-2 text-[11px] font-medium text-white disabled:opacity-40"
                >
                  {busy === "sign" ? "Waiting for wallet…" : "Sign in Phantom"}
                </button>
              ) : (
                <p className="text-[10px] leading-relaxed text-faint">
                  {jupiterKey ? "Connect Phantom to assemble the transaction." : "Quote-only mode. Add JUPITER_API_KEY for an assembled transaction."}
                </p>
              )}
              {signature ? (
                <a
                  href={`https://solscan.io/tx/${signature}`}
                  target="_blank"
                  rel="noreferrer"
                  className="block truncate font-mono text-[10px] text-accent underline underline-offset-2"
                >
                  {signature}
                </a>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="rounded-[10px] border border-line bg-surface p-3.5">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-medium text-ink">Attest on-chain</p>
            <span className="text-[10px] uppercase tracking-[0.06em] text-faint">memo · solana</span>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
            Writes the incident hash as a Solana Memo transaction. The claim set stays verifiable after this page is gone.
          </p>
          <button
            type="button"
            onClick={attest}
            disabled={attestBusy}
            className="mt-2.5 w-full rounded-[8px] border border-[#c9d6ff] bg-accent-bg px-3 py-2 text-[11px] font-medium text-accent-ink disabled:opacity-40"
          >
            {attestBusy ? "Waiting for wallet…" : wallet ? "Sign memo with Phantom" : "Connect Phantom to attest"}
          </button>
          {attestation ? (
            <div className="mt-2.5 space-y-1.5 border-t border-line pt-2.5">
              <p className="break-all font-mono text-[9px] leading-relaxed text-faint">{attestation.memo}</p>
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[10px] font-medium ${attestation.verified ? "text-positive" : "text-amber"}`}>
                  {attestation.verified ? "Confirmed onchain" : "Submitted · confirming"}
                </span>
                <span className="font-mono text-[8px] uppercase tracking-wider text-faint">{attestation.cluster}</span>
              </div>
              {attestation.signature ? (
                <a
                  href={`https://solscan.io/tx/${attestation.signature}${attestation.cluster === "devnet" ? "?cluster=devnet" : ""}`}
                  target="_blank"
                  rel="noreferrer"
                  className="block truncate font-mono text-[10px] text-accent underline underline-offset-2"
                >
                  {attestation.signature}
                </a>
              ) : null}
            </div>
          ) : null}
        </div>

        {message ? <p className="text-[11px] leading-relaxed text-positive">{message}</p> : null}
        {error ? <p className="text-[11px] leading-relaxed text-danger">{error}</p> : null}
        {!phantom ? (
          <p className="text-[10px] leading-relaxed text-faint">
            Phantom not detected — quote-only is fully functional.
          </p>
        ) : null}
      </div>
    </div>
  );
}
