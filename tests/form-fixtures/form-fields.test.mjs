// Phone/email/required matrix on BOTH actual placements through the actual
// FormCard + legacy hook. Mounted DOM fixture (JSDOM); every number and address
// is fixture-only and reaches nothing but the mocked lead handler.
import { EMAIL_ERROR, PHONE_ERROR, formatPhone } from "@/lib/fields";
import {
  ACCEPTED, FIELD_NAMES, PLACEMENTS, VALID, clickSubmit, dataLayerSubmits, el, fillForm, isSuccess,
  leadRequests, megaCalls, mountPlacement, resetHarness, totalRealEgress, typeChars, unmount, visibleFieldErrors,
} from "./harness.mjs";

const VALID_PHONES = [
  ["4134123123", "(413) 412-3123", "4134123123"],
  ["(413) 412-3123", "(413) 412-3123", "4134123123"],
  ["413-412-3123", "(413) 412-3123", "4134123123"],
  ["413.412.3123", "(413) 412-3123", "4134123123"],
  ["+1 (413) 412-3123", "(413) 412-3123", "4134123123"],
  ["+14134123123", "(413) 412-3123", "4134123123"],
  ["1 413 412 3123", "(413) 412-3123", "4134123123"],
  ["tel:+1-413-412-3123", "(413) 412-3123", "4134123123"],
  ["+15555550100", "(555) 555-0100", "5555550100"],
  ["(555) 555-0100", "(555) 555-0100", "5555550100"],
];
// Characters a NANP number cannot contain, a foreign code, or too many digits: shown exactly as typed.
const UNCHANGED_INVALID = [
  "+52 55 1234 5678", "+44 20 7946 0958", "011 52 55 1234 5678", "41341231234", "141341231234",
  "413-412-3123 x45", "413-412-3123 ext 45", "4134123123#45", "413-CALL-NOW", "four one three",
  "call 4134123123", "4134123123 please", "+1 413 412 3123 4",
];
const N = ["2", "3", "4", "5", "6", "7", "8", "9"];
const N11_AREA = N.map((d) => `${d}114123123`);
const N11_EXCHANGE = N.map((d) => `413${d}113123`);
const FICTIONAL = ["4135550100", "4135550123", "4135550199", "5555550101", "5555550199"];
const OTHER_INVALID = ["0134123123", "1134123123", "4130123123", "4131123123", "413412312", "(413) 412-312"];
const FORMATTED_INVALID = [
  ...N11_AREA, ...N11_EXCHANGE, ...N11_AREA.map((p) => `+1${p}`), ...N11_EXCHANGE.map((p) => `+1 ${p}`),
  ...FICTIONAL, ...FICTIONAL.map((p) => `+1${p}`), "+1 (413) 555-0150", ...OTHER_INVALID,
];

const LOCAL_64 = `qatest+fixture${"x".repeat(50)}`;
const LABEL_63 = "g".repeat(63);
const VALID_EMAILS = [
  ["qatest+fixture@gomega.ai", "qatest+fixture@gomega.ai"],
  ["QATest+Fixture@GoMega.AI", "QATest+Fixture@gomega.ai"],
  ["  qatest+fixture@gomega.ai  ", "qatest+fixture@gomega.ai"],
  ["qatest.fixture-1_x%y@mail.gomega.ai", "qatest.fixture-1_x%y@mail.gomega.ai"],
  [`${LOCAL_64}@gomega.ai`, `${LOCAL_64}@gomega.ai`],
  [`qatest+fixture@${LABEL_63}.ai`, `qatest+fixture@${LABEL_63}.ai`],
];
const INVALID_EMAILS = [
  "plainaddress", "@gomega.ai", "qatest+fixture@", "qatest+fixture@gomega", "qatest+fixture@gomega.a",
  "qatest..fixture@gomega.ai", ".qatest@gomega.ai", "qatest.@gomega.ai", "qatest@-gomega.ai", "qatest@gomega-.ai",
  "qatest@gomega..ai", "qatest@.gomega.ai", "qatest@gomega.ai.", "qa test@gomega.ai", "qatest@go mega.ai",
  "qatest@gomega.ai@gomega.ai", "qatest+fixture@gomega.a1", "qatestK@gomega.ai", "qatest@Kgomega.ai",
  "qatest@gömega.ai", `${LOCAL_64}x@gomega.ai`, `qatest@${"g".repeat(64)}.ai`,
  `${LOCAL_64}@${`${"a".repeat(63)}.`.repeat(3)}gomega.ai`, "qatest(fixture)@gomega.ai", "qatest+fixture@gomega_ai.ai",
];

beforeEach(resetHarness);
afterEach(unmount);
afterAll(() => expect(totalRealEgress()).toBe(0));

async function submitWith(placement, overrides) {
  const container = await mountPlacement(placement);
  globalThis.__lead.handler = ACCEPTED;
  await fillForm(placement.prefix, overrides);
  await clickSubmit(placement.prefix);
  return container;
}

function expectRejectedOnlyBy(placement, field, message) {
  expect(leadRequests().length).toBe(0);
  expect(visibleFieldErrors(placement.prefix)).toEqual([field]);
  if (message) expect(document.getElementById(`${placement.prefix}-${field}-error`).textContent).toBe(message);
  expect(megaCalls().length + dataLayerSubmits().length).toBe(0);
}

describe.each(PLACEMENTS)("$name form: phone", (placement) => {
  it.each(VALID_PHONES)("accepts %j, displays %j, posts %j", async (raw, shown, posted) => {
    const container = await mountPlacement(placement);
    globalThis.__lead.handler = ACCEPTED;
    await fillForm(placement.prefix, { phone: raw });
    expect(el(placement.prefix, "phone").value).toBe(shown);
    await clickSubmit(placement.prefix);
    expect(leadRequests().length).toBe(1);
    expect(leadRequests()[0].body.form_data.phone).toBe(posted);
    expect(isSuccess(container)).toBe(true);
    expect([megaCalls().length, dataLayerSubmits().length]).toEqual([1, 1]);
  });

  it.each(UNCHANGED_INVALID)("rejects %j and leaves it exactly as typed", async (raw) => {
    await submitWith(placement, { phone: raw });
    expect(el(placement.prefix, "phone").value).toBe(raw);
    expectRejectedOnlyBy(placement, "phone", PHONE_ERROR);
  });

  it.each(FORMATTED_INVALID)("rejects %j (N11 / fictional / invalid block or length)", async (raw) => {
    await submitWith(placement, { phone: raw });
    expect(el(placement.prefix, "phone").value).toBe(formatPhone(raw));
    expectRejectedOnlyBy(placement, "phone", PHONE_ERROR);
  });
});

// Typed key by key the formatter re-applies each keystroke; once the text stops
// being a NANP number it is left exactly as it stands (never truncated to valid).
const TYPED = [
  ["+1 (413) 412-3123", "(413) 412-3123", true],
  ["4134123123", "(413) 412-3123", true],
  ["+15555550100", "(555) 555-0100", true],
  ["413-412-3123 x45", "(413) 412-3123x45", false],
  ["+52 55 1234 5678", "+52 55 1234 5678", false],
  ["41341231234", "(413) 412-31234", false],
];

describe.each(PLACEMENTS)("$name form: phone typed key by key", (placement) => {
  it.each(TYPED)("typing %j shows %j (valid=%s)", async (text, shown, valid) => {
    const container = await mountPlacement(placement);
    globalThis.__lead.handler = ACCEPTED;
    await fillForm(placement.prefix, { phone: "" });
    await typeChars(placement.prefix, "phone", text);
    expect(el(placement.prefix, "phone").value).toBe(shown);
    await clickSubmit(placement.prefix);
    expect(leadRequests().length).toBe(valid ? 1 : 0);
    expect(isSuccess(container)).toBe(valid);
    if (!valid) expectRejectedOnlyBy(placement, "phone", PHONE_ERROR);
  });
});

describe.each(PLACEMENTS)("$name form: email", (placement) => {
  it.each(VALID_EMAILS)("accepts %j and posts %j", async (raw, posted) => {
    await submitWith(placement, { email: raw });
    expect(leadRequests().length).toBe(1);
    expect(leadRequests()[0].body.form_data.email).toBe(posted);
  });

  it.each(INVALID_EMAILS)("rejects %j with a valid phone and other fields", async (raw) => {
    await submitWith(placement, { email: raw });
    expect(el(placement.prefix, "email").value).toBe(raw);
    expectRejectedOnlyBy(placement, "email", EMAIL_ERROR);
  });
});

describe.each(PLACEMENTS)("$name form: required inputs", (placement) => {
  it.each(FIELD_NAMES)("rejects an empty %s while every other input is valid, and focuses it", async (field) => {
    await submitWith(placement, { [field]: "" });
    expectRejectedOnlyBy(placement, field);
    expect(document.activeElement).toBe(el(placement.prefix, field));
  });

  it.each(FIELD_NAMES.filter((f) => f !== "product_needed"))("rejects whitespace-only %s", async (field) => {
    await submitWith(placement, { [field]: "   " });
    expectRejectedOnlyBy(placement, field);
  });

  it("rejects an all-empty form with every field flagged and no request", async () => {
    const container = await mountPlacement(placement);
    globalThis.__lead.handler = ACCEPTED;
    await clickSubmit(placement.prefix);
    expect(leadRequests().length).toBe(0);
    expect(visibleFieldErrors(placement.prefix)).toEqual(FIELD_NAMES);
    expect(isSuccess(container)).toBe(false);
  });
});

it("fixture identities are synthetic", () => {
  expect(VALID.email).toBe("qatest+fixture@gomega.ai");
  expect(VALID.project_needs).toContain("AUTOMATED_QA_TEST");
});
