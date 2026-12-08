# Security & bug audit

Date: 8 Dec 2026  
Scope: `mintwatch` source, API routes, worker, SQLite layer, Solana/Jupiter/Phantom flows, dependency tree, production headers.  
Verification: `npm audit` 0 vulnerabilities, `npm test` 29 passing, `tsc --noEmit`, `eslint`, `next build`, production route smoke.

## Executive summary

The app had a solid data-integrity core, but the public HTTP surface and a few state-transition bugs needed hardening. The highest-risk issues were unauthenticated, unthrottled mutation endpoints and a non-atomic worker lease. Both are fixed. Incident creation is now protected twice: process/DB lease plus a unique `(dedupe_key, UTC day)` index. A malformed policy override can no longer crash the scheduler. The devnet demo no longer pulls in an extra vulnerable token-library tree.

No production dependency vulnerabilities remain. Three earlier concerns (`postcss` nested in Next, `stream-json`/`uuid` inside jayson, and `undici` inside the AI SDK) were addressed with tested overrides or upgrades. `@solana/spl-token` was removed from the app entirely after rewriting the devnet script against the SPL Token program directly.

## Fixed findings

| ID | Severity | Finding | Fix |
|---|---|---|---|
| SEC-01 | High | No CSRF/origin check on write APIs. A cross-site form could trigger scans, policy changes or demo reset for a browser on the app origin. | `guardMutation` rejects `Origin` mismatch and `Sec-Fetch-Site: cross-site` on every mutating route. |
| SEC-02 | High | No request throttling. Anyone could loop scan/demo/policy/exit endpoints to burn CoinGecko credits and CPU. | Per-IP process-local token buckets per route (scan 6/min, demo 10/min, policy 20/min, etc.) with `429` + `Retry-After`. |
| SEC-03 | Medium | Unbounded JSON bodies could be memory/CPU pressure. | 64 KB content-length and actual-byte cap in `readJson`; `413` before parsing. |
| SEC-04 | High | `tokenOverrides` was `z.unknown()`, then spread into `effectivePolicy`. A caller could save `disabledRules: "x"` and later crash the worker with `.map is not a function`. | Strict Zod schema for thresholds and per-token overrides, plus `sanitizeTokenOverrides` on every policy read. Malformed legacy data is dropped. |
| SEC-05 | High | Worker lease used read-check-write; two processes could both believe they owned the scheduler. | Atomic `BEGIN IMMEDIATE` lease in `acquireSystemLock`, conditional renewal by lease id, conditional release. Verified first/second acquire + renew. |
| SEC-06 | Medium | Incident dedupe was check-then-insert. Concurrent scans could create duplicate rows. | Unique `(dedupe_key, created_at/86400000)` index; one-time duplicate repair only when the index is missing; scanner catches `SQLITE_CONSTRAINT_UNIQUE` and audits a skip. |
| SEC-07 | Medium | 500 responses returned raw internal exception messages (DB/RPC details). | Route catches use `internalError`, which logs server-side and returns a generic message. Error boundary shows only a digest. |
| SEC-08 | Medium | No security headers. | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, Referrer-Policy, Permissions-Policy, COOP, `frame-ancestors/base-uri/object-src/form-action` CSP, HSTS when the app URL is HTTPS. `poweredByHeader: false`. |
| SEC-09 | Medium | Attestation confirmation accepted the exact memo from any signer, so a third party could “confirm” someone else's memo. | Confirm route finds the prepared wallet and verifies that wallet is a transaction signer before accepting. |
| SEC-10 | Medium | Demo reset was not gated by `DEMO_MODE`; invalid supplied authority addresses were silently replaced by random keys. | All destructive demo actions require demo mode; invalid addresses return `400`; UI controls disable when locked. |
| SEC-11 | Medium | Unbounded watchlist and a 15s policy cadence could be abused to multiply upstream cost. | Watchlist cap (20), scan interval floor (30s), existing cache/rate limiter/circuit breaker. |
| BUG-01 | High | Risk score added +20 when authority was **revoked** (prev address ≠ current “none”), treating a positive event as a rotation. | Only add the rotation delta when `mint_authority_present === true`. Regression test added. |
| BUG-02 | Medium | Duplicate incidents re-alerted every cooldown for persistent conditions. | `stateRule` lease is 24h; unique day index is a second line of defense. |
| BUG-03 | Medium | No watchlist cap and no policy numeric sanity on read could create NaN/zero sleep loops from malformed legacy data. | Schema validation + read-time clamping of cooldowns/cadence/thresholds; watcher cap. |
| BUG-04 | Low | Invalid JSON bodies silently became `{}` and could trigger broad default behavior. | `readJson` returns `400 Invalid JSON body`; all write routes use it. |
| BUG-05 | Low | Token detail metric grid overflowed at desktop widths after the editorial redesign. | 4×2 metric grid; source badges moved out of the value cells. |
| BUG-06 | Low | Devnet script needed `@solana/spl-token`, which carried a vulnerable `bigint-buffer` dev dependency. | Script now builds SPL `InitializeMint`/`SetAuthority` instructions directly with `@solana/web3.js`; dependency removed. |

## Dependency audit

```
npm audit --omit=dev  -> found 0 vulnerabilities
npm audit             -> found 0 vulnerabilities
```

Changes:
- `drizzle-orm` `0.44.6` → `0.45.4` (GHSA-gpj5-g38j-94v9 identifier escaping).
- `vitest` `3.2.4` → `5.1.2` (tinypool advisories; dev only).
- `postcss` override to `8.5.34` (Next's nested 8.4.31).
- `stream-json` override to `3.9.0` and nested `jayson > uuid` to `11.1.1`.
- `undici` override to `6.29.2` (AI SDK provider transport advisories).
- removed `@solana/spl-token` entirely (the previous `bigint-buffer` advisory).

Overrides live in `package.json`; `npm ci` uses the committed lockfile.

## Verification performed

```text
npx tsc --noEmit        clean
npm run lint            clean
npm test                29 passed (4 files)
npm audit               0 vulnerabilities
npm run build           clean
```

Production HTTP checks:
- all public pages/API 200;
- valid policy round-trip 200;
- cross-origin write 403;
- malformed policy 400;
- oversized body 413;
- 10+ repeated demo writes 429;
- security headers present;
- API key absent from `.next/static`;
- duplicate incident insert blocked by `SQLITE_CONSTRAINT_UNIQUE`;
- worker lease first acquire true / second false / renew true / release true;
- worker heartbeat alive after production start.

## Residual risks / deployment guidance

1. **No user authentication.** This is a hackathon demo. Same-origin checks and rate limits stop casual abuse, but an attacker can forge headers from a server. For a private deployment put auth/edge rate limiting in front and set `DEMO_MODE=false`.
2. **Rate limits are process-local.** Multiple replicas would each have their own buckets. Use a single replica (SQLite) or Redis/edge limits when scaling.
3. **SQLite is single-writer.** Keep one app replica with the in-process worker, or split to Postgres before scaling.
4. **Partial CSP.** `frame-ancestors`, `base-uri`, `object-src` and `form-action` are enforced. A strict `script-src` is not set because Next.js relies on inline bootstrap scripts; if you add one, test the production build before deploying.
5. **LLM prompt injection.** The composer has no tools and every output is verifier-checked, but prose could still be steered by hostile token metadata. The rule engine decides incidents and the evidence drawer exposes raw facts.
6. **Trusted infrastructure.** Solana RPC, CoinGecko responses and configured webhooks are trusted upstreams. Compromise of those upstreams can still affect displayed data.
7. **Attestation signer check depends on RPC `getParsedTransaction`.** If the RPC does not return parsed account keys, confirmation fails closed.

## Run

```powershell
cd E:\hackathon2\mintwatch
npm run dev
```

The previous `npm run dev` error was from `E:\hackathon2`; there is no `package.json` at that root.
