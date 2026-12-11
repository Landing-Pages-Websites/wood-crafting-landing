// Failure/retry latch, repeat-click guard, delayed results, Enter/keyboard
// semantics. Actual FormCard + actual legacy hook on BOTH placements; only the
// lead endpoint is mocked (egress-guard). Mounted DOM fixture (JSDOM).
import { act, createElement, Fragment } from "react";
import { Hero } from "@/components/Hero";
import { FinalCta } from "@/components/FinalCta";
import {
  ACCEPTED, PLACEMENTS, VALID, clickSubmit, dataLayerSubmits, domValues, el, fillForm, formOf, isSuccess,
  jsonResponse, leadRequests, megaCalls, mountElement, mountPlacement, pressKey, resetHarness, submitAlert, submitButton,
  totalRealEgress, unmount,
} from "./harness.mjs";

const SUBMIT_ERROR = "Something went wrong sending your request. Please try again, or email us at info@woodcraftingllc.com.";
const FAILURES = [
  ["HTTP 500 even with ok:true body", () => jsonResponse({ ok: true }, 500)],
  ["HTTP 400 rejected", () => jsonResponse({ ok: false, error: "rejected" }, 400)],
  ["200 unconfirmed ok:false", () => jsonResponse({ ok: false })],
  ["200 missing ok", () => jsonResponse({ id: "fixture" })],
  ["200 null body", () => jsonResponse(null)],
  ["200 ok as string", () => jsonResponse({ ok: "true" })],
  ["200 non-JSON body", () => new Response("<html>fixture</html>", { status: 200, headers: { "Content-Type": "text/html" } })],
  ["network failure", () => Promise.reject(new TypeError("Failed to fetch"))],
];

let consoleErrors = [];
let consoleSpy;
beforeEach(() => {
  resetHarness();
  consoleErrors = [];
  consoleSpy = vi.spyOn(console, "error").mockImplementation((...args) => consoleErrors.push(String(args[0])));
});
afterEach(async () => {
  await unmount();
  consoleSpy.mockRestore();
  // Only the component's own submission-failure log is allowed (no React/act warnings).
  expect(consoleErrors.filter((m) => m !== "Form submission error:")).toEqual([]);
});
afterAll(() => expect(totalRealEgress()).toBe(0));

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}
const counts = () => [leadRequests().length, megaCalls().length, dataLayerSubmits().length];

describe.each(PLACEMENTS)("$name form: failure, retained values, retry", (placement) => {
  it.each(FAILURES)("%s: inline retryable error, values kept, no events; retry succeeds once", async (_label, failure) => {
    const container = await mountPlacement(placement);
    globalThis.__lead.handler = failure;
    await fillForm(placement.prefix);
    await clickSubmit(placement.prefix);
    expect(counts()).toEqual([1, 0, 0]);
    expect(isSuccess(container)).toBe(false);
    expect(submitAlert(placement.prefix)?.textContent).toBe(SUBMIT_ERROR);
    expect(domValues(placement.prefix)).toEqual(VALID);
    expect(submitButton(placement.prefix).disabled).toBe(false);
    expect(submitButton(placement.prefix).textContent).toBe("Get Project Pricing & Availability");

    globalThis.__lead.handler = ACCEPTED;
    await clickSubmit(placement.prefix);
    expect(counts()).toEqual([2, 1, 1]);
    expect(leadRequests()[1].body.form_data).toEqual(leadRequests()[0].body.form_data);
    expect(isSuccess(container)).toBe(true);
    expect(formOf(placement.prefix)).toBeNull();
  });

  it("releases the latch after repeated failures and clears the error on retry", async () => {
    const container = await mountPlacement(placement);
    globalThis.__lead.handler = () => jsonResponse({ ok: false });
    await fillForm(placement.prefix);
    await clickSubmit(placement.prefix);
    await clickSubmit(placement.prefix);
    expect(counts()).toEqual([2, 0, 0]);
    const pending = deferred();
    globalThis.__lead.handler = () => pending.promise;
    await clickSubmit(placement.prefix);
    expect(submitAlert(placement.prefix)).toBeNull();
    await act(async () => { pending.resolve(ACCEPTED()); });
    expect(counts()).toEqual([3, 1, 1]);
    expect(isSuccess(container)).toBe(true);
  });
});

describe.each(PLACEMENTS)("$name form: duplicate guards", (placement) => {
  it("a tracker that throws after a confirmed lead cannot reopen the form for a duplicate", async () => {
    const container = await mountPlacement(placement);
    window.MegaTag = { trackEvent: () => { throw new Error("fixture tracker failure"); } };
    globalThis.__lead.handler = ACCEPTED;
    const unhandled = [];
    const onUnhandled = (reason) => unhandled.push(String(reason));
    process.on("unhandledRejection", onUnhandled);
    await fillForm(placement.prefix);
    await clickSubmit(placement.prefix, 2);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    process.off("unhandledRejection", onUnhandled);
    expect(leadRequests().length).toBe(1);
    expect(isSuccess(container)).toBe(true);
    expect(formOf(placement.prefix)).toBeNull();
    expect(unhandled).toEqual(["Error: fixture tracker failure"]);
  });

  it("same-tick repeat clicks send one lead and one event per destination", async () => {
    const container = await mountPlacement(placement);
    globalThis.__lead.handler = ACCEPTED;
    await fillForm(placement.prefix);
    await clickSubmit(placement.prefix, 5);
    expect(counts()).toEqual([1, 1, 1]);
    expect(isSuccess(container)).toBe(true);
  });

  it("same-tick repeat clicks on a failing request send one attempt; retry is allowed after", async () => {
    await mountPlacement(placement);
    globalThis.__lead.handler = () => jsonResponse({ ok: false });
    await fillForm(placement.prefix);
    await clickSubmit(placement.prefix, 4);
    expect(counts()).toEqual([1, 0, 0]);
    globalThis.__lead.handler = ACCEPTED;
    await clickSubmit(placement.prefix, 3);
    expect(counts()).toEqual([2, 1, 1]);
  });

  it("delayed accepted result: in-flight clicks and Enter are ignored; one success", async () => {
    const container = await mountPlacement(placement);
    const pending = deferred();
    globalThis.__lead.handler = () => pending.promise;
    await fillForm(placement.prefix);
    await clickSubmit(placement.prefix);
    expect(submitButton(placement.prefix).disabled).toBe(true);
    expect(submitButton(placement.prefix).textContent).toBe("Sending…");
    await clickSubmit(placement.prefix, 3);
    await pressKey(el(placement.prefix, "first_name"), { key: "Enter" });
    expect(counts()).toEqual([1, 0, 0]);
    await act(async () => { pending.resolve(ACCEPTED()); });
    expect(counts()).toEqual([1, 1, 1]);
    expect(isSuccess(container)).toBe(true);
  });

  it("delayed failure: in-flight Enter ignored, then one retry succeeds", async () => {
    await mountPlacement(placement);
    const pending = deferred();
    globalThis.__lead.handler = () => pending.promise;
    await fillForm(placement.prefix);
    await clickSubmit(placement.prefix);
    await pressKey(el(placement.prefix, "email"), { key: "Enter" });
    await act(async () => { pending.resolve(jsonResponse({ ok: false })); });
    expect(counts()).toEqual([1, 0, 0]);
    expect(submitAlert(placement.prefix)?.textContent).toBe(SUBMIT_ERROR);
    globalThis.__lead.handler = ACCEPTED;
    await pressKey(el(placement.prefix, "email"), { key: "Enter" });
    expect(counts()).toEqual([2, 1, 1]);
  });
});

describe.each(PLACEMENTS)("$name form: keyboard and native submit semantics", (placement) => {
  it.each(["first_name", "last_name", "email", "phone", "company"])(
    "Enter in single-line %s is intercepted and routes to validate-first submit",
    async (field) => {
      await mountPlacement(placement);
      globalThis.__lead.handler = ACCEPTED;
      await fillForm(placement.prefix);
      const event = await pressKey(el(placement.prefix, field), { key: "Enter" });
      expect(event.defaultPrevented).toBe(true);
      expect(counts()).toEqual([1, 1, 1]);
    },
  );

  it("Enter in a single-line input on an empty form validates, requests nothing", async () => {
    await mountPlacement(placement);
    globalThis.__lead.handler = ACCEPTED;
    const event = await pressKey(el(placement.prefix, "first_name"), { key: "Enter" });
    expect(event.defaultPrevented).toBe(true);
    expect(counts()).toEqual([0, 0, 0]);
    expect(document.getElementById(`${placement.prefix}-first_name-error`)).not.toBeNull();
  });

  it.each([
    ["textarea", (p) => el(p, "project_needs")],
    ["select", (p) => el(p, "product_needed")],
    ["button", (p) => submitButton(p)],
    ["Privacy Policy link", (p) => formOf(p).querySelector('a[href="/privacy"]')],
  ])("Enter on the %s keeps its own behaviour (not intercepted, no submit)", async (_label, target) => {
    await mountPlacement(placement);
    globalThis.__lead.handler = ACCEPTED;
    await fillForm(placement.prefix);
    const event = await pressKey(target(placement.prefix), { key: "Enter" });
    expect(event.defaultPrevented).toBe(false);
    expect(counts()).toEqual([0, 0, 0]);
  });

  it("a non-Enter key does nothing; a native submit event is blocked and never sends", async () => {
    await mountPlacement(placement);
    globalThis.__lead.handler = ACCEPTED;
    await fillForm(placement.prefix);
    const key = await pressKey(el(placement.prefix, "first_name"), { key: "a" });
    expect(key.defaultPrevented).toBe(false);
    const submit = new Event("submit", { bubbles: true, cancelable: true });
    await act(async () => { formOf(placement.prefix).dispatchEvent(submit); });
    expect(submit.defaultPrevented).toBe(true);
    expect(counts()).toEqual([0, 0, 0]);
  });
});

describe("both instances on one page", () => {
  it("each instance keeps its own one-lead guard and form_id", async () => {
    await mountElement(createElement(Fragment, null, createElement(Hero), createElement(FinalCta)));
    globalThis.__lead.handler = ACCEPTED;
    await fillForm("hero");
    await clickSubmit("hero");
    expect(formOf("hero")).toBeNull();
    expect(formOf("quote")).not.toBeNull();
    await fillForm("quote");
    await clickSubmit("quote");
    expect(counts()).toEqual([2, 2, 2]);
    expect(megaCalls().map((c) => c.data.form_id)).toEqual(["hero", "quote"]);
    expect(dataLayerSubmits().map((e) => e.form_id)).toEqual(["hero", "quote"]);
  });
});
