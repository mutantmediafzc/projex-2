/** Day, week or fortnight buckets covering from..to (YYYY-MM-DD), so a chart has at most about 31 points. */
export type TrendBucket = { from: string; to: string };

export function trendBuckets(from: string, to: string): TrendBucket[] {
  const DAY = 86_400_000;
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  const days = Math.round((end - start) / DAY) + 1;
  const size = days <= 31 ? 1 : days <= 93 ? 7 : 14;
  const out: TrendBucket[] = [];
  for (let t = start; t <= end; t += size * DAY) {
    out.push({ from: new Date(t).toISOString().slice(0, 10), to: new Date(Math.min(t + (size - 1) * DAY, end)).toISOString().slice(0, 10) });
  }
  return out;
}

/** Adds daily values into the buckets. */
export function intoBuckets(list: TrendBucket[], daily: { d: string; v: number }[]) {
  const values = list.map(() => 0);
  for (const { d, v } of daily) {
    const i = list.findIndex((b) => d >= b.from && d <= b.to);
    if (i >= 0) values[i] += v;
  }
  return values;
}
