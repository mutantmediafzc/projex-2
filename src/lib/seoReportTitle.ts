import { monthLabel } from "@/lib/seoArticles";

/** "BID LLC 01-30 November 2026 SEO & GEO Report" (a month in progress runs to yesterday). */
export function defaultTitle(clientName: string, month: string) {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const today = new Date();
  const isCurrent = today.getFullYear() === y && today.getMonth() + 1 === m;
  const end = isCurrent ? Math.max(1, today.getDate() - 1) : last;
  return `${clientName} 01-${String(end).padStart(2, "0")} ${monthLabel(month)} SEO & GEO Report`;
}
