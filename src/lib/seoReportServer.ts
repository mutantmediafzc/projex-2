import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { buildReport, shiftMonth, type MonthData, type Article, type LinkGraph } from "@/lib/seoReportModel";
import { authorityFor, domainOf } from "@/lib/authorityIndex";
import { ruleVerdict } from "@/lib/linkSpam";

/** Server-only: load everything a client's report month needs and build the model. */
export async function loadReport(clientId: string, month: string) {
  const first = `${shiftMonth(month, -5)}-01`;
  const [rows, articles, client, settings] = await Promise.all([
    supabaseAdmin.from("seo_monthly_data").select("month, source, data, error").eq("client_id", clientId).gte("month", first).lte("month", `${month}-01`),
    supabaseAdmin.from("website_blogs").select("title, scheduled_date, content_type, status").eq("project_id", clientId).gte("scheduled_date", `${month}-01`).lt("scheduled_date", `${shiftMonth(month, 1)}-01`),
    supabaseAdmin.from("social_projects").select("name, article_targets, company:companies(name, logo_url)").eq("id", clientId).maybeSingle(),
    supabaseAdmin.from("seo_report_settings").select("website, competitors, tracked_searches").eq("client_id", clientId).maybeSingle(),
  ]);
  const months: Record<string, MonthData & { narrative?: Narrative; manual?: Record<string, unknown> }> = {};
  for (const r of rows.data ?? []) {
    const m = (r.month as string).slice(0, 7);
    if (r.error) continue;
    (months[m] ??= {} as MonthData)[r.source as keyof MonthData] = r.data as never;
  }
  const company = (Array.isArray(client.data?.company) ? client.data?.company[0] : client.data?.company) as { name?: string; logo_url?: string } | null;
  const clientName = company?.name || (client.data?.name as string) || "Client";
  const website = (settings.data?.website as string | null) ?? "";
  const domain = website.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
  const targets = (client.data?.article_targets as Record<string, Record<string, number>> | null)?.[month] ?? {};
  const competitorDomains = ((settings.data?.competitors as string[] | null) ?? []).map(domainOf).filter(Boolean);
  const graph = await loadGraph([domain, ...competitorDomains].filter(Boolean));
  // Competitor scores are read live, so a competitor added after the pull shows its score as soon as
  // the daily job has loaded it (same release only, so older months keep what they reported).
  const snap = months[month]?.authority as { release?: string | null; domains?: unknown[] } | undefined;
  if (snap && domain) {
    const live = await authorityFor([domain, ...competitorDomains]);
    if (live.release && live.release === snap.release) (months[month] as unknown as { authority: unknown }).authority = { ...snap, domains: live.domains };
  }
  await addPopularityAndVisits(months, month);
  const model = buildReport({
    month,
    months,
    articles: (articles.data ?? []) as Article[],
    target: targets.on_page ?? null,
    brandNames: [clientName, domain, domain.split(".")[0]].filter((n) => n && n.length > 2),
    domain,
    graph,
    tracked: (settings.data?.tracked_searches as { q: string; page?: string }[] | null) ?? [],
  });
  const extra = months[month] as { narrative?: Narrative; manual?: Record<string, unknown> } | undefined;
  return { model, clientName, logo: company?.logo_url ?? null, website, domain, narrative: extra?.narrative ?? null, manual: extra?.manual ?? null };
}

export type Narrative = {
  summary: string;
  bottomLine: string;
  notes: Record<string, string>;
  findings: { movement: string; direction: "UP" | "DOWN" | "NEW" | "LEVEL" | "CHECK"; found: string; impact: string }[];
  priorities: { title: string; detail: string }[];
  focus: string;
  authorityPlan?: { action: string; target: string; why: string }[];
  checked?: boolean;
  problems?: string[];
};

/** The latest web graph release's linking websites for these domains, with the spam rules applied. */
async function loadGraph(domains: string[]): Promise<LinkGraph | null> {
  if (!domains.length) return null;
  const { data: latest } = await supabaseAdmin.from("seo_link_graph").select("release").in("domain", domains).order("release", { ascending: false }).limit(1).maybeSingle();
  if (!latest) return null;
  const { data: rows } = await supabaseAdmin.from("seo_link_graph").select("domain, linking").eq("release", latest.release).in("domain", domains);
  const sites: LinkGraph["sites"] = {};
  for (const r of rows ?? []) sites[r.domain as string] = ((r.linking as string[]) ?? []).map((d) => ({ domain: d, ...ruleVerdict(d, 1, []) }));
  return { release: latest.release as string, sites };
}

/**
 * Adds to the month's competitor table each website's Chrome popularity band (CrUX top lists, UAE and
 * worldwide) and its monthly Google visits: the client's actual clicks, and competitors' Semrush estimates
 * scaled by how far Semrush's estimate for the client is from the client's real clicks.
 */
async function addPopularityAndVisits(months: Record<string, MonthData>, month: string) {
  const auth = months[month]?.authority;
  if (!auth?.domains?.length) return;
  const domains = auth.domains.map((d) => d.domain);
  const ym = month.replace("-", "");
  const { data: pop } = await supabaseAdmin.from("seo_popularity").select("domain, list, month, rank").in("domain", domains).order("month", { ascending: false });
  const usable = (pop ?? []).filter((r) => (r.month as string) <= ym);
  const listMonth = (usable[0]?.month as string | undefined) ?? (pop?.[0]?.month as string | undefined) ?? null;
  const rankOf = (domain: string, list: string) => {
    const row = (pop ?? []).find((r) => r.domain === domain && r.list === list && r.month === listMonth);
    return row ? ((row.rank as number | null) ?? null) : null;
  };
  const est = months[month]?.traffic_estimates?.rows ?? [];
  const estOf = (domain: string) => est.find((r) => r.domain === domain)?.organicTraffic ?? null;
  const actual = months[month]?.gsc?.totals.clicks ?? null;
  const clientEst = estOf(domains[0]);
  const ratio = actual && clientEst && clientEst > 0 ? Math.max(0.2, Math.min(5, actual / clientEst)) : 1;
  auth.domains = auth.domains.map((d, i) => ({
    ...d,
    popularity: listMonth ? { ae: rankOf(d.domain, "ae"), global: rankOf(d.domain, "global"), month: listMonth } : null,
    visits: i === 0 ? { actual, estimate: clientEst } : { estimate: estOf(d.domain), adjusted: estOf(d.domain) === null ? null : Math.round(estOf(d.domain)! * ratio) },
  }));
}
