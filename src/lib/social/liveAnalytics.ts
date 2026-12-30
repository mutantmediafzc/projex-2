import { rangeDetail, rangeExtraSeries, rangeFigures, rangeSeries, reportPlatforms } from "@/lib/social/insights";

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Live figures from a social calendar's connected accounts for from..to (YYYY-MM-DD) and the same number of days
 * before: the internal Analytics tab and the client portal's Analytics both read this.
 */
export async function liveSocialAnalytics(id: string, from: string, to: string, part?: string | null): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
    return { status: 400, body: { error: "Pick a start and end date." } };
  }
  const start = Date.parse(`${from}T00:00:00Z`);
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - start) / DAY) + 1;
  if (days > 400) return { status: 400, body: { error: "Pick a period of 13 months or less." } };
  // The extra chart lines load on their own request, after the figures, so the page isn't held up by them.
  if (part === "extra") return { status: 200, body: { extra: await rangeExtraSeries(id, from, to) } };
  const prevFrom = iso(start - days * DAY);
  const prevTo = iso(start - DAY);
  const [platforms, current, previous, series, detail] = await Promise.all([
    reportPlatforms(id),
    rangeFigures(id, from, to),
    rangeFigures(id, prevFrom, prevTo),
    rangeSeries(id, from, to),
    rangeDetail(id, from, to),
  ]);
  return { status: 200, body: { platforms: platforms.map((p) => p.platform), from, to, previousFrom: prevFrom, previousTo: prevTo, current, previous, series, detail } };
}
