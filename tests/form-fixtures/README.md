# Form/privacy repair: mounted DOM fixtures

Transport-inert regression fixtures for the Wood Crafting form/privacy repair
(Atlas task 2f21f2f1-3030-4a0d-9cdf-416b74e4bf75, baseline 3a53693).

**What these are:** JSDOM mounted-DOM fixtures. They mount the actual `Hero` and `FinalCta`
placements (actual `FormCard` + actual `useMegaLeadForm` hook) and the actual hook
programmatically. **What they are not:** real-browser, production, lead-persistence, CRM
delivery or conversion proof.

## Provenance

- `src/lib/fields.ts` is a byte-for-byte copy of lp-starter `src/lib/fields.ts` at commit
  `75aadbe925c3d814b39e6cfe38c6930690598b15`, SHA-256
  `710e8919558be6ab77f4d730cc6efdb915cbf961bc78333628b97afa8b191fc6` (asserted in
  `form-structure.test.mjs`).

## Transport safety

`egress-guard.mjs` runs before any test file or page code. It replaces `fetch` (only the
lead endpoint answers, from a per-test mock), denies XHR/WebSocket/EventSource/`window.open`,
stubs `sendBeacon`, and records any off-origin resource URL. JSDOM runs without
`resources: "usable"`, so nothing is ever loaded. No tracker script is loaded: `MegaTag` and
`dataLayer` are local stubs. Every suite asserts zero egress attempts. Identities are synthetic
(`Test MEGA QA`, `qatest+fixture@gomega.ai`, `AUTOMATED_QA_TEST`). Numbers are fixture-only.

## Running

The tooling (vitest, jsdom) is **not** a repo dependency. Install it in a separate directory,
then from the repo root:

```sh
FIXTURE_CACHE_DIR=<outside-repo> <tools>/node_modules/.bin/vitest run --config tests/form-fixtures/vitest.config.mjs
FIXTURE_CACHE_DIR=<outside-repo> FIXTURE_INCLUDE='tests/form-fixtures/*.diag.mjs' <tools>/node_modules/.bin/vitest run --config tests/form-fixtures/vitest.config.mjs
```

Files are `.mjs` so the Next.js typecheck never includes them. Reports belong outside the repo.

## Known inherited gaps (`known-gaps.diag.mjs`)

These are referred to the director and not fixed in this round. Each diagnostic asserts the
canonical expectation, so it **fails while the gap remains**:

- Forms 6: Enter during IME composition (`isComposing`) is intercepted and submits.
- Forms 6 / Tracking: the MegaTag envelope lacks `elementId` and nested `formData`.
- Forms 4c: there is no 200-character limit on the other text fields, and no declared-option check on the select.

A failed precondition throws `PRECONDITION FAILED (not the gap)`, which separates it from a real gap failure.
