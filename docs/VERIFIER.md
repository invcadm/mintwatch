# The verifier

The verifier is the boundary between "the model wrote something" and "the incident page is allowed to claim it".

## Contract

```ts
type Claim = {
  text_template: string;   // digits are forbidden here
  fact_keys: string[];     // facts the claim is allowed to use
  evidence_ids: string[];  // per-incident labels (E1, E2, ...)
};

type ComposerOutput = { claims: Claim[] };
```

Templates use `{{fact:key}}`. The renderer substitutes `Fact.display`, which is produced deterministically by `formatFactValue(unit, value)`.

## Checks

1. **Claims present** — at least one.
2. **Evidence coverage** — every claim cites ≥ 1 label that exists in the incident.
3. **Slots resolved** — every `{{fact:key}}` exists and is declared in `fact_keys`; every declared key exists.
4. **Citation coverage** — for every declared fact, at least one of its evidence labels appears in the claim's citations.
5. **Numbers matched** — every numeric token in the rendered prose matches a declared fact within 0.5% relative tolerance and a compatible unit family.
6. **No contradictions** — e.g. "mint authority revoked" when `mint_authority_present = true`.
7. **Temporal support** — "last hour" requires a declared fact with `window = 1h`; "past 24 hours" requires `24h`; "since the previous snapshot" requires a comparison fact. "Today"/"yesterday" are rejected.

Anything unmatched becomes a `VerifierIssue` and the draft is rejected.

## Numeric parsing

- `$183.4K` → `(183400, usd)`
- `42.10%` → `(42.1, pct)`
- `50 bps` → `(50, bps)` (compatible with a `pct` fact of `0.5`)
- `1,015,291` → `(1015291, plain)` (count/score/token families only)
- Base58 addresses are masked before parsing, so digits inside addresses are never treated as claims.
- `top-10`, `24 hours`, `1h` and `[E1]` citations are ignored as labels/time syntax.

The composer cannot smuggle a number by writing it without a slot: slotless digits are checked against declared facts, and if there is no match the claim is rejected.

## Regeneration

```
LLM draft → verify
  ok  → persist
  bad → rewrite with verifier issues → verify
  bad → rewrite again → verify
  bad → deterministic template fallback → verify
  still bad → do not persist an incident
```

The fallback uses the same slots and citations. The persisted report includes `attempts` and `fallbackUsed`.

## Tests

`npm test` runs 29 tests:

- grounded draft passes;
- fabricated `$12.4M` withdrawal fails (unmatched number + unsupported temporal claim);
- wrong unit family fails;
- missing evidence fails;
- unknown citation fails;
- contradiction fails;
- unresolved slot fails;
- money formatting round-trip;
- deterministic authority-rotation fallback passes;
- rule engine: healthy quiet, reactivation, rotation, no-baseline, liquidity drain, holder spike, price crash, source conflict, disabled rule;
- security: same-origin rejection, cross-site rejection, rate-limit blocking, oversized-body rejection, malformed override sanitation;
- risk score: authority revocation is not treated as a rotation.

Run a single file:

```bash
npx vitest run tests/verifier.test.ts
```

## Why 0.5%?

`Fact.display` is deliberately formatted with 3 significant digits for large USD values and 2 decimals for percentages. That bounds display rounding well below 0.5% for the values we render. The tolerance is relative, with an absolute epsilon for near-zero values, and units must agree, so `$42` cannot match a `42%` fact.

## Limitations

- The contradiction detector covers authority/freeze statements, not every possible semantic contradiction. It is intentionally conservative to avoid false rejections of legitimate source-disagreement prose.
- Comparisons are per-number, not per-sentence semantics. A model could write a true number in a misleading sentence; the rule engine owns severity and the evidence drawer exposes the raw facts, so the reviewer can still catch it.
- The verifier is a guardrail, not a proof of financial safety. It proves grounding, not judgment.
