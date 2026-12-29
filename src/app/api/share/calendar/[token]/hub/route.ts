import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { findShareLink } from "@/lib/shareCalendar";

/** Public: the client's published monthly strategies and generated monthly reports, for the Dashboard, Strategy and Reports tabs of their shared link. */
export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { link, error, status } = await findShareLink(token);
  if (!link) return NextResponse.json({ error }, { status });
  const [{ data: strategies }, { data: reports }] = await Promise.all([
    // Monthly SEO & GEO strategies the team has published; drafts stay internal.
    supabaseAdmin.from("seo_strategies").select("month, title, data").eq("project_id", link.project_id).eq("status", "published").order("month", { ascending: false }),
    supabaseAdmin.from("social_reports").select("report_month, kpi_data").eq("project_id", link.project_id).order("report_month", { ascending: false }),
  ]);
  const shared = (reports ?? [])
    .map((r) => ({ month: (r.report_month as string).slice(0, 7), kpi: (r.kpi_data ?? {}) as Record<string, unknown> }))
    .filter((r) => r.kpi.generated && !r.kpi.draft)
    .map((r) => ({
      month: r.month,
      title: (r.kpi.title as string) || null,
      clicks: (r.kpi.clicks as number) ?? null,
      impressions: (r.kpi.impressions as number) ?? null,
      keywords: (r.kpi.search_queries as number) ?? null,
      top10: (r.kpi.top10 as number) ?? null,
      tracked: (r.kpi.tracked_searches as number) ?? null,
      leads: (r.kpi.leads as number) ?? null,
    }));
  const sharedStrategies = (strategies ?? []).map((s) => {
    const d = (s.data ?? {}) as { focus?: string; priorities?: { title: string }[]; targets?: { key: string; label: string; baseline: number | null; target: number | null }[] };
    return { month: (s.month as string).slice(0, 7), title: (s.title as string | null) ?? null, focus: d.focus ?? "", priorities: (d.priorities ?? []).map((p) => p.title).filter(Boolean), targets: d.targets ?? [] };
  });
  // Each report's figures for its month and the five before it, from the saved monthly data, for the
  // change against last month and the sparklines on the client's report cards.
  const shift = (m: string, by: number) => {
    const [y, mo] = m.split("-").map(Number);
    const d = new Date(Date.UTC(y, mo - 1 + by, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  };
  const needed = [...new Set(shared.flatMap((r) => Array.from({ length: 6 }, (_, i) => shift(r.month, i - 5))))];
  const { data: monthly } = needed.length
    ? await supabaseAdmin.from("seo_monthly_data").select("month, source, data, error").eq("client_id", link.project_id).in("month", needed.map((m) => `${m}-01`)).in("source", ["gsc", "ai_citations", "ga4"])
    : { data: [] };
  const figures = new Map<string, { clicks: number | null; impressions: number | null; citations: number | null; leads: number | null }>();
  for (const row of (monthly ?? []) as { month: string; source: string; data: Record<string, unknown> | null; error: string | null }[]) {
    if (row.error || !row.data) continue;
    const m = row.month.slice(0, 7);
    const f = figures.get(m) ?? { clicks: null, impressions: null, citations: null, leads: null };
    if (row.source === "gsc") {
      const t = row.data.totals as { clicks?: number; impressions?: number } | undefined;
      f.clicks = t?.clicks ?? null;
      f.impressions = t?.impressions ?? null;
    } else if (row.source === "ai_citations") f.citations = (row.data.total as number | undefined) ?? null;
    else if (row.source === "ga4") f.leads = (row.data.leads as number | undefined) ?? null;
    figures.set(m, f);
  }
  const point = (m: string) => ({ month: m, ...(figures.get(m) ?? { clicks: null, impressions: null, citations: null, leads: null }) });
  const withSeries = shared.map((r) => ({
    ...r,
    citations: figures.get(r.month)?.citations ?? null,
    before: point(shift(r.month, -1)),
    series: Array.from({ length: 6 }, (_, i) => point(shift(r.month, i - 5))),
  }));
  return NextResponse.json({ strategies: sharedStrategies, reports: withSeries });
}
