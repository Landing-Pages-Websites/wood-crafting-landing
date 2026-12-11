// Loads the REAL inspected optimizer bytes into this JSDOM realm, after
// egress-guard has replaced every transport. The artifact lives outside the repo
// (OPTIMIZER_ARTIFACT); its SHA-256 and size are checked before evaluation.
// Fixture-only config: a dummy site key, analytics-only mode, no vendor IDs.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";
import { jsonResponse, settle as settleBy } from "./harness.mjs";

export const ARTIFACT_SHA256 = "0e5b9702572a164db76bb460d665cdcd970616aea71bc1d29ff0e0c4ccbb00ca";
export const ARTIFACT_BYTES = 69274;
export const FIXTURE_SITE_KEY = "fixture-site-key-not-real";
export const EVENTS_ENDPOINT = "https://events-api.gomega.ai";

export const wire = () => globalThis.__wire;
export const callerCalls = [];

/** Every decoded optimizer event: fetch bodies plus decoded beacon Blobs. */
export async function wireEvents() {
  const beacons = await Promise.all(wire().beacons);
  return [...wire().requests.map((r) => r.body), ...beacons];
}
export const wireSubmits = async () => (await wireEvents()).filter((e) => e.eventType === "form_submit");
export const wireSubmitRequests = () => wire().requests.filter((r) => r.body.eventType === "form_submit");

export function loadOptimizer() {
  const path = process.env.OPTIMIZER_ARTIFACT;
  if (!path) throw new Error("OPTIMIZER_ARTIFACT must point at the inspected optimizer bytes");
  const bytes = readFileSync(path);
  if (bytes.length !== ARTIFACT_BYTES) throw new Error(`optimizer size ${bytes.length} != ${ARTIFACT_BYTES}`);
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (digest !== ARTIFACT_SHA256) throw new Error(`optimizer sha256 ${digest} != ${ARTIFACT_SHA256}`);
  wire().handler = () => jsonResponse({ ok: true });
  window.MEGA_TAG_CONFIG = { siteKey: FIXTURE_SITE_KEY };
  window.MEGA_APPLY_CHANGES = false;
  window.MEGA_ENGAGEMENT_SAMPLE_RATE = 0;
  vm.runInThisContext(bytes.toString("utf8"), { filename: "optimizer-inspected.js" });
  return digest;
}

/** Readiness = the SDK's own initial page_view carrying the fixture site key (method presence is not readiness). */
export async function awaitOptimizerReady() {
  await vi.waitFor(async () => {
    const views = (await wireEvents()).filter((e) => e.eventType === "page_view" && e.siteKey === FIXTURE_SITE_KEY);
    if (views.length === 0) throw new Error("optimizer not initialized yet");
  }, { timeout: 5000, interval: 10 });
}

/** Pass-through recorder on the REAL trackEvent: records the authored caller arguments, then calls the SDK. */
export function recordCaller() {
  const real = window.MegaTag.trackEvent;
  window.MegaTag.trackEvent = function trackEvent(event, data) {
    callerCalls.push({ event, data: structuredClone(data) });
    return real.call(this, event, data);
  };
}

export function resetWire() {
  globalThis.__lead.handler = null;
  globalThis.__lead.requests.length = 0;
  wire().requests.length = 0;
  wire().beacons.length = 0;
  wire().handler = () => jsonResponse({ ok: true });
  callerCalls.length = 0;
  window.dataLayer = [];
}

/** SDK sends are promise chains; 30ms lets them settle. */
export const settle = (ms = 30) => settleBy(ms);

export function writeEvidence(name, record) {
  const dir = process.env.FIXTURE_EVIDENCE_DIR;
  if (dir) writeFileSync(`${dir}/${name}`, `${JSON.stringify(record, null, 2)}\n`);
}
