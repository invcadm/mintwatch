# MintWatch — submission pack

**Track:** AI Agents (Long Tail hackathon, CoinGecko API × Superteam)
**Repo:** `https://github.com/invcadm/mintwatch`
**Demo video:** [2:38 · narrated player](https://invcadm.github.io/mintwatch-demo/) · [direct MP4](https://github.com/invcadm/mintwatch/releases/download/v0.1.0/mintwatch-demo.mp4)
**Form note:** the form asks for YouTube, Loom or X. Upload `demo/mintwatch-demo.mp4`, then paste that URL. The player above stays as the public preview.
**Run locally:** `git clone https://github.com/invcadm/mintwatch.git && cd mintwatch && npm install && npm run dev` (fixtures fallback in README)

---

## Status

| Item | State |
|---|---|
| Code complete | DONE — Next.js 15 + TypeScript, worker, rules, verifier, UI |
| Tests | DONE — 29 passing (`npm test`) |
| Lint / typecheck / production build | DONE |
| CoinGecko Analyst key verified | DONE — 500 rpm, `/key` budget visible |
| Live mainnet data | DONE — BONK, WIF, JUP scanned |
| Evidence ledger + raw drawer | DONE |
| Verifier + hallucination challenge | DONE — UI + API + tests |
| Simulated authority rotation | DONE — `/demo` and `npm run demo:simulate` |
| Real devnet rotation | DONE — `npm run demo:rotate-authority` |
| Jupiter exit quote | DONE — keyless quote; assembled tx with key + Phantom |
| Memo attestation | DONE — build, sign with Phantom, read back / confirm |
| Telegram / Discord alerts | CODE DONE — needs bot credentials to send |
| README + `.env.example` + DEMO + VERIFIER docs | DONE |
| Screenshots | DONE — `docs/screenshots` |
| Public repo | DONE — https://github.com/invcadm/mintwatch |
| Demo video | DONE — 2:38, narrated; public player + direct MP4. Upload to YouTube/Loom/X for the form. |
| Live URL | NOT DEPLOYED — judges run locally; fixture fallback included |
| Submission form | TO DO |

---

## Copy-paste answers

### Project name and one-line pitch

```
MintWatch — a continuous, evidence-grounded risk watchdog for Solana tokens. It watches what you hold, catches authority rotations, holder spikes and liquidity drains, cites every claim, verifies its own prose, then prepares the exit.
```

### What role does CoinGecko API play in your project?

```
CoinGecko is the primary data layer. Every incident is built from its onchain endpoints: /tokens/{address}/info (identity, GT score, holder distribution, developer holding, honeypot screen, authority cross-check), /tokens/{address} (price, reserve, FDV, market cap, 24h volume), /tokens/{address}/top_holders and /holders_chart (Analyst; concentration history), /tokens/{address}/pools and /pools/{pool}/ohlcv/hour (liquidity and candles), /tokens/{address}/trades (investigator buy/sell pressure), /simple/token_price/solana (CEX/DEX spread) and /key (budget monitoring).

All reads go through a server-side client with a token bucket, cached single-flight reads, retries, a circuit breaker and stale-on-error. Every response becomes an immutable evidence row with endpoint, params, timestamp and SHA-256; facts point back to those rows, and every sentence in an incident cites them. Without CoinGecko, the product has no market, holder or pool facts at all.
```

### How does your project use Solana?

```
Solana is the truth and action layer. The watchdog reads getAccountInfo (jsonParsed) for mintAuthority, freezeAuthority, supply and decimals on every cycle, and getTokenLargestAccounts to cross-check CoinGecko top-holder concentration. If CoinGecko and RPC disagree about authority presence, we keep both and raise severity instead of choosing one.

Actions are prepared, never auto-signed: Jupiter Swap v1 quote (keyless) or v2 /order when a wallet + API key are present; the user connects Phantom and signs the exit. Incidents can be attested with a Solana Memo transaction (mintwatch:v1:<incidentId>:<sha256>), which is read back from chain and verified.

The real devnet demo creates a mint, adds it as an RPC-only watch token, rotates its mint authority A → B, and shows the resulting incident with single-source provenance. No private keys are stored by the server.
```

### Team members' X handles

```
@TODO
```

### Feedback on building with CoinGecko API

```
Three sharp edges:

1. Holder endpoint naming: /tokens/{address}/top_holders works, /tokens/{address}/holders 404s. A redirect or clearer error would save time.

2. Authority fields are presence strings ("no" or an address) rather than a normalized {present, address} shape. We had to build a parser and cross-check against RPC; documenting the exact semantics would help.

3. /tokens/{address}/top_traders returned 404 for a major Solana token even on Analyst. We treat it as optional and use /trades instead, but the capability matrix is unclear.

The onchain pools, OHLCV, holders chart and /key budget endpoint were the most useful surfaces. The Analyst rate limit and credit visibility are excellent for a continuous agent.
```

---

## Where to submit

Use the submission form linked from the Long Tail hackathon task page:
`https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data`

Fill:

| Field | Value |
|---|---|
| Public GitHub repository | https://github.com/invcadm/mintwatch |
| Demo video (≤3 min, public) | Upload `demo/mintwatch-demo.mp4` to YouTube/Loom/X, then paste the URL |
| Project name + pitch | above |
| CoinGecko role | above |
| Solana role | above |
| X handles | TODO |

---

## Final checklist before submitting

- [x] `git grep -iE "cg-|sk-|api[_-]?key|secret|TELEGRAM_BOT_TOKEN="` returns no real keys.
- [x] `.env` is untracked; `.env.example` contains placeholders only.
- [x] Clean clone: `npm ci && npm run db:migrate && USE_FIXTURES=1 npm run dev` works; `/api/health` returns 200.
- [x] `npm test` passes (CI, 29 tests).
- [x] `npm run build` passes (CI).
- [x] Screenshots regenerate with live data and show source badges.
- [x] Demo video recorded (2:38) with local backup, public player and release asset.
- [ ] Demo video uploaded to YouTube/Loom/X (form requirement).
- [x] Devnet vs mainnet and simulated vs live labels are visible in the recording.
- [x] README attribution: "Data provided by CoinGecko", "Built on Solana".
- [x] Public repo includes MIT LICENSE.
- [x] Local demo path verified end-to-end (clean clone, fixtures mode, health 200).
- [ ] Optional: deploy with a Railway volume and `ENABLE_WORKER=true`.
- [ ] Submit by **18:00 UTC on 15 Dec 2026**.
