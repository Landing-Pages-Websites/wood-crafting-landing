// WIRE PROOF, delayed readiness: the REAL hash-bound optimizer is evaluated
// only after the forms mount, in its own JSDOM realm (this file). Order matters:
// the first test runs with no SDK at all, the second loads it while a lead
// response is pending. Serialization evidence only, never delivery.
import { act } from "react";
import {
  ACCEPTED, PLACEMENTS, pickBusiness, clickSubmit, dataLayerSubmits, deferred, fillForm, formOf, isSuccess, leadRequests,
  mountPlacement, totalRealEgress, unmount,
} from "./harness.mjs";
import {
  ARTIFACT_SHA256, awaitOptimizerReady, callerCalls, loadOptimizer, recordCaller, resetWire, settle, wireSubmits,
  writeEvidence,
} from "./optimizer-harness.mjs";

const [hero, lower] = PLACEMENTS;
const samples = [];
let unhandled = [];
const onUnhandled = (reason) => unhandled.push(String(reason));

beforeEach(() => {
  resetWire();
  unhandled = [];
  process.on("unhandledRejection", onUnhandled);
});
afterEach(async () => {
  await unmount();
  process.off("unhandledRejection", onUnhandled);
  expect(unhandled).toEqual([]);
});
afterAll(() => {
  expect(totalRealEgress()).toBe(0);
  writeEvidence("wire-late-samples.json", { artifactSha256: ARTIFACT_SHA256, readiness: "loaded during a pending lead response", samples });
});

describe("delayed optimizer readiness", () => {
  it("SDK not loaded at success: lead and dataLayer unaffected; no MegaTag event (the SDK has no pre-load queue)", async () => {
    const container = await mountPlacement(hero);
    globalThis.__lead.handler = ACCEPTED;
    await fillForm(hero.prefix);
    await clickSubmit(hero.prefix);
    await settle();
    expect(window.MegaTag).toBeUndefined();
    expect([leadRequests().length, dataLayerSubmits().length, (await wireSubmits()).length]).toEqual([1, 1, 0]);
    expect(isSuccess(container)).toBe(true);
  });

  it.each([lower, hero])("$name form: SDK loaded while the lead response is pending sends one wire event on acceptance", async (placement) => {
    const container = await mountPlacement(placement);
    const pending = deferred();
    globalThis.__lead.handler = () => pending.promise;
    await fillForm(placement.prefix);
    const formId = formOf(placement.prefix).id;
    await clickSubmit(placement.prefix);
    if (!window.MegaTag) {
      expect(loadOptimizer()).toBe(ARTIFACT_SHA256);
      await awaitOptimizerReady();
      recordCaller();
    }
    expect((await wireSubmits()).length).toBe(0);
    await act(async () => { pending.resolve(ACCEPTED()); });
    await settle();
    const submits = await wireSubmits();
    const lead = leadRequests()[0].body.form_data;
    expect([leadRequests().length, submits.length, dataLayerSubmits().length]).toEqual([1, 1, 1]);
    expect(submits[0].clickData.elementId).toBe(formId);
    expect(submits[0].formData).toEqual(pickBusiness(lead));
    expect(callerCalls.filter((c) => c.event === "form_submit").map((c) => c.data.elementId)).toEqual([formId]);
    expect(isSuccess(container)).toBe(true);
    samples.push({ placement: placement.name, domFormId: formId, wireEvent: submits[0] });
  });
});
