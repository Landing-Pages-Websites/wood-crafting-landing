// WIRE PROOF with the REAL hash-bound optimizer bytes, SDK initialized BEFORE
// the forms mount ("fast readiness"). The authored caller arguments (pass-through
// recorder on the real trackEvent) are compared with the event the SDK actually
// serializes, decoded from the locally intercepted request body. All egress is
// denied or answered locally; this is serialization evidence, never delivery.
//   OPTIMIZER_ARTIFACT=<task>/optimizer-inspected.js FIXTURE_INCLUDE='tests/form-fixtures/*.wire.mjs' vitest run ...
import { act, createElement, Fragment } from "react";
import { Hero } from "@/components/Hero";
import { FinalCta } from "@/components/FinalCta";
import {
  ACCEPTED, BUSINESS_KEYS, MESSY, MESSY_NORMALIZED, PLACEMENTS, pickBusiness, clickSubmit, dataLayerSubmits, deferred, fillForm, formOf, isSuccess, jsonResponse,
  leadRequests, mountElement, mountPlacement, submitAlert, totalRealEgress, unmount,
} from "./harness.mjs";
import {
  ARTIFACT_SHA256, EVENTS_ENDPOINT, FIXTURE_SITE_KEY, awaitOptimizerReady, callerCalls, loadOptimizer, recordCaller,
  resetWire, settle, wire, wireEvents, wireSubmitRequests, wireSubmits, writeEvidence,
} from "./optimizer-harness.mjs";

const NORMALIZED = MESSY_NORMALIZED;
const FAILURES = [
  ["HTTP 400", () => jsonResponse({ ok: false }, 400)],
  ["ok:false", () => jsonResponse({ ok: false })],
  ["missing ok", () => jsonResponse({ id: "fixture" })],
  ["non-JSON", () => new Response("<html>fixture</html>", { status: 200 })],
  ["network failure", () => Promise.reject(new TypeError("Failed to fetch"))],
];

const samples = [];
let unhandled = [];
const onUnhandled = (reason) => unhandled.push(String(reason));
let consoleSpy;

beforeAll(async () => {
  const digest = loadOptimizer();
  expect(digest).toBe(ARTIFACT_SHA256);
  await awaitOptimizerReady();
  recordCaller();
});
beforeEach(() => {
  resetWire();
  unhandled = [];
  process.on("unhandledRejection", onUnhandled);
  consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  await unmount();
  process.off("unhandledRejection", onUnhandled);
  consoleSpy.mockRestore();
  expect(unhandled).toEqual([]);
});
afterAll(() => {
  expect(totalRealEgress()).toBe(0);
  writeEvidence("wire-ready-samples.json", { artifactSha256: ARTIFACT_SHA256, readiness: "initialized before mount", samples });
});


async function submitAndSettle(placement, overrides) {
  const container = await mountPlacement(placement);
  globalThis.__lead.handler = ACCEPTED;
  await fillForm(placement.prefix, overrides);
  const formId = formOf(placement.prefix).id;
  await clickSubmit(placement.prefix);
  await settle();
  return { container, formId };
}

describe.each(PLACEMENTS)("$name form + real optimizer: decoded wire", (placement) => {
  it("caller and decoded wire carry the real form id and the accepted normalized seven fields", async () => {
    const { container, formId } = await submitAndSettle(placement, MESSY);
    expect(isSuccess(container)).toBe(true);
    expect(formId).toBe(`${placement.prefix}-lead-form`);
    const lead = leadRequests()[0].body.form_data;

    const callers = callerCalls.filter((c) => c.event === "form_submit");
    expect(callers.length).toBe(1);
    expect(callers[0].data).toEqual({ form_id: placement.prefix, form_route: "/", elementId: formId, formData: NORMALIZED });
    expect(callers[0].data.formData).toEqual(pickBusiness(lead));

    const requests = wireSubmitRequests();
    expect(requests.length).toBe(1);
    const [request] = requests;
    expect([request.url, request.method, request.keepalive, request.contentType]).toEqual([EVENTS_ENDPOINT, "POST", true, "application/json"]);
    const event = request.body;
    expect(event.siteKey).toBe(FIXTURE_SITE_KEY);
    // Serialization locations in THIS artifact: clickData.elementId and ROOT formData.
    expect(event.clickData.elementId).toBe(formId);
    expect(event.clickData.elementType).toBe("custom");
    expect(Object.keys(event.formData)).toEqual(BUSINESS_KEYS);
    expect(event.formData).toEqual(NORMALIZED);
    expect(event.formData).toEqual(callers[0].data.formData);
    expect(event.clickData.formData).toBeUndefined();
    // The SDK does not forward the caller's form_id/form_route keys.
    expect(["form_id", "form_route"].filter((k) => k in event || k in event.clickData)).toEqual([]);
    expect(dataLayerSubmits()).toEqual([{ event: "form_submit", form_id: placement.prefix, form_route: "/" }]);

    // Business values reach the wire only inside the form_submit event.
    const others = (await wireEvents()).filter((e) => e.eventType !== "form_submit");
    expect(JSON.stringify(others)).not.toMatch(/qatest|4134123123|AUTOMATED_QA_TEST/i);
    samples.push({ placement: placement.name, domFormId: formId, caller: callers[0], wireRequest: request, otherEventTypes: others.map((e) => e.eventType) });
  });

  it("delayed accepted response: nothing on the wire until the lead is accepted, then one event", async () => {
    const container = await mountPlacement(placement);
    const pending = deferred();
    globalThis.__lead.handler = () => pending.promise;
    await fillForm(placement.prefix);
    const formId = formOf(placement.prefix).id;
    await clickSubmit(placement.prefix);
    await clickSubmit(placement.prefix, 3);
    await settle();
    expect((await wireSubmits()).length).toBe(0);
    await act(async () => { pending.resolve(ACCEPTED()); });
    await settle();
    const submits = await wireSubmits();
    expect([leadRequests().length, submits.length, dataLayerSubmits().length]).toEqual([1, 1, 1]);
    expect(submits[0].clickData.elementId).toBe(formId);
    expect(submits[0].formData).toEqual(pickBusiness(leadRequests()[0].body.form_data));
    expect(isSuccess(container)).toBe(true);
  });

  it("rejected, unconfirmed, non-JSON and network paths stay silent; retry to accepted sends one", async () => {
    await mountPlacement(placement);
    await fillForm(placement.prefix);
    for (const [label, failure] of FAILURES) {
      globalThis.__lead.handler = failure;
      await clickSubmit(placement.prefix);
      await settle();
      expect([label, (await wireSubmits()).length, dataLayerSubmits().length]).toEqual([label, 0, 0]);
      expect(submitAlert(placement.prefix)).not.toBeNull();
    }
    globalThis.__lead.handler = ACCEPTED;
    await clickSubmit(placement.prefix);
    await settle();
    expect([leadRequests().length, (await wireSubmits()).length, dataLayerSubmits().length]).toEqual([FAILURES.length + 1, 1, 1]);
  });

  it("same-tick burst: one accepted request, one wire event, one dataLayer event", async () => {
    await mountPlacement(placement);
    globalThis.__lead.handler = ACCEPTED;
    await fillForm(placement.prefix);
    await clickSubmit(placement.prefix, 5);
    await settle();
    expect([leadRequests().length, (await wireSubmits()).length, dataLayerSubmits().length]).toEqual([1, 1, 1]);
    expect(callerCalls.filter((c) => c.event === "form_submit").length).toBe(1);
  });

  it.each([
    ["events endpoint HTTP 500", () => jsonResponse({}, 500)],
    ["events endpoint network rejection", () => Promise.reject(new TypeError("fixture events failure"))],
  ])("%s for form_submit: the SDK's rejected promise is contained; success, latch and dataLayer kept", async (_label, failure) => {
    // Only form_submit fails, so any unhandled rejection would be FormCard's (afterEach asserts none).
    wire().handler = (body) => (body.eventType === "form_submit" ? failure() : jsonResponse({ ok: true }));
    const { container } = await submitAndSettle(placement);
    expect([leadRequests().length, wireSubmitRequests().length, dataLayerSubmits().length]).toEqual([1, 1, 1]);
    expect(isSuccess(container)).toBe(true);
    expect(formOf(placement.prefix)).toBeNull();
  });

  it("dataLayer.push throws: the wire still receives its one event", async () => {
    const container = await mountPlacement(placement);
    window.dataLayer = { push: () => { throw new Error("fixture dataLayer throw"); } };
    globalThis.__lead.handler = ACCEPTED;
    await fillForm(placement.prefix);
    await clickSubmit(placement.prefix, 2);
    await settle();
    expect([leadRequests().length, (await wireSubmits()).length]).toEqual([1, 1]);
    expect(isSuccess(container)).toBe(true);
  });
});

describe("inherited SDK observation (not FormCard behaviour)", () => {
  it("the SDK's own click-event send leaves a transport failure unhandled", async () => {
    wire().handler = (body) => (body.eventType === "click" ? jsonResponse({}, 500) : jsonResponse({ ok: true }));
    await submitAndSettle(PLACEMENTS[0]);
    expect(wire().requests.filter((r) => r.body.eventType === "click").length).toBe(1);
    expect(wireSubmitRequests().length).toBe(1);
    expect(unhandled).toEqual(["Error: HTTP 500"]);
    unhandled = [];
  });
});

describe("both forms on one page + real optimizer", () => {
  it("each form's wire event carries its own form id and values", async () => {
    await mountElement(createElement(Fragment, null, createElement(Hero), createElement(FinalCta)));
    globalThis.__lead.handler = ACCEPTED;
    await fillForm("hero");
    await fillForm("quote", MESSY);
    await clickSubmit("quote");
    await settle();
    await clickSubmit("hero");
    await settle();
    const submits = await wireSubmits();
    expect(submits.map((e) => e.clickData.elementId)).toEqual(["quote-lead-form", "hero-lead-form"]);
    expect(submits[0].formData).toEqual(NORMALIZED);
    expect(submits[1].formData).toEqual(pickBusiness(leadRequests()[1].body.form_data));
    expect([leadRequests().length, dataLayerSubmits().length]).toEqual([2, 2]);
  });
});
