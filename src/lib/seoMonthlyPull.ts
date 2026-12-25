import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { searchConsoleMonth, searchConsoleAiMonth } from "@/lib/google/searchConsole";
import { analyticsMonth } from "@/lib/google/analytics";
import { crawlSite } from "@/lib/seoCrawler";
import { authorityFor, domainOf, monthlyIndex } from "@/lib/authorityIndex";
import { bingInboundLinks } from "@/lib/bingWebmaster";
import { reviewBorderline, ruleVerdict, type LinkingDomain } from "@/lib/linkSpam";
import { aiAnswerCheck } from "@/lib/aiAnswerCheck";
import { semrushTraffic } from "@/lib/semrushTraffic";

/** Server-only: pull one client's month from Search Console and GA4 and save it to seo_monthly_data. */

export function monthRange(month: string, today = new Date()) {
  const [y, m] = month.split("-").map(Number);
  const start = `${month}-01`;
  const last = new Date(Date.UTC(y, m, 0));
  // Search Console lags by about two days; a month in progress runs to the latest full day.
  const yesterday = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 1));
  const end = (last < yesterday ? last : yesterday).toISOString().slice(0, 10);
  return { start, end, partial: last >= yesterday };
}

/** Report sections pulled separately so the report page can fill each one as it arrives. */
export const PULL_GROUPS = ["search", "ai", "traffic", "health", "links", "answers"] as const;
export type PullGroup = (typeof PULL_GROUPS)[number];

export async function pullClientMonth(clientId: string, month: string, only?: PullGroup[]) {
  const want = (g: PullGroup) => !only?.length || only.includes(g);
  const { data: settings } = await supabaseAdmin.from("seo_report_settings").select("*").eq("client_id", clientId).maybeSingle();
  if (!settings) throw new Error("Add this client's website, Search Console and GA4 in the Settings tab first.");
  const { start, end, partial } = monthRange(month);
  const results: Record<string, "ok" | string> = {};

  async function saveFor(m: string, source: string, run: () => Promise<unknown>, record = true) {
    const range = monthRange(m);
    try {
      const data = await run();
      await supabaseAdmin.from("seo_monthly_data").upsert(
        { client_id: clientId, month: `${m}-01`, source, data: { ...(data as object), partial: range.partial }, error: null, fetched_at: new Date().toISOString() },
        { onConflict: "client_id,month,source" },
      );
      if (record) results[source] = "ok";
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await supabaseAdmin.from("seo_monthly_data").upsert(
        { client_id: clientId, month: `${m}-01`, source, error: message, fetched_at: new Date().toISOString() },
        { onConflict: "client_id,month,source" },
      );
      if (record) results[source] = message;
    }
  }
  const save = (source: string, run: () => Promise<unknown>) => saveFor(month, source, run);

  const jobs: Promise<unknown>[] = [];
  const gsc = settings.gsc_property as string | null;
  const ga4 = settings.ga4_property_id ? String(settings.ga4_property_id) : null;
  const eventMap = (settings.ga4_event_map as Record<string, string[]>) ?? {};

  if (gsc) {
    if (want("search")) jobs.push(save("gsc", () => searchConsoleMonth(gsc, start, end)));
    if (want("ai")) jobs.push(save("gsc_ai", () => searchConsoleAiMonth(gsc, start, end)));
  } else if (want("search") || want("ai")) results.gsc = "No Search Console property set in Settings";
  if (want("traffic")) {
    if (ga4) jobs.push(save("ga4", () => analyticsMonth(ga4, start, end, eventMap)));
    else results.ga4 = "No GA4 property set in Settings";
  }
  if (!settings.website && (want("health") || want("links"))) results.crawl = "No website set in Settings";
  if (settings.website && want("health")) jobs.push(save("crawl", () => crawlSite(settings.website as string)));
  if (settings.website && want("links")) {
    jobs.push(
      (async () => {
        try {
          const links = await linksFor(clientId, month, settings.website as string);
          if (links) await save("links", async () => links);
          // Optional: when Bing's API has nothing, the web link graph fills the linking websites.
        } catch (error) {
          console.warn("Bing links (optional) failed:", error instanceof Error ? error.message : error);
        }
        await save("authority", () => authorityMonth(clientId, month, settings.website as string, (settings.competitors as string[]) ?? []));
        // Optional: Semrush's traffic estimate for the client and competitors (only with SEMRUSH_API_KEY), not counted as a failure.
        if (process.env.SEMRUSH_API_KEY) {
          const domains = [domainOf(settings.website as string), ...((settings.competitors as string[]) ?? []).map(domainOf)].filter(Boolean);
          await saveFor(month, "traffic_estimates", async () => (await semrushTraffic(domains, "ae")) ?? {}, false);
        }
      })(),
    );
  }
  const prompts = (settings.ai_prompts as string[]) ?? [];
  if (want("answers") && !prompts.length) results.ai_answers = "No AI questions in Settings yet";
  if (want("answers") && prompts.length && settings.website) {
    const { data: client } = await supabaseAdmin.from("social_projects").select("name, company:companies(name)").eq("id", clientId).maybeSingle();
    const company = (Array.isArray(client?.company) ? client?.company[0] : client?.company) as { name?: string } | null;
    jobs.push(
      save("ai_answers", () =>
        aiAnswerCheck({ clientName: company?.name || (client?.name as string) || "", website: settings.website as string, prompts, competitors: (settings.competitors as string[]) ?? [] }),
      ),
    );
  }

  // History for the comparisons: the previous month in full, and Google search totals for the six-month view.
  const { data: have } = await supabaseAdmin.from("seo_monthly_data").select("month, source").eq("client_id", clientId).is("error", null);
  const exists = (m: string, source: string) => (have ?? []).some((r) => (r.month as string).startsWith(m) && r.source === source);
  for (let k = 1; k <= 5; k++) {
    const m = shiftMonth(month, -k);
    const r = monthRange(m);
    if (want("search") && gsc && !exists(m, "gsc")) jobs.push(saveFor(m, "gsc", () => searchConsoleMonth(gsc, r.start, r.end), false));
    if (want("ai") && k === 1 && gsc && !exists(m, "gsc_ai")) jobs.push(saveFor(m, "gsc_ai", () => searchConsoleAiMonth(gsc, r.start, r.end), false));
    if (want("traffic") && k === 1 && ga4 && !exists(m, "ga4")) jobs.push(saveFor(m, "ga4", () => analyticsMonth(ga4, r.start, r.end, eventMap), false));
  }

  await Promise.all(jobs);
  return { month, start, end, partial, results };
}

function shiftMonth(month: string, by: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** All active SEO & GEO clients that have report settings. */
export async function pullAllClients(month: string) {
  const { data } = await supabaseAdmin
    .from("seo_report_settings")
    .select("client_id, client:social_projects!inner(status, service)")
    .eq("client.service", "seo")
    .eq("client.status", "active");
  const out: Record<string, unknown> = {};
  for (const row of data ?? []) out[row.client_id as string] = await pullClientMonth(row.client_id as string, month);
  return out;
}

type DomainTally = Map<string, { links: number; anchors: Set<string> }>;

/** Linking domains from Bing's API. Returns null when Bing's API has none (the team uploads the backlinks export instead). */
async function linksFor(clientId: string, month: string, website: string) {
  const site = website.endsWith("/") ? website : `${website}/`;
  const { links } = await bingInboundLinks(site);
  if (!links.length) return null;
  const own = domainOf(website);
  const tally: DomainTally = new Map();
  for (const l of links) {
    const d = domainOf(l.source);
    if (!d || d === own || d.endsWith(`.${own}`)) continue;
    const entry = tally.get(d) ?? { links: 0, anchors: new Set<string>() };
    entry.links++;
    if (l.anchor) entry.anchors.add(l.anchor.slice(0, 80));
    tally.set(d, entry);
  }
  return buildLinks(clientId, month, website, tally, ["Bing Webmaster Tools API"]);
}

/** Spam verdicts, new and lost compared with last month, and totals for a month's linking domains. */
export async function buildLinks(clientId: string, month: string, website: string, tally: DomainTally, sources: string[]) {
  const own = domainOf(website);
  let domains: LinkingDomain[] = [...tally.entries()]
    .filter(([d]) => d && d !== own && !d.endsWith(`.${own}`))
    .map(([domain, v]) => {
      const anchors = [...v.anchors].slice(0, 5);
      return { domain, links: v.links, anchors, ...ruleVerdict(domain, v.links, anchors) };
    });
  const { data: client } = await supabaseAdmin.from("social_projects").select("name").eq("id", clientId).maybeSingle();
  domains = await reviewBorderline((client?.name as string) ?? own, website, domains);
  domains.sort((a, b) => b.links - a.links);

  const prevMonth = shiftMonth(month, -1);
  const { data: prev } = await supabaseAdmin.from("seo_monthly_data").select("data").eq("client_id", clientId).eq("month", `${prevMonth}-01`).eq("source", "links").is("error", null).maybeSingle();
  const before = new Set(((prev?.data as { domains?: { domain: string }[] } | null)?.domains ?? []).map((d) => d.domain));
  const now = new Set(domains.map((d) => d.domain));
  return {
    sources,
    totalLinks: domains.reduce((s, d) => s + d.links, 0),
    linkingDomains: domains.length,
    cleanLinkingDomains: domains.filter((d) => d.verdict !== "spam").length,
    spamDomains: domains.filter((d) => d.verdict === "spam").length,
    checkDomains: domains.filter((d) => d.verdict === "check").length,
    newDomains: prev ? [...now].filter((d) => !before.has(d)) : [],
    lostDomains: prev ? [...before].filter((d) => !now.has(d)) : [],
    domains,
  };
}

/** Saves uploaded linking domains (Bing backlinks export, Search Console "Top linking sites"), merged with any already saved this month, then refreshes the Authority Index. */
export async function saveUploadedLinks(clientId: string, month: string, rows: { domain: string; links: number }[], sourceLabel: string) {
  const { data: settings } = await supabaseAdmin.from("seo_report_settings").select("website, competitors").eq("client_id", clientId).maybeSingle();
  if (!settings?.website) throw new Error("Add this client's website in the Settings tab first.");
  const { data: existing } = await supabaseAdmin.from("seo_monthly_data").select("data").eq("client_id", clientId).eq("month", `${month}-01`).eq("source", "links").is("error", null).maybeSingle();
  const old = existing?.data as { sources?: string[]; domains?: { domain: string; links: number; anchors: string[] }[] } | null;
  const tally: DomainTally = new Map();
  for (const d of old?.domains ?? []) tally.set(d.domain, { links: d.links, anchors: new Set(d.anchors ?? []) });
  for (const r of rows) {
    const d = domainOf(r.domain);
    if (!d || !d.includes(".")) continue;
    const entry = tally.get(d) ?? { links: 0, anchors: new Set<string>() };
    entry.links = Math.max(entry.links, Math.round(r.links) || 1);
    tally.set(d, entry);
  }
  const sources = [...new Set([...(old?.sources ?? []), sourceLabel])];
  const links = await buildLinks(clientId, month, settings.website as string, tally, sources);
  await supabaseAdmin
    .from("seo_monthly_data")
    .upsert({ client_id: clientId, month: `${month}-01`, source: "links", data: links, error: null, fetched_at: new Date().toISOString() }, { onConflict: "client_id,month,source" });
  const authority = await authorityMonth(clientId, month, settings.website as string, (settings.competitors as string[]) ?? []);
  await supabaseAdmin
    .from("seo_monthly_data")
    .upsert({ client_id: clientId, month: `${month}-01`, source: "authority", data: authority, error: null, fetched_at: new Date().toISOString() }, { onConflict: "client_id,month,source" });
  return { linkingDomains: links.linkingDomains, spamDomains: links.spamDomains, index: authority.index };
}

/** Authority Index for the client (monthly, moved by its linking domains) and its competitors (per Common Crawl release). */
async function authorityMonth(clientId: string, month: string, website: string, competitors: string[]) {
  const own = domainOf(website);
  const result = await authorityFor([own, ...competitors]);
  const { data: rows } = await supabaseAdmin.from("seo_monthly_data").select("month, source, data").eq("client_id", clientId).in("source", ["links", "authority"]).is("error", null).order("month");
  const linksNow = (rows ?? []).find((r) => r.source === "links" && (r.month as string).startsWith(month))?.data as { cleanLinkingDomains?: number } | undefined;
  const linking = linksNow?.cleanLinkingDomains ?? null;
  // Linking domains when this Common Crawl release first appeared in a report.
  const firstWithRelease = (rows ?? []).find((r) => r.source === "authority" && (r.data as { release?: string })?.release === result.release && !(r.month as string).startsWith(month));
  const linkingAtRelease = (firstWithRelease?.data as { linkingAtRelease?: number | null } | undefined)?.linkingAtRelease ?? linking;
  const base = result.domains.find((d) => d.domain === own)?.score ?? null;
  return {
    release: result.release,
    index: monthlyIndex(base, linking, linkingAtRelease),
    base,
    linking,
    linkingAtRelease,
    domains: result.domains,
  };
}
