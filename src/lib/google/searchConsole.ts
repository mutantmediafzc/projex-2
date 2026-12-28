import { googleAccessToken, SCOPES } from "@/lib/google/auth";

/** Server-only: Search Console Search Analytics for one client property. */

type Row = { keys?: string[]; clicks: number; impressions: number; ctr: number; position: number };

const ARABIC = /[\u0600-\u06FF]/;

async function query(property: string, body: Record<string, unknown>): Promise<Row[]> {
  const token = await googleAccessToken([SCOPES.searchConsole]);
  const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`;
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json()) as { rows?: Row[]; error?: { message?: string } };
  if (!response.ok) {
    const message = payload.error?.message ?? `HTTP ${response.status}`;
    if (response.status === 403) throw new Error(`Search Console: Cream has no access to ${property}. Give production@mutant.ae access to it in Search Console. (${message})`);
    throw new Error(`Search Console: ${message}`);
  }
  return payload.rows ?? [];
}

/** Every row for a dimension, paging past the 25,000-row limit. */
async function all(property: string, body: Record<string, unknown>, cap = 100_000) {
  const rows: Row[] = [];
  for (let startRow = 0; startRow < cap; startRow += 25_000) {
    const page = await query(property, { ...body, rowLimit: 25_000, startRow });
    rows.push(...page);
    if (page.length < 25_000) break;
  }
  return rows;
}

const round = (n: number, places = 1) => Math.round(n * 10 ** places) / 10 ** places;

/** One month (or part of a month) of Search Console figures, in the shape the report reads. */
export async function searchConsoleMonth(property: string, startDate: string, endDate: string) {
  const base = { startDate, endDate, type: "web", dataState: "all" };

  const [totals, daily, queries, pages, countries] = await Promise.all([
    query(property, { ...base }),
    query(property, { ...base, dimensions: ["date"], rowLimit: 400 }),
    all(property, { ...base, dimensions: ["query"] }),
    query(property, { ...base, dimensions: ["page"], rowLimit: 1000 }),
    query(property, { ...base, dimensions: ["country"], rowLimit: 250 }),
  ]);

  const total = totals[0] ?? { clicks: 0, impressions: 0, ctr: 0, position: 0 };
  const terms = queries.map((r) => ({ q: r.keys?.[0] ?? "", c: r.clicks, i: r.impressions, p: round(r.position) }));

  return {
    range: { startDate, endDate },
    days: daily.length,
    totals: { clicks: total.clicks, impressions: total.impressions, ctr: round(total.ctr * 100, 2), position: round(total.position) },
    daily: daily.map((r) => ({ d: r.keys?.[0], c: r.clicks, i: r.impressions, ctr: round(r.ctr * 100, 2), p: round(r.position) })),
    counts: {
      terms: terms.length,
      top10: terms.filter((t) => t.p <= 10).length,
      top3: terms.filter((t) => t.p <= 3).length,
      arabic: terms.filter((t) => ARABIC.test(t.q)).length,
      arabicImpressions: terms.filter((t) => ARABIC.test(t.q)).reduce((s, t) => s + t.i, 0),
    },
    terms,
    pages: pages.map((r) => ({ url: r.keys?.[0] ?? "", c: r.clicks, i: r.impressions, p: round(r.position) })),
    countries: countries.map((r) => ({ country: r.keys?.[0] ?? "", c: r.clicks, i: r.impressions, p: round(r.position) })),
  };
}

/** Clicks, impressions and position by device (desktop, mobile, tablet), for the Analytics tab. */
export async function searchConsoleDevices(property: string, startDate: string, endDate: string) {
  const rows = await query(property, { startDate, endDate, type: "web", dataState: "all", dimensions: ["device"] });
  return rows.map((r) => ({ device: r.keys?.[0] ?? "", c: r.clicks, i: r.impressions, p: round(r.position) }));
}

/** Google AI features (AI Overviews, AI Mode): the generativeAi scope added to the API on 9 Dec 2026. */
export async function searchConsoleAiMonth(property: string, startDate: string, endDate: string) {
  const base = { startDate, endDate, scope: "generativeAi", dataState: "all" };
  const [totals, pages, countries, queries, daily] = await Promise.all([
    query(property, { ...base }),
    query(property, { ...base, dimensions: ["page"], rowLimit: 1000 }),
    query(property, { ...base, dimensions: ["country"], rowLimit: 250 }),
    // The searches that showed the site in AI Overviews and AI Mode, where Google provides them.
    query(property, { ...base, dimensions: ["query"], rowLimit: 1000 }).catch(() => [] as Row[]),
    // Day by day, for the Analytics tab's AI chart.
    query(property, { ...base, dimensions: ["date"], rowLimit: 500 }).catch(() => [] as Row[]),
  ]);
  const total = totals[0] ?? { clicks: 0, impressions: 0, ctr: 0, position: 0 };
  const pageRows = pages.map((r) => ({ url: r.keys?.[0] ?? "", c: r.clicks, i: r.impressions }));
  const arabicPages = pageRows.filter((p) => /\/ar(\/|$)/.test(p.url));
  return {
    range: { startDate, endDate },
    totals: { clicks: total.clicks, impressions: total.impressions },
    daily: daily.map((r) => ({ d: r.keys?.[0] ?? "", c: r.clicks, i: r.impressions, ctr: round(r.ctr * 100, 2), p: round(r.position) })),
    pageCount: pageRows.length,
    arabicPageCount: arabicPages.length,
    arabicImpressions: arabicPages.reduce((s, p) => s + p.i, 0),
    pages: pageRows,
    countries: countries.map((r) => ({ country: r.keys?.[0] ?? "", c: r.clicks, i: r.impressions })),
    queries: queries.map((r) => ({ q: r.keys?.[0] ?? "", c: r.clicks, i: r.impressions, p: round(r.position) })),
  };
}

/** Properties the connected Google account can see, to help pick the right one in settings. */
export async function searchConsoleProperties() {
  const token = await googleAccessToken([SCOPES.searchConsole]);
  const response = await fetch("https://www.googleapis.com/webmasters/v3/sites", { headers: { Authorization: `Bearer ${token}` } });
  const payload = (await response.json()) as { siteEntry?: { siteUrl: string; permissionLevel: string }[] };
  return payload.siteEntry ?? [];
}
