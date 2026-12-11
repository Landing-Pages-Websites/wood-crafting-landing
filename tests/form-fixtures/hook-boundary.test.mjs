// The actual legacy useMegaLeadForm().submit — the same function FormCard calls —
// exercised programmatically. Raw-type rejection happens before any (mocked)
// lead POST; response parsing is the real hook's. JSDOM, transport-inert.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { useMegaLeadForm } from "@/hooks/useMegaLeadForm";
import { ACCEPTED, jsonResponse, leadRequests, resetHarness, totalRealEgress } from "./harness.mjs";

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
    await expect(submit(data)).rejects.toThrow("Phone must be a valid 10-digit US number");
    expect(leadRequests().length).toBe(0);
  });

  it.each([["null", null], ["undefined", undefined], ["empty string", ""], ["whitespace", "   "]])(
    "rejects %s before any request",
    async (_label, value) => {
      await expect(submit(payload({ phone: value }))).rejects.toThrow("Phone must be a valid 10-digit US number");
      expect(leadRequests().length).toBe(0);
    },
  );

  it.each(hostile)("rejects %s without coercing or calling methods", async (_label, value) => {
    touches.count = 0;
    await expect(submit(payload({ phone: value }))).rejects.toThrow("Phone must be a valid 10-digit US number");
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

  it.each([["firstName", { firstName: "" }], ["email", { email: "" }]])("keeps the baseline missing-%s rejection", async (_l, o) => {
    await expect(submit(payload(o))).rejects.toThrow("firstName and email are required");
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
