<p align="center">
  <img src="docs/hero-3d.png" alt="Mintwatch — a 3D visualization of the evidence-grounded Solana risk dashboard" width="100%" />
</p>

<h1 align="center">Mintwatch</h1>

<p align="center">
  <strong>Continuous risk intelligence for Solana tokens.</strong><br />
  A token can pass a safety check at launch and turn dangerous at block 1000.<br />
  Mintwatch keeps watching, proves every claim, and prepares the exit.
</p>

<p align="center">
  <img alt="Next.js 15" src="https://img.shields.io/badge/Next.js-15-0b0d12?style=flat-square&logo=nextdotjs&logoColor=white" />
  <img alt="Solana" src="https://img.shields.io/badge/Solana-mainnet-1b4dff?style=flat-square&logo=solana&logoColor=white" />
  <img alt="CoinGecko Analyst" src="https://img.shields.io/badge/CoinGecko-Analyst-0f8b5f?style=flat-square" />
  <img alt="CI" src="https://github.com/invcadm/mintwatch/actions/workflows/ci.yml/badge.svg" />
  <img alt="Tests" src="https://img.shields.io/badge/tests-29%20passing-0f8b5f?style=flat-square" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-0b0d12?style=flat-square" />
</p>

<p align="center">
  <a href="https://invcadm.github.io/mintwatch-demo/"><strong>▶ Watch the 2:38 demo</strong></a>
</p>

---

## The problem

Most token tools are a snapshot. They scan a new pool once, print a risk score, and disappear. But token risk is not a launch-day property — mint authority can rotate, freeze authority can appear, liquidity can drain, and ownership can concentrate long after the first candle.

Mintwatch is built for the part that comes after the safety check. It runs a continuous, per-holding watch loop, keeps a source ledger for every read, and refuses to publish a sentence it cannot prove.

## What it does

- **Watches** — CoinGecko market, holder and pool evidence plus Solana mint state, refreshed every 60 seconds.
- **Proves** — every incident claim is rendered from typed facts, checked against the evidence ledger, and verified within 0.5% and the same unit family.
- **Acts** — Telegram/Discord alert, Jupiter exit quote, Phantom signature, and an optional on-chain memo attestation. No autonomous signing.

> The composer never emits a digit. Every number is a `{{fact:key}}` slot, then the verifier matches it back to the ledger.

## The loop

```text
collect  →  extract  →  evaluate  →  verify  →  act
```

| Data | Decision | Proof |
|---|---|---|
| CoinGecko Analyst + Solana RPC + Jupiter | 12 deterministic rules, cooldowns and bounded investigation | evidence hashes, claim slots, verifier report |

`12` rules · `0.5%` verifier tolerance · `29` tests · `0` auto-signatures

## Screens

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="Mintwatch dashboard" width="49%" />
  <img src="docs/screenshots/incident.png" alt="Mintwatch incident with verifier report" width="49%" />
</p>

The incident view shows citation chips, a verifier report, the claim audit table, and a raw evidence drawer. Open any row to inspect the endpoint, params, timestamp and SHA-256.

## Run

```bash
git clone https://github.com/invcadm/mintwatch.git
cd mintwatch
cp .env.example .env     # CoinGecko + Solana RPC keys
npm install
npm run dev              # http://localhost:3000
```

No API key? Run the labelled replay mode:

```bash
USE_FIXTURES=1 npm run dev
```

Tests and production build:

```bash
npm test
npm run build
```

## Under the hood

- **App** — Next.js 15, TypeScript, Tailwind, SQLite + Drizzle, in-process worker with an atomic lease.
- **Data** — CoinGecko Analyst onchain endpoints, Solana RPC authority reads, Jupiter Swap API, Phantom.
- **Grounding** — immutable evidence rows, Zod facts, numeric slots, post-generation verifier, deterministic fallback.
- **Security** — same-origin write guards, per-IP rate limits, body caps, strict policy schemas, security headers. [`Security audit →`](docs/SECURITY-AUDIT.md)

Demo: [video (2:38)](https://invcadm.github.io/mintwatch-demo/) · [recording script](DEMO.md) · [verifier design](docs/VERIFIER.md) · [security audit](docs/SECURITY-AUDIT.md).

## Attribution

Data provided by [CoinGecko](https://www.coingecko.com). Built on [Solana](https://solana.com). Swap quotes by [Jupiter](https://jup.ag). UI designed and built for the **Long Tail hackathon — CoinGecko × Superteam**.

Read-only watchdog. No funds move without your signature. [MIT](LICENSE).
