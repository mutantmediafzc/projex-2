import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { findPortal } from "@/lib/portal";
import { projectTypeList } from "@/lib/projectTypes";
import { linkedTotals } from "@/lib/ads/figures";
import { emptyTotals, type AdLink, type Totals } from "@/lib/ads/types";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const dubaiToday = () => new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10);

/**
 * Public: the client's Performance Marketing for one month (?month=YYYY-MM): each campaign that ran, its
 * budget and the live figures from its linked Meta and Google Ads campaigns, plus the monthly reports the
 * team has generated.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { company, error, status } = await findPortal(token);
  if (!company) return NextResponse.json({ error }, { status });

  const month = /^\d{4}-\d{2}$/.test(request.nextUrl.searchParams.get("month") ?? "") ? request.nextUrl.searchParams.get("month")! : dubaiToday().slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const from = `${month}-01`;
  const last = `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
  const to = last > dubaiToday() ? dubaiToday() : last;

  const { data: projects } = await supabaseAdmin.from("projects").select("id, project_type, project_types, status").eq("company_id", company.id).eq("is_archived", false);
  const ids = ((projects ?? []) as { id: string; project_type: string | null; project_types: string[] | null; status: string | null }[])
    .filter((p) => p.status !== "cancelled" && projectTypeList(p).includes("performance_marketing"))
    .map((p) => p.id);
  if (!ids.length) return NextResponse.json({ month, campaigns: [], totals: emptyTotals(), reports: [] });

  // One generated report in full (?report=YYYY-MM), as the team saved it. Account ids and errors stay internal.
  const reportMonth = request.nextUrl.searchParams.get("report");
  if (reportMonth) {
    if (!ids.length) return NextResponse.json({ error: "This report isn't available." }, { status: 404 });
    const { data: row } = await supabaseAdmin.from("client_ad_reports").select("month, title, figures, summary, next_steps, saved_at").in("project_id", ids).eq("month", reportMonth.slice(0, 7)).limit(1).maybeSingle();
    if (!row) return NextResponse.json({ error: "This report isn't available." }, { status: 404 });
    const f = (row.figures ?? null) as { current?: { links?: { link: AdLink; figures: { platform: string; totals: Totals } | null }[] } & Record<string, unknown> } & Record<string, unknown> | null;
    const platforms = (f?.current?.links ?? []).filter((l) => l.figures).map((l) => ({ platform: l.link.platform, totals: l.figures!.totals }));
    const figures = f ? { ...f, current: { ...f.current, links: undefined, platforms } } : null;
    return NextResponse.json({ report: { month: row.month, title: row.title, summary: row.summary, next_steps: row.next_steps, saved_at: row.saved_at, figures } });
  }

  const [{ data: campaigns }, { data: reports }] = await Promise.all([
    supabaseAdmin.from("marketing_campaigns").select("id, name, objective, start_date, end_date, currency, platform_budgets, ad_links").in("project_id", ids),
    supabaseAdmin.from("client_ad_reports").select("month, title, summary, next_steps, totals:figures->current->totals, previous:figures->previous->totals").in("project_id", ids).order("month", { ascending: false }),
  ]);

  type Row = { id: string; name: string; objective: string | null; start_date: string | null; end_date: string | null; currency: string | null; platform_budgets: { platform: string; amount: number }[] | null; ad_links: AdLink[] | null };
  // Campaigns that ran at some point in the month.
  const running = ((campaigns ?? []) as Row[]).filter((c) => (!c.start_date || c.start_date <= last) && (!c.end_date || c.end_date >= from));
  const withFigures = await Promise.all(
    running.map(async (c) => {
      const linked = (c.ad_links ?? []).some((l) => l.campaigns.length);
      let totals: Totals | null = null;
      if (linked && from <= to) {
        try {
          totals = (await linkedTotals(c.ad_links ?? [], from, to)).totals;
        } catch {
          totals = null;
        }
      }
      return {
        id: c.id,
        name: c.name,
        objective: c.objective,
        start_date: c.start_date,
        end_date: c.end_date,
        currency: c.currency || "AED",
        budget: (c.platform_budgets ?? []).reduce((sum, b) => sum + (Number(b.amount) || 0), 0),
        platforms: (c.platform_budgets ?? []).filter((b) => Number(b.amount) > 0).map((b) => b.platform),
        totals,
      };
    }),
  );
  const totals = withFigures.reduce(
    (sum, c) =>
      c.totals
        ? { spend: sum.spend + c.totals.spend, impressions: sum.impressions + c.totals.impressions, reach: null, clicks: sum.clicks + c.totals.clicks, leads: sum.leads + c.totals.leads, messages: sum.messages + c.totals.messages }
        : sum,
    emptyTotals(),
  );

  return NextResponse.json({ month, campaigns: withFigures, totals, reports: reports ?? [] });
}
