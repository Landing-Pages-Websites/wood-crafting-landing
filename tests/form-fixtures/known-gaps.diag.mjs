// HISTORICAL DIAGNOSTIC, kept unchanged in its assertions. In round 1 (8abff87)
// these inherited gaps were referred to the director (Atlas comment
// 0654b675-09eb-5ef2-847a-b959ae83132c) and this file failed 12/12 on the gap
// assertions (task evidence/fixtures-diagnostics-final.log). Director comment
// 4e004c83-c4d0-41db-8595-c94a226ecdaf authorized the fixes, so each test now
// asserts a fixed gap and is expected to PASS. amendments.test.mjs holds the
// full positive regressions. Run separately:
//   FIXTURE_INCLUDE='tests/form-fixtures/*.diag.mjs' vitest run --config tests/form-fixtures/vitest.config.mjs
import { act } from "react";
import {
  ACCEPTED, PLACEMENTS, clickSubmit, el, fillForm, leadRequests, mountPlacement, pressKey, resetHarness,
  setField, totalRealEgress, unmount,
} from "./harness.mjs";

// A failed precondition throws a distinct PRECONDITION error, so a failure that
// is NOT the gap itself is distinguishable in the report.
function precondition(ok, what) {
  if (!ok) throw new Error(`PRECONDITION FAILED (not the gap): ${what}`);
}

const OVER_200 = `Test${"A".repeat(197)}`;

beforeEach(resetHarness);
afterEach(unmount);
afterAll(() => precondition(totalRealEgress() === 0, "zero egress attempts"));

describe.each(PLACEMENTS)("$name form: formerly inherited gaps (fixed by amendment 4e004c83)", (placement) => {
  it("Forms 6: Enter during IME composition must not submit", async () => {
    await mountPlacement(placement);
    globalThis.__lead.handler = ACCEPTED;
    await fillForm(placement.prefix);
    const event = await pressKey(el(placement.prefix, "first_name"), { key: "Enter", isComposing: true });
    precondition(event.isComposing === true, "JSDOM carries isComposing");
    expect({ prevented: event.defaultPrevented, requests: leadRequests().length }).toEqual({ prevented: false, requests: 0 });
  });

  it("Forms 6 / Tracking: MegaTag envelope carries elementId and nested formData", async () => {
    await mountPlacement(placement);
    globalThis.__lead.handler = ACCEPTED;
    await fillForm(placement.prefix);
    await clickSubmit(placement.prefix);
    precondition(leadRequests().length === 1, "one accepted lead");
    const data = window.__megaCalls[0]?.data ?? {};
    expect({ hasElementId: "elementId" in data, hasFormData: typeof data.formData === "object" }).toEqual({ hasElementId: true, hasFormData: true });
  });

  it.each(["first_name", "last_name", "company"])("Forms 4c: %s over 200 characters is rejected", async (field) => {
    await mountPlacement(placement);
    globalThis.__lead.handler = ACCEPTED;
    await fillForm(placement.prefix, { [field]: OVER_200 });
    await clickSubmit(placement.prefix);
    expect(leadRequests().length).toBe(0);
  });

  it("Forms 4c: select value outside the declared options is rejected", async () => {
    await mountPlacement(placement);
    globalThis.__lead.handler = ACCEPTED;
    await fillForm(placement.prefix);
    const select = el(placement.prefix, "product_needed");
    await act(async () => { select.append(new Option("Injected undeclared", "Injected undeclared")); });
    await setField(placement.prefix, "product_needed", "Injected undeclared");
    precondition(select.value === "Injected undeclared", "undeclared option selected");
    await clickSubmit(placement.prefix);
    expect(leadRequests().length).toBe(0);
  });
});
