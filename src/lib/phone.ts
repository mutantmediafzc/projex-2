import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";
import { COUNTRY_ISO } from "@/lib/countryIso";

/**
 * Reads a phone number typed in any common way (+971…, 00971…, 050…) using the person's
 * country for numbers without a country code. Returns null when it isn't a valid number.
 */
export function parsePhone(raw: string | null | undefined, countryName?: string | null) {
  const text = (raw ?? "").trim().replace(/^00/, "+");
  if (!text) return null;
  const country = countryName ? (COUNTRY_ISO[countryName] as CountryCode | undefined) : undefined;
  const parsed = parsePhoneNumberFromString(text, country);
  if (!parsed || !parsed.isValid()) return null;
  return {
    e164: parsed.number as string,
    display: parsed.formatInternational(),
    national: parsed.nationalNumber as string,
    callingCode: Number(parsed.countryCallingCode),
  };
}
