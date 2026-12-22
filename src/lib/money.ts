/**
 * Money in Cream: UAE dirham amounts use the Dirham sign (U+20C3) and thousands commas,
 * e.g. "⃃ 6,000" or "⃃ 6,000.50". Other currencies keep their code ("USD 1,200").
 * The sign renders through the "Dirham-Sans" web font (globals.css) until system fonts include it.
 */
export const DIRHAM_SIGN = "\u20C3";

type Decimals = "auto" | 0 | 2;

/** 6000 -> "6,000"; 6000.5 -> "6,000.50". "auto" shows fils only when there are any. */
export function formatAmount(amount: number | string | null | undefined, decimals: Decimals = "auto"): string {
  const value = Math.abs(Number(amount) || 0);
  const hasFils = Math.round(value * 100) % 100 !== 0;
  const min = decimals === "auto" ? (hasFils ? 2 : 0) : decimals;
  const max = decimals === "auto" ? 2 : decimals;
  return value.toLocaleString("en-US", { minimumFractionDigits: min, maximumFractionDigits: max });
}

/** The currency mark to show: the Dirham sign for AED, otherwise the ISO code. */
export function currencyMark(currency?: string | null): string {
  const code = (currency || "AED").toUpperCase();
  return code === "AED" ? DIRHAM_SIGN : code;
}

/** "⃃ 6,000" (AED) or "USD 6,000". Negative amounts get a leading minus. */
export function formatMoney(amount: number | string | null | undefined, currency: string | null = "AED", decimals: Decimals = "auto"): string {
  const sign = (Number(amount) || 0) < 0 ? "-" : "";
  return `${sign}${currencyMark(currency)}\u00A0${formatAmount(amount, decimals)}`;
}
