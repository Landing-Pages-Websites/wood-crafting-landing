// Seven-field inventory, attributes, payload mapping and envelope, anchored to
// baseline 3a5369346b06381367a52e8111eb34acfafc1839. Mounted DOM fixture (JSDOM).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { EMAIL_PATTERN, PHONE_PATTERN } from "@/lib/fields";
import { FORM } from "@/lib/content";
import { SiteFooter } from "@/components/SiteFooter";
import PrivacyPage from "@/app/privacy/page";
import {
  ACCEPTED, FIELD_NAMES, PLACEMENTS, VALID, clickSubmit, fillForm, formOf,
  leadRequests, mountElement, mountPlacement, resetHarness, submitButton, totalRealEgress, unmount,
} from "./harness.mjs";

const BASELINE_OPTIONS = ["", "Reclaimed Beams", "Siding & Paneling", "Reclaimed Barn Board", "Reclaimed Corral Fencing", "Not sure", "Multiple products"];
const BASELINE_CONTROLS = [
  { name: "first_name", tag: "INPUT", type: "text", autocomplete: "given-name", placeholder: "First name" },
  { name: "last_name", tag: "INPUT", type: "text", autocomplete: "family-name", placeholder: "Last name" },
  { name: "email", tag: "INPUT", type: "email", autocomplete: "email", placeholder: "Work email" },
  { name: "phone", tag: "INPUT", type: "tel", autocomplete: "tel", placeholder: "Phone (10 digits)" },
  { name: "company", tag: "INPUT", type: "text", autocomplete: "organization", placeholder: "Company / Organization" },
  { name: "product_needed", tag: "SELECT", type: "select-one", autocomplete: null, placeholder: null },
  { name: "project_needs", tag: "TEXTAREA", type: "textarea", autocomplete: null, placeholder: "Project details: scope, rough quantities, timeline" },
];
const BASELINE_HEADINGS = { hero: "Tell us what you're building", quote: "Scope your project" };
const PAYLOAD_KEYS = ["customer_id", "site_id", "source_provider", "form_data", "url", "referrer_url", "session_id", "visitor_id",
  "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "gbraid", "wbraid", "fbclid", "fbp", "fbc"];
const FORM_DATA_KEYS = ["firstName", "lastName", "email", "phone", "company", "productNeeded", "projectNeeds", "smsConsent", "smsConsentText", "sms_consent", "routeSlug"];

const LEAD_SNAPSHOT = {
  firstName: VALID.first_name, lastName: VALID.last_name, email: VALID.email, phone: "4134123123",
  company: VALID.company, productNeeded: VALID.product_needed, projectNeeds: VALID.project_needs,
};

// Verified HTTP 200 Contact Us destination linked from the customer homepage; /contact-us returns 404.
const CONTACT_URL = "https://www.woodcraftingllc.com/request-a-quote-1";

const sha256 = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

beforeEach(resetHarness);
afterEach(unmount);
afterAll(() => expect(totalRealEgress()).toBe(0));

describe.each(PLACEMENTS)("$name form: inventory and attributes", (placement) => {
  it("keeps seven required controls in baseline order, types, names and options", async () => {
    await mountPlacement(placement);
    const controls = [...formOf(placement.prefix).elements].filter((c) => c.name);
    expect(controls.map((c) => c.name)).toEqual(FIELD_NAMES);
    controls.forEach((control, i) => {
      const expected = BASELINE_CONTROLS[i];
      expect(control.tagName).toBe(expected.tag);
      expect(control.type).toBe(expected.type);
      expect(control.required).toBe(true);
      expect(control.getAttribute("autocomplete")).toBe(expected.autocomplete);
      expect(control.getAttribute("placeholder")).toBe(expected.placeholder);
    });
    const select = controls[5];
    expect([...select.options].map((o) => o.value)).toEqual(BASELINE_OPTIONS);
    expect(select.options[0].textContent).toBe("Product needed");
  });

  it("uses the canonical email/phone attributes and no native submit control", async () => {
    await mountPlacement(placement);
    const form = formOf(placement.prefix);
    expect(form.querySelector('[name="email"]').getAttribute("pattern")).toBe(EMAIL_PATTERN);
    expect(form.querySelector('[name="phone"]').getAttribute("pattern")).toBe(PHONE_PATTERN);
    expect(form.querySelector('[name="phone"]').getAttribute("inputmode")).toBe("tel");
    expect(form.noValidate).toBe(true);
    expect(form.getAttribute("aria-label")).toBe("Request a project quote");
    expect(form.querySelectorAll('[type="submit"]').length).toBe(0);
    expect(submitButton(placement.prefix).getAttribute("type")).toBe("button");
    expect(submitButton(placement.prefix).textContent).toBe("Get Project Pricing & Availability");
  });

  it("keeps baseline heading copy and shows a working Privacy Policy link inside the form", async () => {
    await mountPlacement(placement);
    const form = formOf(placement.prefix);
    expect(form.querySelector(".eyebrow").textContent).toBe("Request a project quote");
    expect(form.querySelector("h3").textContent).toBe(BASELINE_HEADINGS[placement.prefix]);
    const links = [...form.querySelectorAll("a")];
    expect(links.map((a) => [a.getAttribute("href"), a.textContent])).toEqual([["/privacy", "Privacy Policy"]]);
    expect(form.textContent).not.toContain("No spam");
    expect(form.textContent).not.toMatch(/sms|text messag/i);
  });

  it("maps DOM fields to the baseline camelCase payload with false/no-consent SMS metadata", async () => {
    await mountPlacement(placement);
    globalThis.__lead.handler = ACCEPTED;
    await fillForm(placement.prefix);
    await clickSubmit(placement.prefix);
    expect(leadRequests().length).toBe(1);
    const [{ url, method, body }] = leadRequests();
    expect(url).toBe("https://analytics.gomega.ai/submission/submit");
    expect(method).toBe("POST");
    expect(Object.keys(body)).toEqual(PAYLOAD_KEYS);
    expect(body.customer_id === FORM.customerId && body.site_id === FORM.siteId).toBe(true);
    expect(body.source_provider === FORM.sourceProvider).toBe(true);
    expect(body.url).toBe("https://fixture.invalid/");
    expect(Object.keys(body.form_data)).toEqual(FORM_DATA_KEYS);
    expect(body.form_data).toEqual({
      firstName: VALID.first_name, lastName: VALID.last_name, email: VALID.email, phone: "4134123123",
      company: VALID.company, productNeeded: VALID.product_needed, projectNeeds: VALID.project_needs,
      smsConsent: false, smsConsentText: "Not provided", sms_consent: false, routeSlug: "/",
    });
  });

  it("emits the success-gated envelope once per channel (form_submit); dataLayer keeps the baseline shape", async () => {
    await mountPlacement(placement);
    globalThis.__lead.handler = ACCEPTED;
    await fillForm(placement.prefix);
    const formId = formOf(placement.prefix).id;
    await clickSubmit(placement.prefix);
    // Director amendment 4e004c83: elementId + nested seven-field formData added to MegaTag only.
    expect(window.__megaCalls).toEqual([{
      event: "form_submit",
      data: { form_id: placement.prefix, form_route: "/", elementId: formId, formData: LEAD_SNAPSHOT },
    }]);
    expect(window.dataLayer).toEqual([{ event: "form_submit", form_id: placement.prefix, form_route: "/" }]);
  });

  it("passes captured attribution through unchanged", async () => {
    window.history.replaceState(null, "", "/?utm_source=fixture_src&utm_medium=fixture_med&gclid=FIXTURE_GCLID");
    await mountPlacement(placement);
    globalThis.__lead.handler = ACCEPTED;
    await fillForm(placement.prefix);
    await clickSubmit(placement.prefix);
    const [{ body }] = leadRequests();
    expect([body.utm_source, body.utm_medium, body.gclid, body.fbclid]).toEqual(["fixture_src", "fixture_med", "FIXTURE_GCLID", null]);
    expect(body.form_data.routeSlug).toBe("/");
  });
});

describe("footer and /privacy page", () => {
  it("SiteFooter shows a Privacy Policy link to /privacy and keeps copyright/contact", async () => {
    const container = await mountElement(createElement(SiteFooter));
    const link = [...container.querySelectorAll("a")].find((a) => a.textContent === "Privacy Policy");
    expect(link?.getAttribute("href")).toBe("/privacy");
    expect(container.textContent).toContain("Wood Crafting LLC. All rights reserved.");
    expect(container.querySelector('a[href="mailto:info@woodcraftingllc.com"]')).not.toBeNull();
  });

  it("/privacy names Wood Crafting LLC, all seven required inputs and truthful policy sections", async () => {
    const container = await mountElement(createElement(PrivacyPage));
    const text = container.textContent;
    expect(text).toContain("Wood Crafting LLC");
    const items = [...container.querySelectorAll("li")].map((li) => li.textContent);
    expect(items).toEqual(["First name", "Last name", "Work email address", "Phone number", "Company or organization",
      "Product needed", "Project details, such as scope, rough quantities, and timeline"]);
    expect(text).toContain("Every field is required");
    expect(text).not.toMatch(/optional phone|consent checkbox|opt-in|guarantee/i);
    for (const phrase of ["respond to inquiries, prepare quotes", "service providers that support hosting, analytics",
      "reasonable safeguards", "access, correction, or deletion", "device, browser, usage, referral, and cookie information"]) {
      expect(text).toContain(phrase);
    }
    const hrefs = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual([CONTACT_URL, "/", "/terms-of-service", "/privacy-policy"]);
  });

  it("/privacy contact link targets the live first-party Contact Us page, not the 404 /contact-us", async () => {
    const container = await mountElement(createElement(PrivacyPage));
    const contact = [...container.querySelectorAll("a")].find((a) => a.textContent === "Wood Crafting's contact page");
    expect(contact?.getAttribute("href")).toBe(CONTACT_URL);
  });
});

describe("source integrity", () => {
  it("src/lib/fields.ts is the canonical lp-starter copy", () => {
    expect(sha256("src/lib/fields.ts")).toBe("710e8919558be6ab77f4d730cc6efdb915cbf961bc78333628b97afa8b191fc6");
  });
  it("existing compliance routes are byte-identical to baseline", () => {
    expect(sha256("src/app/privacy-policy/page.tsx")).toBe("b85133ea3c27d50d3edd6d0ede641ba491b5ff4b6652668425fa9891cf393015");
    expect(sha256("src/app/terms-of-service/page.tsx")).toBe("dd8e12efab4383d26d467d195c0132a85949b85a781df4d238d09bec10004d99");
  });
});
