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
stubs `sendBeacon`, denies Worker/SharedWorker and host-level Node sockets (http, https, net, tls,
dgram, dns), and records any off-origin resource URL. JSDOM runs without
`resources: "usable"`, so nothing is ever loaded. No tracker script is loaded: `MegaTag` and
`dataLayer` are local stubs. Every suite asserts zero egress attempts. Identities are synthetic
(`Test MEGA QA`, `qatest+fixture@gomega.ai`, `AUTOMATED_QA_TEST`). Numbers are fixture-only.

## Running

The tooling (vitest, jsdom) is **not** a repo dependency. Install it in a separate directory,
then from the repo root:

```sh
FIXTURE_CACHE_DIR=<outside-repo> <tools>/node_modules/.bin/vitest run --config tests/form-fixtures/vitest.config.mjs
FIXTURE_CACHE_DIR=<outside-repo> FIXTURE_INCLUDE='tests/form-fixtures/*.diag.mjs' <tools>/node_modules/.bin/vitest run --config tests/form-fixtures/vitest.config.mjs
OPTIMIZER_ARTIFACT=<inspected optimizer bytes> FIXTURE_EVIDENCE_DIR=<outside-repo> FIXTURE_CACHE_DIR=<outside-repo> \
  FIXTURE_INCLUDE='tests/form-fixtures/*.wire.mjs' <tools>/node_modules/.bin/vitest run --config tests/form-fixtures/vitest.config.mjs
```

Files are `.mjs` so the Next.js typecheck never includes them. Reports belong outside the repo.

## Director amendment 4e004c83 (round 2)

Director comment 4e004c83-c4d0-41db-8595-c94a226ecdaf authorized fixing the three gaps that
round 1 referred. `amendments.test.mjs` and `hook-boundary.test.mjs` hold the positive regressions:

- IME: an Enter with `isComposing` makes no attempt and no event; ordinary Enter still submits;
  textarea/select/button/link keep their native behaviour.
- Declared fields (`src/lib/formFields.ts`, shared by FormCard and the hook): the four free-text
  fields are accepted at 200 characters and rejected at 201 or whitespace-only (never truncated);
  the product must exactly equal a `PRODUCT_OPTIONS` entry. The hook rejects non-strings without
  coercion, then normalizes the seven fields in place (the accepted snapshot that is sent).
- Envelope: each `<form>` has a unique id (`hero-lead-form`, `quote-lead-form`). The success-only
  MegaTag `form_submit` carries `elementId` and the accepted seven-field `formData`; dataLayer keeps
  `{event, form_id, form_route}`. A throwing or rejecting surface is contained: the lead stays
  confirmed and latched, and the other surface still fires once.

### Wire proof (`*.wire.mjs`)

These suites evaluate the REAL inspected optimizer bytes (`OPTIMIZER_ARTIFACT`, SHA-256
`0e5b9702572a164db76bb460d665cdcd970616aea71bc1d29ff0e0c4ccbb00ca`, 69,274 bytes, checked before
evaluation) in the JSDOM realm, after `egress-guard.mjs` has denied every transport, including
host-level Node sockets. They use a dummy site key and analytics-only mode with no vendor IDs. The SDK's events
endpoint is answered only by a local recorder, and its JSON bodies are decoded. In these bytes the form
identity serializes at `clickData.elementId` and the business fields at ROOT `formData` (root
`formId` stays null; caller `form_id`/`form_route` are not forwarded). `optimizer-ready` loads the SDK
before mounting; `optimizer-late` loads it during a pending lead response, and also covers the case
where no SDK is present at success. This is serialization evidence, never delivery.

## Formerly inherited gaps (`known-gaps.diag.mjs`)

Round 1 kept this as a diagnostic that failed 12/12 while the gaps remained. It is retained
unchanged in its assertions as history, and now passes. A failed precondition throws
`PRECONDITION FAILED (not the gap)`.
