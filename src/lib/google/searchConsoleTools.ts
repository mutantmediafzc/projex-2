import { googleAccessToken, SCOPES } from "@/lib/google/auth";

/**
 * Server-only: the Search Console reports beyond Performance, for the SEO & GEO Analytics tab.
 *   Sitemaps          sitemaps.list (the Sitemaps report)
 *   URL inspection    urlInspection.index.inspect (the URL Inspection tool)
 *   Pages             URL inspection run over the pages in the site's sitemaps, grouped like the Pages report
 *                     (Search Console has no API for the Pages report itself)
 *   Core Web Vitals   the Chrome UX Report API, the same field data Search Console's report uses
 */

async function token() {
  return googleAccessToken([SCOPES.searchConsole]);
}

// ── Sitemaps ─────────────────────────────────────────────────────────────────

export type SitemapEntry = {
  path: string;
  type: string;
  lastSubmitted: string | null;
  lastDownloaded: string | null;
  isPending: boolean;
  isSitemapsIndex: boolean;
  warnings: number;
  errors: number;
  submitted: number;
};

export async function listSitemaps(property: string): Promise<SitemapEntry[]> {
  const response = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/sitemaps`, {
    headers: { Authorization: `Bearer ${await token()}` },
    cache: "no-store",
  });
  const payload = (await response.json()) as {
    sitemap?: {
      path: string;
      type?: string;
      lastSubmitted?: string;
      lastDownloaded?: string;
      isPending?: boolean;
      isSitemapsIndex?: boolean;
      warnings?: string;
      errors?: string;
      contents?: { type: string; submitted?: string }[];
    }[];
    error?: { message?: string };
  };
  if (!response.ok) throw new Error(`Search Console: ${payload.error?.message ?? response.status}`);
  return (payload.sitemap ?? []).map((s) => ({
    path: s.path,
    type: s.type ?? "",
    lastSubmitted: s.lastSubmitted ?? null,
    lastDownloaded: s.lastDownloaded ?? null,
    isPending: Boolean(s.isPending),
    isSitemapsIndex: Boolean(s.isSitemapsIndex),
    warnings: Number(s.warnings ?? 0),
    errors: Number(s.errors ?? 0),
    submitted: (s.contents ?? []).reduce((sum, c) => sum + Number(c.submitted ?? 0), 0),
  }));
}

/** Every page URL listed in the property's sitemaps (sitemap indexes followed one level). */
export async function sitemapUrls(property: string, cap = 2000): Promise<string[]> {
  const sitemaps = await listSitemaps(property);
  const urls = new Set<string>();
  const seen = new Set<string>();
  const read = async (path: string, depth: number) => {
    if (seen.has(path) || urls.size >= cap) return;
    seen.add(path);
    const response = await fetch(path, { cache: "no-store", signal: AbortSignal.timeout(15000), headers: { "User-Agent": "Cream site check (creamcrm.io)" } }).catch(() => null);
    if (!response?.ok) return;
    const xml = await response.text();
    const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, "&"));
    if (/<sitemapindex/i.test(xml)) {
      if (depth < 2) for (const loc of locs) await read(loc, depth + 1);
    } else for (const loc of locs) if (urls.size < cap) urls.add(loc);
  };
  for (const s of sitemaps) await read(s.path, 0);
  return [...urls];
}

// ── URL inspection ───────────────────────────────────────────────────────────

export type Inspection = {
  url: string;
  verdict: string;
  coverageState: string;
  indexingState: string | null;
  robotsTxtState: string | null;
  pageFetchState: string | null;
  lastCrawlTime: string | null;
  crawledAs: string | null;
  googleCanonical: string | null;
  userCanonical: string | null;
  sitemaps: string[];
  referringUrls: string[];
  richResults: { verdict: string; items: { type: string; issues: string[] }[] } | null;
  link: string | null;
};

export async function inspectUrl(property: string, url: string, auth?: string): Promise<Inspection> {
  const response = await fetch("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", {
    method: "POST",
    headers: { Authorization: `Bearer ${auth ?? (await token())}`, "Content-Type": "application/json" },
    body: JSON.stringify({ inspectionUrl: url, siteUrl: property, languageCode: "en-GB" }),
    cache: "no-store",
  });
  const payload = (await response.json()) as {
    inspectionResult?: {
      inspectionResultLink?: string;
      indexStatusResult?: {
        verdict?: string;
        coverageState?: string;
        indexingState?: string;
        robotsTxtState?: string;
        pageFetchState?: string;
        lastCrawlTime?: string;
        crawledAs?: string;
        googleCanonical?: string;
        userCanonical?: string;
        sitemap?: string[];
        referringUrls?: string[];
      };
      richResultsResult?: { verdict?: string; detectedItems?: { richResultType?: string; items?: { issues?: { issueMessage?: string }[] }[] }[] };
    };
    error?: { message?: string };
  };
  if (!response.ok) throw new Error(`Search Console: ${payload.error?.message ?? response.status}`);
  const r = payload.inspectionResult?.indexStatusResult ?? {};
  const rich = payload.inspectionResult?.richResultsResult;
  return {
    url,
    verdict: r.verdict ?? "VERDICT_UNSPECIFIED",
    coverageState: r.coverageState ?? "Unknown",
    indexingState: r.indexingState ?? null,
    robotsTxtState: r.robotsTxtState ?? null,
    pageFetchState: r.pageFetchState ?? null,
    lastCrawlTime: r.lastCrawlTime ?? null,
    crawledAs: r.crawledAs ?? null,
    googleCanonical: r.googleCanonical ?? null,
    userCanonical: r.userCanonical ?? null,
    sitemaps: r.sitemap ?? [],
    referringUrls: r.referringUrls ?? [],
    richResults: rich
      ? {
          verdict: rich.verdict ?? "",
          items: (rich.detectedItems ?? []).map((d) => ({
            type: d.richResultType ?? "",
            issues: (d.items ?? []).flatMap((i) => (i.issues ?? []).map((x) => x.issueMessage ?? "")).filter(Boolean),
          })),
        }
      : null,
    link: payload.inspectionResult?.inspectionResultLink ?? null,
  };
}

/** Inspects many URLs, a few at a time (the API allows 600 a minute and 2,000 a day per property). */
export async function inspectMany(property: string, urls: string[], concurrency = 8) {
  const auth = await token();
  const results: Inspection[] = [];
  const failed: { url: string; error: string }[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, urls.length) }, async () => {
      while (next < urls.length) {
        const url = urls[next++];
        try {
          results.push(await inspectUrl(property, url, auth));
        } catch (error) {
          failed.push({ url, error: error instanceof Error ? error.message : "Failed" });
        }
      }
    }),
  );
  return { results, failed };
}

// ── Core Web Vitals (Chrome UX Report) ───────────────────────────────────────

export type VitalsMetric = { p75: number | null; good: number; needsImprovement: number; poor: number };
export type Vitals = {
  origin: string;
  formFactor: "PHONE" | "DESKTOP";
  period: { first: string; last: string } | null;
  lcp: VitalsMetric | null;
  inp: VitalsMetric | null;
  cls: VitalsMetric | null;
} | null;

const METRICS = { lcp: "largest_contentful_paint", inp: "interaction_to_next_paint", cls: "cumulative_layout_shift" } as const;

export function cruxKey() {
  return process.env.CRUX_API_KEY || null;
}

/** Field data for an origin on phones or desktops; null when Chrome has too little traffic to report. */
export async function cruxOrigin(origin: string, formFactor: "PHONE" | "DESKTOP"): Promise<Vitals> {
  const key = cruxKey();
  if (!key) throw new Error("CRUX_API_KEY is not set.");
  const response = await fetch(`https://chromeuxreport.googleapis.com/v1/records:queryRecord?key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ origin, formFactor, metrics: Object.values(METRICS) }),
    cache: "no-store",
  });
  if (response.status === 404) return null;
  const payload = (await response.json()) as {
    record?: {
      metrics?: Record<string, { histogram?: { density?: number }[]; percentiles?: { p75?: number | string } }>;
      collectionPeriod?: { firstDate?: { year: number; month: number; day: number }; lastDate?: { year: number; month: number; day: number } };
    };
    error?: { message?: string };
  };
  if (!response.ok) throw new Error(`Chrome UX Report: ${payload.error?.message ?? response.status}`);
  const metric = (name: string): VitalsMetric | null => {
    const m = payload.record?.metrics?.[name];
    if (!m) return null;
    const [good, ni, poor] = (m.histogram ?? []).map((h) => h.density ?? 0);
    return { p75: m.percentiles?.p75 != null ? Number(m.percentiles.p75) : null, good: good ?? 0, needsImprovement: ni ?? 0, poor: poor ?? 0 };
  };
  const date = (d?: { year: number; month: number; day: number }) => (d ? `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}` : "");
  const period = payload.record?.collectionPeriod;
  return {
    origin,
    formFactor,
    period: period ? { first: date(period.firstDate), last: date(period.lastDate) } : null,
    lcp: metric(METRICS.lcp),
    inp: metric(METRICS.inp),
    cls: metric(METRICS.cls),
  };
}
