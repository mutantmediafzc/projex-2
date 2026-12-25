/**
 * Builds everything the monthly SEO & GEO report shows from saved seo_monthly_data rows.
 * Pure functions: used by the report page (browser) and the written-summary route (server).
 */

export type Term = { q: string; c: number; i: number; p: number };
export type PageRow = { url: string; c: number; i: number; p?: number };
export type GscMonth = {
  totals: { clicks: number; impressions: number; ctr: number; position: number };
  counts: { terms: number; top10: number; top3: number; arabic: number; arabicImpressions: number };
  days: number;
  terms: Term[];
  pages: PageRow[];
  countries: { country: string; c: number; i: number; p: number }[];
  range: { startDate: string; endDate: string };
  partial?: boolean;
};
export type AiMonth = { totals: { clicks: number; impressions: number }; pageCount: number; arabicPageCount: number; arabicImpressions: number; pages: PageRow[]; queries?: Term[] };
export type Ga4Month = {
  totals: { sessions: number; engagementRate: number; avgSeconds: number };
  channels: { channel: string; sessions: number; engagementRate: number; avgSeconds: number }[];
  leads: number;
  websiteClicks: { whatsapp: number; email: number; call: number; address: number; social: number; /** Contact clicks GA4 recorded without their type (before the type was registered). */ unsorted?: number };
  range: { startDate: string; endDate: string };
  /** The GA4 property it came from; a month from a different property isn't compared. */
  propertyId?: string;
};
export type Article = { title: string; scheduled_date: string; content_type: string | null; status: string };

export type Authority = {
  release: string | null;
  index: number | null;
  base: number | null;
  linking: number | null;
  domains: {
    domain: string;
    score: number | null;
    previous: number | null;
    change: number | null;
    pending?: boolean;
    /** Chrome popularity band (CrUX top lists): best rank in the UAE list and worldwide, null when below the list. */
    popularity?: { ae: number | null; global: number | null; month: string } | null;
    /** Monthly Google visits: the client's actual clicks, competitors' Semrush estimate scaled by the client's actual-to-estimate ratio. */
    visits?: { actual?: number | null; estimate?: number | null; adjusted?: number | null } | null;
  }[];
};
export type Links = {
  linkingDomains: number;
  cleanLinkingDomains: number;
  spamDomains: number;
  checkDomains: number;
  newDomains: string[];
  lostDomains: string[];
  domains: { domain: string; links: number; anchors: string[]; verdict: "spam" | "check" | "ok"; reason: string }[];
};
export type Citations = {
  daily: { date: string; citations: number; pages: number }[];
  total: number;
  pages?: { url: string; citations: number }[];
  queries?: { q: string; intent?: string; topic?: string; citations: number; share?: string }[];
};
export type CompetitorLinks = { competitors: Record<string, { domain: string; links: number; verdict: "spam" | "check" | "ok" }[]> };
export type MonthData = { traffic_estimates?: { database: string; rows: { domain: string; organicTraffic: number | null; organicKeywords: number | null }[] }; ai_citations?: Citations; competitor_links?: CompetitorLinks; gsc?: GscMonth; gsc_ai?: AiMonth; ga4?: Ga4Month; crawl?: Record<string, unknown>; authority?: Authority; links?: Links; ai_answers?: { answers: { engine: string; prompt: string; named: boolean | null; competitorsNamed: string[]; answer?: string }[] } };

const ARABIC = /[\u0600-\u06FF]/;

export function shiftMonth(month: string, by: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function monthName(month: string, short = false) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: short ? "short" : "long", ...(short ? {} : { year: "numeric" }), timeZone: "UTC" });
}

export const fmt = (n: number | null | undefined, digits = 0) =>
  n === null || n === undefined || Number.isNaN(n) ? "–" : n >= 10_000 ? `${(n / 1000).toFixed(1)}K` : n.toLocaleString("en-GB", { maximumFractionDigits: digits });

export function change(now?: number | null, before?: number | null) {
  if (now === undefined || now === null || before === undefined || before === null) return null;
  if (before === 0) return now === 0 ? "0%" : "New";
  const pct = ((now - before) / before) * 100;
  return `${pct > 0 ? "+" : ""}${pct.toFixed(pct > -10 && pct < 10 ? 1 : 0)}%`;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 6)
    .join("-");

/** Linking websites per domain from the latest web graph release, with Cream's spam rules already applied. */
export type LinkGraph = { release: string; sites: Record<string, { domain: string; verdict: "spam" | "check" | "ok"; reason: string }[]> };

/**
 * The previous month, keeping only what can fairly be compared with this one: Search Console months
 * with no data (tracking began later) and GA4 months from a different property are left out, so the
 * first real month shows as the baseline instead of growth from zero.
 */
function comparable(before: MonthData, cur: MonthData): MonthData {
  const out: MonthData = { ...before };
  if (!before.gsc || !before.gsc.days || !before.gsc.totals.impressions) {
    delete out.gsc;
    delete out.gsc_ai;
  }
  const ga4 = before.ga4;
  const empty = ga4 && !ga4.totals.sessions && !ga4.leads;
  const otherProperty = ga4?.propertyId && cur.ga4?.propertyId && ga4.propertyId !== cur.ga4.propertyId;
  if (empty || otherProperty) delete out.ga4;
  return out;
}

function backlinkCount(links?: Links | null) {
  if (!links) return undefined;
  return links.domains.filter((d) => d.verdict !== "spam").reduce((sum, d) => sum + (d.links || 0), 0);
}

export function buildReport(input: { month: string; months: Record<string, MonthData>; articles: Article[]; target?: number | null; brandNames: string[]; domain?: string; graph?: LinkGraph | null; tracked?: { q: string; page?: string }[] }) {
  const { month, months } = input;
  const prev = shiftMonth(month, -1);
  const rawCur = months[month] ?? {};
  const cur = withGraph(rawCur, input.graph ?? null, input.domain ?? "");
  const before = comparable(months[prev] ?? {}, cur);
  // No real Search Console month before this one (tracking started this month): it is the baseline, so nothing counts as new.
  const firstGsc = !before.gsc;
  const brand = (q: string) => input.brandNames.some((b) => b && q.toLowerCase().includes(b.toLowerCase()));

  const curTerms = new Map((cur.gsc?.terms ?? []).map((t) => [t.q, t]));
  const prevTerms = new Map((before.gsc?.terms ?? []).map((t) => [t.q, t]));

  const topTerms = [...curTerms.values()]
    .sort((a, b) => b.i - a.i)
    .slice(0, 14)
    .map((t) => ({ ...t, brand: brand(t.q), arabic: ARABIC.test(t.q), before: prevTerms.get(t.q) ?? null }));

  const newTerms = [...curTerms.values()].filter((t) => !prevTerms.has(t.q));
  const climbers = [...curTerms.values()]
    .map((t) => ({ t, b: prevTerms.get(t.q) }))
    .filter((x) => x.b && x.t.i >= 5 && x.b.p - x.t.p >= 2)
    .sort((a, b) => b.b!.p - b.t.p - (a.b!.p - a.t.p))
    .slice(0, 12)
    .map((x) => ({ q: x.t.q, before: x.b!.p, now: x.t.p, i: x.t.i }));
  const slipped = [...curTerms.values()]
    .map((t) => ({ t, b: prevTerms.get(t.q) }))
    .filter((x) => x.b && x.t.i >= 20 && x.t.p - x.b.p >= 5)
    .sort((a, b) => b.t.i - a.t.i)
    .slice(0, 8)
    .map((x) => ({ q: x.t.q, before: x.b!.p, now: x.t.p, i: x.t.i }));

  const prevPages = new Map((before.gsc?.pages ?? []).map((p) => [p.url, p]));
  const topPages = (cur.gsc?.pages ?? [])
    .slice()
    .sort((a, b) => b.i - a.i)
    .slice(0, 14)
    .map((p) => ({ ...p, before: prevPages.get(p.url) ?? null }));

  const prevCountries = new Map((before.gsc?.countries ?? []).map((c) => [c.country, c]));
  const countries = (cur.gsc?.countries ?? []).slice(0, 8).map((c) => ({ ...c, before: prevCountries.get(c.country) ?? null }));

  const six = [-5, -4, -3, -2, -1, 0].map((k) => {
    const m = shiftMonth(month, k);
    const d = months[m] ?? {};
    return { month: m, clicks: d.gsc?.totals.clicks ?? null, impressions: d.gsc?.totals.impressions ?? null, position: d.gsc?.totals.position ?? null, ai: d.gsc_ai?.totals.impressions ?? null };
  });

  const deliverables = input.articles
    .filter((a) => a.scheduled_date.startsWith(month) && a.status === "live")
    .sort((a, b) => b.scheduled_date.localeCompare(a.scheduled_date))
    .map((a) => {
      const s = slug(a.title);
      const page = (cur.gsc?.pages ?? []).find((p) => s && p.url.toLowerCase().includes(s.split("-").slice(0, 4).join("-")));
      return { ...a, gsc: page ?? null };
    });

  const perDay = (n?: number, days?: number) => (n !== undefined && days ? n / days : null);

  return {
    month,
    prev,
    partial: !!cur.gsc?.partial,
    range: cur.gsc?.range ?? null,
    glance: {
      clicks: [before.gsc?.totals.clicks, cur.gsc?.totals.clicks],
      impressions: [before.gsc?.totals.impressions, cur.gsc?.totals.impressions],
      ctr: [before.gsc?.totals.ctr, cur.gsc?.totals.ctr],
      position: [before.gsc?.totals.position, cur.gsc?.totals.position],
      terms: [before.gsc?.counts.terms, cur.gsc?.counts.terms],
      top10: [before.gsc?.counts.top10, cur.gsc?.counts.top10],
      top3: [before.gsc?.counts.top3, cur.gsc?.counts.top3],
      arabic: [before.gsc?.counts.arabic, cur.gsc?.counts.arabic],
      aiImpressions: [before.gsc_ai?.totals.impressions, cur.gsc_ai?.totals.impressions],
      aiPages: [before.gsc_ai?.pageCount, cur.gsc_ai?.pageCount],
      sessions: [before.ga4?.totals.sessions, cur.ga4?.totals.sessions],
      leads: [before.ga4?.leads, cur.ga4?.leads],
      citations: [before.ai_citations?.total, cur.ai_citations?.total],
      trackedTop10: [trackedCount(input.tracked, before, 10), trackedCount(input.tracked, cur, 10)] as [number | undefined, number | undefined],
      trackedTop3: [trackedCount(input.tracked, before, 3), trackedCount(input.tracked, cur, 3)] as [number | undefined, number | undefined],
      authority: [before.authority?.index, cur.authority?.index],
      linking: [before.links?.cleanLinkingDomains, cur.links?.cleanLinkingDomains],
      spam: [before.links?.spamDomains, cur.links?.spamDomains],
      // Individual links from non-spam websites; only uploads (Bing) count them, the web graph only lists websites.
      backlinks: [backlinkCount(before.links), rawCur.links ? backlinkCount(cur.links) : undefined] as [number | undefined, number | undefined],
      websiteClicks: [before.ga4 ? Object.values(before.ga4.websiteClicks).reduce((s, n) => s + n, 0) : undefined, cur.ga4 ? Object.values(cur.ga4.websiteClicks).reduce((s, n) => s + n, 0) : undefined],
      impressionsPerDay: [perDay(before.gsc?.totals.impressions, before.gsc?.days), perDay(cur.gsc?.totals.impressions, cur.gsc?.days)],
    },
    topTerms,
    newTermCount: firstGsc ? undefined : newTerms.length,
    newTermsTop10: firstGsc ? undefined : newTerms.filter((t) => t.p <= 10).length,
    newTermsArabic: firstGsc ? undefined : newTerms.filter((t) => ARABIC.test(t.q)).length,
    newTerms: newTerms.sort((a, b) => b.i - a.i).slice(0, 12),
    climbers,
    slipped,
    topPages,
    countries,
    six,
    traffic: cur.ga4 ?? null,
    trafficBefore: before.ga4 ?? null,
    ai: cur.gsc_ai ?? null,
    aiBefore: before.gsc_ai ?? null,
    crawl: cur.crawl ?? null,
    authority: cur.authority ?? null,
    authorityBefore: before.authority ?? null,
    links: cur.links ?? null,
    linksBefore: before.links ?? null,
    aiAnswers: cur.ai_answers ?? null,
    aiQueries: (cur.gsc_ai?.queries ?? []).filter((t) => t.q).sort((a, b) => b.i - a.i).slice(0, 30),
    askedSearches: asked(cur).slice(0, 30),
    askedCount: [asked(before).length || undefined, asked(cur).length || undefined] as [number | undefined, number | undefined],
    citations: cur.ai_citations ?? null,
    tracked: trackedRows(input.tracked, before, cur),
    citationsBefore: before.ai_citations ?? null,
    linkGap: linkGap(cur, input.domain ?? "", input.graph ?? null),
    graphRelease: input.graph?.release ?? null,
    linksFromGraph: !rawCur.links && !!cur.links,
    deliverables,
    target: input.target ?? null,
    allTerms: [...curTerms.values()].sort((a, b) => b.i - a.i).map((t) => ({ ...t, before: prevTerms.get(t.q)?.p ?? null })),
  };
}

export type ReportModel = ReturnType<typeof buildReport>;

/** Websites linking to one or more competitors but not to the client, spam left out, most shared first. */
/** When no backlinks file was uploaded this month, the web graph's linking websites fill in the Links page and competitor link gap. */
function withGraph(cur: MonthData, graph: LinkGraph | null, domain: string): MonthData {
  if (!graph) return cur;
  const out: MonthData = { ...cur };
  const mine = graph.sites[domain];
  if (!cur.links && mine?.length) {
    const domains = mine.map((d) => ({ domain: d.domain, links: 1, anchors: [] as string[], verdict: d.verdict, reason: d.reason }));
    out.links = {
      linkingDomains: domains.length,
      cleanLinkingDomains: domains.filter((d) => d.verdict !== "spam").length,
      spamDomains: domains.filter((d) => d.verdict === "spam").length,
      checkDomains: domains.filter((d) => d.verdict === "check").length,
      newDomains: [],
      lostDomains: [],
      domains,
    } as Links;
  }
  return out;
}

function linkGap(cur: MonthData, domain: string, graph: LinkGraph | null) {
  const uploaded = cur.competitor_links?.competitors ?? {};
  const fromGraph = Object.fromEntries(
    Object.entries(graph?.sites ?? {})
      .filter(([d]) => d !== domain && !uploaded[d])
      .map(([d, rows]) => [d, rows.map((r) => ({ domain: r.domain, links: 1, verdict: r.verdict }))]),
  );
  const comps = { ...fromGraph, ...uploaded };
  if (!Object.keys(comps).length) return null;
  const own = new Set([...(cur.links?.domains ?? []).map((d) => d.domain), ...(graph?.sites[domain] ?? []).map((d) => d.domain)]);
  const gap = new Map<string, { domain: string; competitors: string[]; links: number }>();
  for (const [competitor, rows] of Object.entries(comps)) {
    for (const r of rows) {
      if (r.verdict === "spam" || own.has(r.domain) || (domain && (r.domain === domain || r.domain.endsWith(`.${domain}`)))) continue;
      const g = gap.get(r.domain) ?? { domain: r.domain, competitors: [], links: 0 };
      g.competitors.push(competitor);
      g.links += r.links;
      gap.set(r.domain, g);
    }
  }
  return {
    competitorsChecked: Object.keys(comps),
    total: gap.size,
    domains: [...gap.values()].sort((a, b) => b.competitors.length - a.competitors.length || b.links - a.links).slice(0, 60),
  };
}

/** Real searches phrased the way people ask AI assistants: questions, or long conversational searches, in English or Arabic. */
const QUESTION = /^(who|what|when|where|why|how|which|can|could|does|do|is|are|should|best|top|cost|price)\b|\?|(كيف|ما |ماذا|هل|متى|أين|لماذا|كم|أفضل|افضل|سعر|تكلفة)/i;
function asked(m: MonthData) {
  return (m.gsc?.terms ?? []).filter((t) => QUESTION.test(t.q) || t.q.trim().split(/\s+/).length >= 6).sort((a, b) => b.i - a.i);
}

const normQ = (q: string) => q.trim().toLowerCase().replace(/\s+/g, " ");

/** How many tracked searches the site holds in Google's top N in a month (undefined when the month has no Google data). */
function trackedCount(tracked: { q: string }[] | undefined, m: MonthData, n: number) {
  if (!tracked?.length || !m.gsc) return undefined;
  const pos = new Map(m.gsc.terms.map((t) => [normQ(t.q), t.p]));
  return tracked.filter((t) => (pos.get(normQ(t.q)) ?? 999) <= n).length;
}

/** Each tracked search with its position last month and this month (null when Google showed the site for it on no page). */
function trackedRows(tracked: { q: string; page?: string }[] | undefined, before: MonthData, cur: MonthData) {
  if (!tracked?.length) return [];
  const now = new Map((cur.gsc?.terms ?? []).map((t) => [normQ(t.q), t]));
  const prev = new Map((before.gsc?.terms ?? []).map((t) => [normQ(t.q), t]));
  return tracked.map((t) => ({ q: t.q, page: t.page ?? "", now: now.get(normQ(t.q))?.p ?? null, before: prev.get(normQ(t.q))?.p ?? null, i: now.get(normQ(t.q))?.i ?? 0, c: now.get(normQ(t.q))?.c ?? 0 }));
}
