// Shared mounted-form helpers. Synthetic identities only; every value below is
// fixture-only and reaches nothing but the mocked lead handler in egress-guard.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";

export const FIELD_NAMES = ["first_name", "last_name", "email", "phone", "company", "product_needed", "project_needs"];

/** DOM name -> camelCase lead/envelope key, in form order. */
export const LEAD_KEYS = {
  first_name: "firstName", last_name: "lastName", email: "email", phone: "phone",
  company: "company", product_needed: "productNeeded", project_needs: "projectNeeds",
};

export const BUSINESS_KEYS = Object.values(LEAD_KEYS);
export const TEXT_FIELDS = ["first_name", "last_name", "company", "project_needs"];
/** The seven business keys of a submitted form_data, in form order. */
export const pickBusiness = (formData) => Object.fromEntries(BUSINESS_KEYS.map((k) => [k, formData[k]]));
/** Synthetic text of exactly n characters. */
export const sized = (n) => `AUTOMATED_QA_TEST ${"q".repeat(n)}`.slice(0, n);

/** Untrimmed / mixed-case input and the snapshot the hook must accept from it. */
export const MESSY = {
  first_name: "  Test ", last_name: " MEGA QA  ", email: "  QATest+Fixture@GoMega.AI ", phone: "+1 (413) 412-3123",
  company: " Test MEGA QA ", product_needed: "Siding & Paneling", project_needs: "  AUTOMATED_QA_TEST envelope scope  ",
};
export const MESSY_NORMALIZED = {
  firstName: "Test", lastName: "MEGA QA", email: "QATest+Fixture@gomega.ai", phone: "4134123123",
  company: "Test MEGA QA", productNeeded: "Siding & Paneling", projectNeeds: "AUTOMATED_QA_TEST envelope scope",
};

export const VALID = {
  first_name: "Test",
  last_name: "MEGA QA",
  email: "qatest+fixture@gomega.ai",
  phone: "(413) 412-3123",
  company: "Test MEGA QA",
  product_needed: "Reclaimed Beams",
  project_needs: "AUTOMATED_QA_TEST fixture scope, 40 beams, spring timeline",
};

export const PLACEMENTS = [
  { name: "hero", prefix: "hero", load: () => import("@/components/Hero").then((m) => m.Hero) },
  { name: "lower (FinalCta)", prefix: "quote", load: () => import("@/components/FinalCta").then((m) => m.FinalCta) },
];

let root = null;
let container = null;

export function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
export const ACCEPTED = () => jsonResponse({ ok: true, id: "fixture-lead" });

export function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

export function resetHarness() {
  globalThis.__lead.handler = null;
  globalThis.__lead.requests.length = 0;
  window.dataLayer = [];
  const calls = [];
  window.MegaTag = { trackEvent: (event, data) => calls.push({ event, data }) };
  window.__megaCalls = calls;
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
}

export async function mountElement(element) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(element); });
  return container;
}

export async function mountPlacement(placement) {
  return mountElement(createElement(await placement.load()));
}

export async function unmount() {
  if (!root) return;
  await act(async () => { root.unmount(); });
  container.remove();
  root = null;
}

export const el = (prefix, name) => document.getElementById(`${prefix}-${name}`);
export const formOf = (prefix) => el(prefix, "first_name")?.closest("form") ?? null;
export const submitButton = (prefix) => formOf(prefix).querySelector("button");

const SETTERS = {
  INPUT: Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set,
  TEXTAREA: Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set,
  SELECT: Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set,
};

/** One change event with the whole value (paste-like), then blur. */
export async function setField(prefix, name, value) {
  const node = el(prefix, name);
  await act(async () => {
    SETTERS[node.tagName].call(node, value);
    node.dispatchEvent(new Event(node.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  });
  await act(async () => {
    node.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });
}

/** Types one character at a time, as a keyboard would, re-reading the formatted value each key. */
export async function typeChars(prefix, name, text) {
  const node = el(prefix, name);
  for (const ch of text) {
    await act(async () => {
      SETTERS[node.tagName].call(node, node.value + ch);
      node.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
}

export async function fillForm(prefix, overrides = {}) {
  const values = { ...VALID, ...overrides };
  for (const name of FIELD_NAMES) await setField(prefix, name, values[name]);
}

export async function clickSubmit(prefix, times = 1) {
  const button = submitButton(prefix);
  await act(async () => {
    for (let i = 0; i < times; i += 1) button.click();
  });
}

export async function pressKey(target, init) {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  await act(async () => { target.dispatchEvent(event); });
  return event;
}

export const domValues = (prefix) => Object.fromEntries(FIELD_NAMES.map((n) => [n, el(prefix, n).value]));
export const visibleFieldErrors = (prefix) =>
  FIELD_NAMES.filter((n) => document.getElementById(`${prefix}-${n}-error`));
export const leadRequests = () => globalThis.__lead.requests;
/** Lets pending promises and short timers settle without running timers to exhaustion. */
export async function settle(ms = 0) {
  await act(async () => { await new Promise((r) => setTimeout(r, ms)); });
}
export const megaCalls = () => window.__megaCalls.filter((c) => c.event === "form_submit");
export const dataLayerSubmits = () => window.dataLayer.filter((e) => e.event === "form_submit");
export const counts = () => [leadRequests().length, megaCalls().length, dataLayerSubmits().length];
export const isSuccess = (container) => container.textContent.includes("Inquiry received.");
export const submitAlert = (prefix) =>
  [...formOf(prefix).querySelectorAll('p[role="alert"]')].find((p) => !p.id) ?? null;

export function totalRealEgress() {
  const e = globalThis.__egress;
  return e.deniedFetch.length + e.xhr.length + e.beacon.length + e.sockets.length + e.windowOpen.length
    + e.resourceSrc.length + e.workers.length + e.host.length;
}
