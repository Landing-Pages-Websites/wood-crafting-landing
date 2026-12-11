// The declared lead-form fields: one validator and normalizer shared by the
// FormCard UI and the useMegaLeadForm submit boundary. Email and phone use the
// canonical rules in src/lib/fields.ts, which are never re-implemented here.
import {
  EMAIL_ERROR,
  PHONE_ERROR,
  isValidEmail,
  isValidPhone,
  normalizeEmail,
  phoneDigits,
} from "@/lib/fields";
import { PRODUCT_OPTIONS } from "@/lib/content";

/** Longest accepted free-text value, in characters after trimming. Longer text is rejected, never truncated. */
const TEXT_MAX_LENGTH = 200;
export const TEXT_LENGTH_ERROR = `Please keep this to ${TEXT_MAX_LENGTH} characters or fewer.`;

const isTextWithinLimit = (value: unknown): boolean =>
  typeof value === "string" && [...value.trim()].length <= TEXT_MAX_LENGTH;

// Exact membership: no trimming or case folding into an allowed option.
const isDeclaredOption = (value: unknown): boolean =>
  typeof value === "string" && PRODUCT_OPTIONS.includes(value);

// Every check judges the raw value by type first, so a non-string is rejected
// without being coerced or having its methods called. A kind without its own
// invalidError reports the field's required-field copy.
const KINDS = {
  text: { isValid: isTextWithinLimit, normalize: (value: string) => value.trim(), invalidError: TEXT_LENGTH_ERROR },
  email: { isValid: isValidEmail, normalize: normalizeEmail, invalidError: EMAIL_ERROR },
  phone: { isValid: isValidPhone, normalize: phoneDigits, invalidError: PHONE_ERROR },
  option: { isValid: isDeclaredOption, normalize: (value: string) => value, invalidError: undefined },
};

// Form order, DOM name, camelCase payload key and required-field copy.
export const LEAD_FIELDS = [
  { key: "firstName", name: "first_name", kind: "text", requiredError: "First name is required." },
  { key: "lastName", name: "last_name", kind: "text", requiredError: "Last name is required." },
  { key: "email", name: "email", kind: "email", requiredError: "Email address is required." },
  { key: "phone", name: "phone", kind: "phone", requiredError: "Phone number is required." },
  { key: "company", name: "company", kind: "text", requiredError: "Company or organization is required." },
  { key: "productNeeded", name: "product_needed", kind: "option", requiredError: "Please select a product line." },
  { key: "projectNeeds", name: "project_needs", kind: "text", requiredError: "Please describe your project needs and quantity." },
] as const satisfies readonly { key: string; name: string; kind: keyof typeof KINDS; requiredError: string }[];

type LeadField = (typeof LEAD_FIELDS)[number];
export type LeadFieldName = LeadField["name"];

const isMissing = (value: unknown): boolean =>
  value === undefined || value === null || (typeof value === "string" && value.trim() === "");

function fieldError(field: LeadField, value: unknown): string | undefined {
  if (isMissing(value)) return field.requiredError;
  const kind = KINDS[field.kind];
  return kind.isValid(value) ? undefined : (kind.invalidError ?? field.requiredError);
}

const FIELDS_BY_NAME = Object.fromEntries(LEAD_FIELDS.map((field) => [field.name, field])) as Record<
  LeadFieldName,
  LeadField
>;

/** Inline error for one UI control, or undefined when its value is accepted. */
export function leadFieldError(name: LeadFieldName, value: unknown): string | undefined {
  return fieldError(FIELDS_BY_NAME[name], value);
}

/** Programmatic submit boundary: rejects unless all seven declared fields are
 *  valid, then normalizes them IN PLACE as plain data properties, so the
 *  caller's object becomes the accepted snapshot that is serialized and sent.
 *  Each value is read once, so an accessor cannot pass validation with one
 *  value and be sent with another; a frozen object is rejected. */
export function acceptLeadFields(formData: Record<string, unknown>): void {
  const values = LEAD_FIELDS.map((field) => formData[field.key]);
  LEAD_FIELDS.forEach((field, i) => {
    const error = fieldError(field, values[i]);
    if (error) throw new Error(`Invalid ${field.key}: ${error}`);
  });
  LEAD_FIELDS.forEach((field, i) => {
    const value = KINDS[field.kind].normalize(values[i] as string);
    Object.defineProperty(formData, field.key, { value, enumerable: true, writable: true, configurable: true });
  });
}

/** The seven business fields, in form order, of a submission acceptLeadFields has normalized. */
export function pickLeadFields(submission: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(LEAD_FIELDS.map((field) => [field.key, submission[field.key]]));
}
