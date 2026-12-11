// The actual legacy useMegaLeadForm().submit — the same function FormCard calls —
// exercised programmatically. Raw-type rejection happens before any (mocked)
// lead POST; response parsing is the real hook's. JSDOM, transport-inert.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { useMegaLeadForm } from "@/hooks/useMegaLeadForm";
import { PHONE_ERROR } from "@/lib/fields";
import { TEXT_LENGTH_ERROR } from "@/lib/formFields";
import { PRODUCT_OPTIONS } from "@/lib/content";
import {
  ACCEPTED, LEAD_KEYS, TEXT_FIELDS, jsonResponse, leadRequests, resetHarness, sized, totalRealEgress,
} from "./harness.mjs";

let submit;
let root;
let container;
function Probe() {
  submit = useMegaLeadForm().submit;
  return null;
}

beforeEach(async () => {
  resetHarness();
  globalThis.__lead.handler = ACCEPTED;
  container = document.createElement("div");
  root = createRoot(container);
  await act(async () => { root.render(createElement(Probe)); });
});
afterEach(async () => { await act(async () => root.unmount()); });
afterAll(() => expect(totalRealEgress()).toBe(0));

const payload = (overrides = {}) => ({
  firstName: "Test", lastName: "MEGA QA", email: "qatest+fixture@gomega.ai", phone: "(413) 412-3123",
  company: "Test MEGA QA", productNeeded: "Reclaimed Beams", projectNeeds: "AUTOMATED_QA_TEST hook fixture",
  smsConsent: false, smsConsentText: "Not provided", sms_consent: false, routeSlug: "/", ...overrides,
});

describe("required raw phone: primitive-type boundary", () => {
  const touches = { count: 0 };
  const touch = (ret) => () => { touches.count += 1; return ret; };
  const hostile = [
    ["number", 4134123123],
    ["bigint", 4134123123n],
    ["boolean true", true],
    ["boxed String", new String("4134123123")],
    ["array of string", ["4134123123"]],
    ["empty object", {}],
    ["toPrimitive object", { [Symbol.toPrimitive]: touch("4134123123") }],
    ["throwing toString/valueOf", { toString: () => { touches.count += 1; throw new Error("coerced"); }, valueOf: () => { touches.count += 1; throw new Error("coerced"); } }],
    ["string-like with methods", { length: 10, replace: touch("4134123123"), trim: touch("4134123123"), toString: touch("4134123123") }],
    ["String.prototype object", Object.create(String.prototype)],
    ["counting Proxy", new Proxy({}, { get: () => { touches.count += 1; return touch("4134123123"); } })],
    ["function", touch("4134123123")],
  ];

  it("rejects an omitted phone before any request", async () => {
    const data = payload();
    delete data.phone;
    await expect(submit(data)).rejects.toThrow("Invalid phone: Phone number is required.");
    expect(leadRequests().length).toBe(0);
  });

  it.each([["null", null], ["undefined", undefined], ["empty string", ""], ["whitespace", "   "]])(
    "rejects %s before any request",
    async (_label, value) => {
      await expect(submit(payload({ phone: value }))).rejects.toThrow("Invalid phone: Phone number is required.");
      expect(leadRequests().length).toBe(0);
    },
  );

  it.each(hostile)("rejects %s without coercing or calling methods", async (_label, value) => {
    touches.count = 0;
    await expect(submit(payload({ phone: value }))).rejects.toThrow(`Invalid phone: ${PHONE_ERROR}`);
    expect(touches.count).toBe(0);
    expect(leadRequests().length).toBe(0);
  });
});

describe("raw phone strings at the hook", () => {
  it.each(["+52 55 1234 5678", "4134123123 x45", "413-CALL-NOW", "41341231234", "2114123123", "4132113123", "4135550123", "1134123123"])(
    "rejects %j before any request",
    async (raw) => {
      await expect(submit(payload({ phone: raw }))).rejects.toThrow();
      expect(leadRequests().length).toBe(0);
    },
  );

  it.each([["+1 (413) 412-3123", "4134123123"], ["tel:413-412-3123", "4134123123"], ["+15555550100", "5555550100"], ["(555) 555-0100", "5555550100"]])(
    "accepts %j and posts national digits %j",
    async (raw, digits) => {
      await expect(submit(payload({ phone: raw }))).resolves.toEqual({ ok: true, id: "fixture-lead" });
      expect(leadRequests().length).toBe(1);
      expect(leadRequests()[0].body.form_data.phone).toBe(digits);
    },
  );
});

describe("email and name at the hook", () => {
  it.each([["boxed String", new String("qatest+fixture@gomega.ai")], ["number", 42], ["malformed", "qatest..fixture@gomega.ai"], ["Kelvin sign", "qatest@Kgomega.ai"]])(
    "rejects %s email before any request",
    async (_label, value) => {
      await expect(submit(payload({ email: value }))).rejects.toThrow();
      expect(leadRequests().length).toBe(0);
    },
  );

  it("trims and lowercases only the email domain", async () => {
    await submit(payload({ email: "  QATest+Fixture@GoMega.AI " }));
    expect(leadRequests()[0].body.form_data.email).toBe("QATest+Fixture@gomega.ai");
  });

  it.each([
    ["firstName", { firstName: "" }, "Invalid firstName: First name is required."],
    ["email", { email: "" }, "Invalid email: Email address is required."],
  ])("keeps the baseline missing-%s rejection", async (_l, o, message) => {
    await expect(submit(payload(o))).rejects.toThrow(message);
    expect(leadRequests().length).toBe(0);
  });
});

describe("real hook response parsing", () => {
  it.each([
    ["HTTP 500 with ok:true", () => jsonResponse({ ok: true }, 500), "HTTP error! status: 500"],
    ["HTTP 400", () => jsonResponse({ ok: false }, 400), "HTTP error! status: 400"],
    ["ok:false", () => jsonResponse({ ok: false }), "Submission rejected"],
    ["missing ok", () => jsonResponse({ id: "x" }), "Submission rejected"],
    ["null body", () => jsonResponse(null), "Submission rejected"],
    ["ok string", () => jsonResponse({ ok: "true" }), "Submission rejected"],
    ["non-JSON", () => new Response("<html>fixture</html>", { status: 200 }), "is not valid JSON"],
    ["network failure", () => Promise.reject(new TypeError("Failed to fetch")), "Failed to fetch"],
  ])("%s rejects after exactly one request", async (_label, handler, message) => {
    globalThis.__lead.handler = handler;
    await expect(submit(payload())).rejects.toThrow(message);
    expect(leadRequests().length).toBe(1);
  });

  it("confirmed {ok:true} resolves with the parsed body", async () => {
    await expect(submit(payload())).resolves.toEqual({ ok: true, id: "fixture-lead" });
    expect(leadRequests().length).toBe(1);
  });
});

// Director amendment 4e004c83: the four free-text fields and the product option
// are validated by the same declared-field module as the UI, before any request.
const TEXT_KEYS = TEXT_FIELDS.map((name) => LEAD_KEYS[name]);

describe("declared free-text fields at the hook", () => {
  const touches = { count: 0 };
  const touch = () => { touches.count += 1; return "AUTOMATED_QA_TEST"; };
  const nonStrings = [
    ["number", 42], ["boolean", true], ["boxed String", new String("AUTOMATED_QA_TEST")], ["array", ["AUTOMATED_QA_TEST"]],
    ["object", {}], ["toString object", { toString: touch, valueOf: touch, trim: touch }],
    ["counting Proxy", new Proxy({}, { get: () => { touches.count += 1; return touch; } })],
  ];

  it.each(TEXT_KEYS)("accepts %s at exactly 200 characters and posts it unchanged", async (key) => {
    await expect(submit(payload({ [key]: sized(200) }))).resolves.toEqual({ ok: true, id: "fixture-lead" });
    expect(leadRequests()[0].body.form_data[key]).toBe(sized(200));
  });

  it.each(TEXT_KEYS)("trims %s: 200 characters plus whitespace is accepted and posted trimmed", async (key) => {
    await submit(payload({ [key]: `\t ${sized(200)}  ` }));
    expect(leadRequests()[0].body.form_data[key]).toBe(sized(200));
  });

  it.each(TEXT_KEYS)("rejects %s at 201 characters before any request", async (key) => {
    await expect(submit(payload({ [key]: sized(201) }))).rejects.toThrow(`Invalid ${key}: ${TEXT_LENGTH_ERROR}`);
    expect(leadRequests().length).toBe(0);
  });

  it.each(TEXT_KEYS.flatMap((key) => [[key, "whitespace", "  \t "], [key, "empty", ""], [key, "null", null], [key, "undefined", undefined]]))(
    "rejects %s when %s",
    async (key, _label, value) => {
      await expect(submit(payload({ [key]: value }))).rejects.toThrow(`Invalid ${key}:`);
      expect(leadRequests().length).toBe(0);
    },
  );

  it.each(TEXT_KEYS)("rejects an omitted %s", async (key) => {
    const data = payload();
    delete data[key];
    await expect(submit(data)).rejects.toThrow(`Invalid ${key}:`);
    expect(leadRequests().length).toBe(0);
  });

  it.each(TEXT_KEYS.flatMap((key) => nonStrings.map(([label, value]) => [key, label, value])))(
    "rejects non-string %s (%s) without coercion",
    async (key, _label, value) => {
      touches.count = 0;
      await expect(submit(payload({ [key]: value }))).rejects.toThrow(`Invalid ${key}:`);
      expect(touches.count).toBe(0);
      expect(leadRequests().length).toBe(0);
    },
  );
});

describe("declared product option at the hook", () => {
  it.each(PRODUCT_OPTIONS)("accepts %j and posts it unchanged", async (option) => {
    await expect(submit(payload({ productNeeded: option }))).resolves.toEqual({ ok: true, id: "fixture-lead" });
    expect(leadRequests()[0].body.form_data.productNeeded).toBe(option);
  });

  it.each([
    ["undeclared", "Injected undeclared"], ["case variant", "reclaimed beams"], ["leading space", " Reclaimed Beams"],
    ["trailing space", "Reclaimed Beams "], ["empty", ""], ["null", null], ["undefined", undefined], ["number", 1],
    ["boxed String", new String("Reclaimed Beams")], ["array", ["Reclaimed Beams"]], ["object", { toString: () => "Reclaimed Beams" }],
  ])("rejects %s product value before any request", async (_label, value) => {
    await expect(submit(payload({ productNeeded: value }))).rejects.toThrow("Invalid productNeeded: Please select a product line.");
    expect(leadRequests().length).toBe(0);
  });
});

describe("accepted snapshot", () => {
  it("normalizes the seven fields in place and posts that same object, keeping metadata", async () => {
    const data = payload({
      firstName: " Test ", lastName: "MEGA QA ", email: " QATest@GoMega.AI", phone: "+1 413.412.3123",
      company: " Test MEGA QA", projectNeeds: " AUTOMATED_QA_TEST hook fixture ",
    });
    await submit(data);
    const expected = {
      firstName: "Test", lastName: "MEGA QA", email: "QATest@gomega.ai", phone: "4134123123", company: "Test MEGA QA",
      productNeeded: "Reclaimed Beams", projectNeeds: "AUTOMATED_QA_TEST hook fixture",
      smsConsent: false, smsConsentText: "Not provided", sms_consent: false, routeSlug: "/",
    };
    expect(data).toEqual(expected);
    expect(leadRequests()[0].body.form_data).toEqual(expected);
    expect(Object.keys(leadRequests()[0].body.form_data)).toEqual(Object.keys(expected));
  });

  it("reads each field once: an accessor cannot validate one value and serialize another", async () => {
    let reads = 0;
    const data = payload();
    Object.defineProperty(data, "company", {
      enumerable: true, configurable: true,
      get: () => { reads += 1; return reads === 1 ? "Test MEGA QA" : sized(201); },
    });
    await submit(data);
    expect(reads).toBe(1);
    expect(leadRequests()[0].body.form_data.company).toBe("Test MEGA QA");
  });

  it("a frozen submission object is rejected before any request", async () => {
    await expect(submit(Object.freeze(payload()))).rejects.toThrow(TypeError);
    expect(leadRequests().length).toBe(0);
  });

  it("an invalid field leaves the caller's object unmodified", async () => {
    const data = payload({ firstName: " Test ", phone: "+1 413 412 3123", company: sized(201) });
    const before = { ...data };
    await expect(submit(data)).rejects.toThrow("Invalid company:");
    expect(data).toEqual(before);
  });
});
