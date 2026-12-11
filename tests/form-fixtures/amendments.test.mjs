// Director amendment 4e004c83-c4d0-41db-8595-c94a226ecdaf: IME Enter guard,
// declared-field validation (four free-text fields <=200, exact product option)
// and the success-only MegaTag envelope with contained telemetry exceptions.
// Actual Hero/FinalCta placements (actual FormCard + actual hook) and the actual
// hook programmatically. Mounted DOM fixture (JSDOM), transport-inert.
import { act, createElement, Fragment } from "react";
import { Hero } from "@/components/Hero";
import { FinalCta } from "@/components/FinalCta";
import { PRODUCT_OPTIONS } from "@/lib/content";
import { TEXT_LENGTH_ERROR } from "@/lib/formFields";
import {
  ACCEPTED, BUSINESS_KEYS, FIELD_NAMES, LEAD_KEYS, MESSY, MESSY_NORMALIZED, PLACEMENTS, TEXT_FIELDS, VALID, clickSubmit,
  counts, dataLayerSubmits, deferred, el, fillForm, formOf, isSuccess, leadRequests, megaCalls, mountElement, mountPlacement, pickBusiness,
  pressKey, resetHarness, setField, settle, sized, submitButton, totalRealEgress, unmount, visibleFieldErrors,
} from "./harness.mjs";

const SINGLE_LINE = ["first_name", "last_name", "email", "phone", "company"];

let unhandled = [];
const onUnhandled = (reason) => unhandled.push(String(reason));
beforeEach(() => {
  resetHarness();
  unhandled = [];
  process.on("unhandledRejection", onUnhandled);
});
afterEach(async () => {
  await unmount();
  process.off("unhandledRejection", onUnhandled);
});
afterAll(() => expect(totalRealEgress()).toBe(0));

async function mountFilled(placement, overrides) {
  const container = await mountPlacement(placement);
  globalThis.__lead.handler = ACCEPTED;
  await fillForm(placement.prefix, overrides);
  return container;
}

describe.each(PLACEMENTS)("$name form: IME composition", (placement) => {
  it.each(SINGLE_LINE)("composing Enter in %s makes no attempt and no event; ordinary Enter then submits", async (field) => {
    await mountFilled(placement);
    const composing = await pressKey(el(placement.prefix, field), { key: "Enter", isComposing: true });
    expect(composing.isComposing).toBe(true);
    expect(composing.defaultPrevented).toBe(false);
    expect(counts()).toEqual([0, 0, 0]);
    expect(visibleFieldErrors(placement.prefix)).toEqual([]);
    const ordinary = await pressKey(el(placement.prefix, field), { key: "Enter" });
    expect(ordinary.defaultPrevented).toBe(true);
    expect(counts()).toEqual([1, 1, 1]);
  });

  it("composing Enter on an empty form neither validates nor submits", async () => {
    await mountPlacement(placement);
    globalThis.__lead.handler = ACCEPTED;
    await pressKey(el(placement.prefix, "first_name"), { key: "Enter", isComposing: true });
    expect(counts()).toEqual([0, 0, 0]);
    expect(visibleFieldErrors(placement.prefix)).toEqual([]);
  });

  it.each([
    ["textarea", (p) => el(p, "project_needs")],
    ["select", (p) => el(p, "product_needed")],
    ["button", (p) => submitButton(p)],
    ["Privacy Policy link", (p) => formOf(p).querySelector('a[href="/privacy"]')],
  ])("composing Enter on the %s keeps native behaviour", async (_label, target) => {
    await mountFilled(placement);
    const event = await pressKey(target(placement.prefix), { key: "Enter", isComposing: true });
    expect(event.defaultPrevented).toBe(false);
    expect(counts()).toEqual([0, 0, 0]);
  });
});

describe.each(PLACEMENTS)("$name form: free-text limits", (placement) => {
  it.each(TEXT_FIELDS)("accepts %s at exactly 200 characters, unchanged", async (field) => {
    await mountFilled(placement, { [field]: sized(200) });
    await clickSubmit(placement.prefix);
    expect(counts()).toEqual([1, 1, 1]);
    const key = LEAD_KEYS[field];
    expect(leadRequests()[0].body.form_data[key]).toBe(sized(200));
    expect(megaCalls()[0].data.formData[key]).toBe(sized(200));
  });

  it.each(TEXT_FIELDS)("accepts %s at 200 characters plus surrounding whitespace, trimmed", async (field) => {
    await mountFilled(placement, { [field]: `  ${sized(200)}  ` });
    await clickSubmit(placement.prefix);
    expect(leadRequests()[0].body.form_data[LEAD_KEYS[field]]).toBe(sized(200));
  });

  it.each(TEXT_FIELDS)("rejects %s at 201 characters without truncating it; fixing it then submits", async (field) => {
    await mountFilled(placement, { [field]: sized(201) });
    await clickSubmit(placement.prefix);
    expect(counts()).toEqual([0, 0, 0]);
    expect(visibleFieldErrors(placement.prefix)).toEqual([field]);
    expect(document.getElementById(`${placement.prefix}-${field}-error`).textContent).toBe(TEXT_LENGTH_ERROR);
    expect(el(placement.prefix, field).value).toBe(sized(201));
    await setField(placement.prefix, field, sized(200));
    expect(visibleFieldErrors(placement.prefix)).toEqual([]);
    await clickSubmit(placement.prefix);
    expect(counts()).toEqual([1, 1, 1]);
  });

  it.each(TEXT_FIELDS)("rejects whitespace-only %s", async (field) => {
    await mountFilled(placement, { [field]: " \t  " });
    await clickSubmit(placement.prefix);
    expect(counts()).toEqual([0, 0, 0]);
    expect(visibleFieldErrors(placement.prefix)).toEqual([field]);
  });
});

async function injectOption(prefix, value) {
  const select = el(prefix, "product_needed");
  await act(async () => { select.append(new Option(value, value)); });
  await setField(prefix, "product_needed", value);
  expect(select.value).toBe(value);
}

describe.each(PLACEMENTS)("$name form: product option membership", (placement) => {
  it.each(PRODUCT_OPTIONS)("accepts declared option %j and posts it unchanged", async (option) => {
    await mountFilled(placement, { product_needed: option });
    await clickSubmit(placement.prefix);
    expect(counts()).toEqual([1, 1, 1]);
    expect(leadRequests()[0].body.form_data.productNeeded).toBe(option);
  });

  it.each(["Injected undeclared", "reclaimed beams", " Reclaimed Beams", "Reclaimed Beams "])(
    "rejects an injected undeclared option %j",
    async (value) => {
      await mountFilled(placement);
      await injectOption(placement.prefix, value);
      await clickSubmit(placement.prefix);
      expect(counts()).toEqual([0, 0, 0]);
      expect(visibleFieldErrors(placement.prefix)).toEqual(["product_needed"]);
    },
  );
});

describe.each(PLACEMENTS)("$name form: MegaTag envelope", (placement) => {
  it("binds the real form id and the accepted normalized seven-field snapshot", async () => {
    await mountFilled(placement, MESSY);
    const form = formOf(placement.prefix);
    expect(form.id).toBe(`${placement.prefix}-lead-form`);
    expect(document.querySelectorAll(`#${form.id}`).length).toBe(1);
    await clickSubmit(placement.prefix);
    expect(counts()).toEqual([1, 1, 1]);
    const { data } = megaCalls()[0];
    expect(data.elementId).toBe(form.id);
    expect(Object.keys(data.formData)).toEqual(BUSINESS_KEYS);
    expect(data.formData).toEqual(MESSY_NORMALIZED);
    expect(pickBusiness(leadRequests()[0].body.form_data)).toEqual(data.formData);
    expect([data.form_id, data.form_route]).toEqual([placement.prefix, "/"]);
    expect(dataLayerSubmits()).toEqual([{ event: "form_submit", form_id: placement.prefix, form_route: "/" }]);
  });

  it("keeps the false/no-SMS metadata and routeSlug in the lead only, never in the envelope", async () => {
    await mountFilled(placement);
    await clickSubmit(placement.prefix);
    const sent = leadRequests()[0].body.form_data;
    expect([sent.smsConsent, sent.smsConsentText, sent.sms_consent, sent.routeSlug]).toEqual([false, "Not provided", false, "/"]);
    const envelope = JSON.stringify(megaCalls()[0].data);
    expect(envelope).not.toMatch(/sms|consent|routeSlug/i);
  });

  it("keeps existing field ids and section anchors", async () => {
    const container = await mountPlacement(placement);
    const ids = [...container.querySelectorAll("[id]")].map((n) => n.id);
    const section = placement.prefix === "hero" ? "hero" : "quote";
    expect(ids).toContain(section);
    for (const name of FIELD_NAMES) {
      expect(ids).toContain(`${placement.prefix}-${name}`);
    }
  });
});

describe("both forms on one page", () => {
  it("have distinct unique form ids and independent envelopes", async () => {
    await mountElement(createElement(Fragment, null, createElement(Hero), createElement(FinalCta)));
    globalThis.__lead.handler = ACCEPTED;
    const ids = [formOf("hero").id, formOf("quote").id];
    expect(ids).toEqual(["hero-lead-form", "quote-lead-form"]);
    ids.forEach((id) => expect(document.querySelectorAll(`#${id}`).length).toBe(1));
    await fillForm("quote", MESSY);
    await clickSubmit("quote");
    await fillForm("hero");
    await clickSubmit("hero");
    expect(megaCalls().map((c) => c.data.elementId)).toEqual(["quote-lead-form", "hero-lead-form"]);
    expect(megaCalls()[0].data.formData).toEqual(MESSY_NORMALIZED);
    expect(megaCalls()[1].data.formData).toEqual(pickBusiness(leadRequests()[1].body.form_data));
    expect(megaCalls()[1].data.formData.firstName).toBe(VALID.first_name);
    expect(counts()).toEqual([2, 2, 2]);
  });
});

// Each destination records its one call, then fails in the stated way.
const megaThrows = () => { window.MegaTag = { trackEvent: (event, data) => { window.__megaCalls.push({ event, data }); throw new Error("fixture MegaTag throw"); } }; };
const megaRejects = () => { window.MegaTag = { trackEvent: (event, data) => { window.__megaCalls.push({ event, data }); return Promise.reject(new Error("fixture MegaTag rejection")); } }; };
const megaGetterThrows = () => { window.MegaTag = { get trackEvent() { window.__megaCalls.push({ event: "form_submit" }); throw new Error("fixture getter"); } }; };
const layerThrows = () => { window.dataLayer = { filter: () => [], push: (entry) => { window.__layerCalls.push(entry); throw new Error("fixture dataLayer throw"); } }; };

const TELEMETRY_FAILURES = [
  ["MegaTag throws synchronously", [megaThrows], [1, 1]],
  ["MegaTag returns a rejected promise", [megaRejects], [1, 1]],
  ["MegaTag.trackEvent getter throws", [megaGetterThrows], [1, 1]],
  ["dataLayer.push throws", [layerThrows], [1, 1]],
  ["both surfaces throw", [megaThrows, layerThrows], [1, 1]],
];

describe.each(PLACEMENTS)("$name form: telemetry exceptions after a confirmed lead", (placement) => {
  it.each(TELEMETRY_FAILURES)("%s: success and latch kept, other surface still fires once", async (_label, breakers, expected) => {
    const container = await mountFilled(placement);
    window.__layerCalls = [];
    breakers.forEach((breaker) => breaker());
    const layerCount = () => (Array.isArray(window.dataLayer) ? dataLayerSubmits().length : window.__layerCalls.length);
    await clickSubmit(placement.prefix, 3);
    await settle();
    expect(leadRequests().length).toBe(1);
    expect([megaCalls().length, layerCount()]).toEqual(expected);
    expect(isSuccess(container)).toBe(true);
    expect(formOf(placement.prefix)).toBeNull();
    expect(container.querySelector("button, input, textarea, select")).toBeNull();
    expect(unhandled).toEqual([]);
  });

  it("delayed accepted response with both surfaces throwing: repeat activation cannot repost", async () => {
    const container = await mountFilled(placement);
    window.__layerCalls = [];
    megaThrows();
    layerThrows();
    const pending = deferred();
    globalThis.__lead.handler = () => pending.promise;
    await clickSubmit(placement.prefix);
    await clickSubmit(placement.prefix, 3);
    await pressKey(el(placement.prefix, "email"), { key: "Enter" });
    await act(async () => { pending.resolve(ACCEPTED()); });
    await settle();
    expect([leadRequests().length, megaCalls().length, window.__layerCalls.length]).toEqual([1, 1, 1]);
    expect(isSuccess(container)).toBe(true);
    expect(unhandled).toEqual([]);
  });
});
