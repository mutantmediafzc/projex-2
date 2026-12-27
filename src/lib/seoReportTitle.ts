import { monthLabel } from "@/lib/seoArticles";

/** "01-30 November 2026" (a month in progress runs to yesterday). */
export function reportPeriod(month: string) {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const today = new Date();
  const isCurrent = today.getFullYear() === y && today.getMonth() + 1 === m;
  const end = isCurrent ? Math.max(1, today.getDate() - 1) : last;
  return `01-${String(end).padStart(2, "0")} ${monthLabel(month)}`;
}

/** "BID LLC 01-30 November 2026 SEO & GEO Report" (a month in progress runs to yesterday). */
export function defaultTitle(clientName: string, month: string) {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const today = new Date();
  const isCurrent = today.getFullYear() === y && today.getMonth() + 1 === m;
  const end = isCurrent ? Math.max(1, today.getDate() - 1) : last;
  return `${clientName} 01-${String(end).padStart(2, "0")} ${monthLabel(month)} SEO & GEO Report`;
}

/** "01-27 December 2026": the days a report covers. `through` (YYYY-MM-DD) is the last day its figures reach; without it, the whole month, or to yesterday while the month is running. */
export function periodLabel(month: string, through?: string | null) {
  if (!through || through.slice(0, 7) !== month) return reportPeriod(month);
  return `01-${through.slice(8, 10)} ${monthLabel(month)}`;
}

/**
 * A stored report title with its period brought up to date: "Client 01-31 December 2026 … Report" becomes
 * "Client 01-27 December 2026 … Report" when the figures only reach the 27th. A renamed title without a period is left alone.
 */
export function liveTitle(stored: string | null | undefined, fallback: string, month: string, through?: string | null) {
  const title = stored?.trim() || fallback;
  const period = periodLabel(month, through);
  const pattern = new RegExp(`\\b(01-\\d{2} )?${monthLabel(month)}\\b`);
  return pattern.test(title) ? title.replace(pattern, period) : title;
}
