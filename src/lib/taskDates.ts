/**
 * Task due dates are often saved as a date with no time. Postgres stores those as
 * midnight UTC, which reads as 04:00 in Dubai. These helpers treat such values as
 * date-only so no fake time is shown.
 */

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** True for "yyyy-mm-dd" or a timestamp that is exactly midnight UTC. */
export function isDateOnly(value: string | null | undefined): boolean {
  if (!value) return false;
  if (DATE_ONLY.test(value)) return true;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  return date.getUTCHours() === 0 && date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0 && date.getUTCMilliseconds() === 0;
}

/** The calendar date of a value as a local Date at midnight (date-only values keep their written date). */
export function calendarDate(value: string): Date | null {
  if (DATE_ONLY.test(value)) return new Date(`${value}T00:00:00`);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  if (isDateOnly(value)) return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return date;
}

/** "31 Dec 2026" for date-only values, "31 Dec 2026, 14:30" otherwise. */
export function formatTaskDateTime(value: string | null | undefined, empty = ""): string {
  if (!value) return empty;
  const date = calendarDate(value);
  if (!date) return empty;
  const day = date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  if (isDateOnly(value)) return day;
  return `${day}, ${date.toLocaleTimeString("en-GB", { hour: "2-digit", hour12: true, minute: "2-digit" }).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase())}`;
}
