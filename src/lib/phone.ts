import { parsePhoneNumberFromString } from "libphonenumber-js/min";

/**
 * Normalizes user-typed phone numbers to E.164 (+16125551234).
 * Defaults to the US so staff can type "612-555-1234".
 * Returns null when the number isn't a valid, textable phone number.
 */
export function toE164(input: string, defaultCountry: "US" = "US"): string | null {
  const parsed = parsePhoneNumberFromString(input.trim(), defaultCountry);
  if (!parsed || !parsed.isValid()) return null;
  return parsed.number;
}

/** "+16125551234" → "(612) 555-1234" for display. */
export function formatPhone(e164: string): string {
  const parsed = parsePhoneNumberFromString(e164);
  return parsed ? parsed.formatNational() : e164;
}

/** Shows only the last two digits, e.g. "••• •• 34". */
export function maskPhone(e164: string): string {
  return `••• ••• ••${e164.slice(-2)}`;
}
