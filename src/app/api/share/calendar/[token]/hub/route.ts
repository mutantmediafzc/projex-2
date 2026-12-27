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
  return NextResponse.json({ strategies: sharedStrategies, reports: shared });
}
