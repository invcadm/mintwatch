# MintWatch — three-minute demo

The submitted walkthrough is already rendered: [2:38 narrated video](https://github.com/invcadm/mintwatch/releases/download/v0.1.0/mintwatch-demo.mp4). Production notes and transcript live in [docs/VIDEO.md](docs/VIDEO.md). This file remains the live-demo script.

Recorded backup beats live demos. Rehearse this twice, then record.

## Before you start

```bash
cp .env.example .env       # CoinGecko + Helius + optional Telegram/Jupiter
npm install
npm run db:migrate
npm run dev
```

Open `http://localhost:3000`. Wait for the scheduler badge to read **LIVE** and for the first scan to finish (three cards, risk scores, source badges).

If CoinGecko is down or you have no key:

```bash
USE_FIXTURES=1 npm run dev
```

Every fixture evidence row is marked SIM. The verifier demo still works.

---

## 0:00–0:15 — Hook

> "A token can pass a safety check at launch and turn dangerous at block 1000. Most agents give you one memo. MintWatch keeps watching."

Show the overview hero.

## 0:15–0:35 — Product

Point at the watchlist: three tokens, risk scores, last scan, open incidents.

> "Three positions under watch. The loop is deterministic: a scheduler, a rule engine, and an evidence ledger. The model only writes prose."

## 0:35–0:55 — Healthy case

Open a healthy token (WIF or BONK).

- Show the risk dial and metric grid.
- Show **Authority state**: CoinGecko row and Solana RPC row, both `ABSENT`, source badges, agreement status.
- Open **Every read that fed this page** and expand one row. Show endpoint, params, timestamp, SHA-256.

> "Every number on this page points at one of these rows."

## 0:55–1:25 — Live event

Return to `/demo`. Pick BONK. Leave the authority field blank and press **Rotate authority**.

The API injects one simulated authority state, scans immediately, and returns the new incident link. It takes a few seconds.

> "The mint authority was absent. It is present now, at a new address. The rule engine caught it; the simulated read is labelled SIM and stored beside the real RPC read."

If the demo button fails because the cooldown is active, press **Reset + rescan**, wait for the baseline, then rotate again. Or use:

```bash
npm run demo:simulate -- rotate DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263
```

## 1:25–1:55 — Grounding

Open the new incident (`/incidents/inc_...`).

- Every sentence has `[E#]` chips.
- Click a chip → jump to the raw evidence drawer; expand the JSON.
- Point at **Verifier report**: matched count, 0 unmatched, 0 contradictions, all checks passed.
- Point at **Claim audit table**: fact keys and citations.

> "The composer never emitted a digit. Those numbers were rendered from typed facts, then re-parsed and matched back to the ledger within half a percent."

## 1:55–2:15 — Verifier proof

Back to `/demo`. Press **Inject fabricated draft**.

Expected panel:

- Claim: "The deployer withdrew $12.4M of liquidity in the last hour."
- `$12.4M` unmatched.
- Temporal support failed.
- Verdict: rejected.

> "This is not a prompt instruction. It is a verifier that runs after generation and can reject the model."

## 2:15–2:35 — Action

Open the incident. In **Actions → Prepare exit**:

- Keep `$1000`, press **Quote**.
- Show expected USDC out, price impact, route.
- If `JUPITER_API_KEY` is set and Phantom is installed, connect Phantom and press **Sign in Phantom** to show the unsigned-to-signed flow.
- Without a key, say: "keyless quote-only; the assembled transaction path needs a Jupiter key."

Optional: **Attest on-chain** only on a funded wallet/cluster. It writes a Memo transaction and reads it back. Do not do this on camera unless it has been tested on that cluster.

## 2:35–2:50 — Alert

If Telegram is configured, press **Send alert** and show the message on your phone.

If not configured, press it and show the honest result: `telegram not configured`. The action log records `skipped`.

> "The alert path is real, but we never pretend a channel is configured when it is not."

## 2:50–3:00 — Close

Return to the overview / loop panel.

> "CoinGecko is the data layer. Solana is the truth and the action layer. The verifier is the product. MintWatch acts, but the human signs."

---

## Reset between takes

```bash
npx tsx scripts/reset.ts
npm run demo:simulate -- clear
```

Or `POST /api/demo {"action":"reset"}`.

## Real devnet rotation (optional, not in the three-minute cut)

```bash
npm run demo:rotate-authority
```

- Creates a faucet-funded devnet mint, adds it as an RPC-only token, stores a baseline, rotates A → B, scans again.
- Open the new incident; evidence is `SOLANA RPC` only, with a visible **single source** badge.
- Requires devnet SOL. `.demo/payer.json` is generated; fund it if the faucet is rate-limited.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Cards empty | Press **Seed watchlist**; wait for the first scan. |
| `scheduler idle` | Check `ENABLE_WORKER=true`; restart `npm run dev`; stale worker lock expires in 3 minutes. |
| Cooldown blocks a second demo incident | Press **Reset + rescan**, use a different authority address, or wait for the cooldown. |
| CoinGecko 429 | The circuit breaker + cache serve stale data with a badge. Wait a minute or use `USE_FIXTURES=1`. |
| Phantom does not appear | Install the extension, reload; quote-only still works. |
| Memo confirm fails | Check the RPC supports `getTransaction`; the transaction may still exist while confirmation lags. |
