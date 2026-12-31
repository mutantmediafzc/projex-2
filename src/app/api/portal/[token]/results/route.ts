import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { findPortal } from "@/lib/portal";
import { savedMonth } from "@/lib/social/insights";
import { loadReport } from "@/lib/seoReportServer";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const dubaiMonth = (shift = 0) => {
  const d = new Date(Date.now() + 4 * 3_600_000);
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + shift, 1));
  return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, "0")}`;
};

type Pair = [number | null, number | null];
export type PortalSocialResult = {
  month: string;
  previousMonth: string;
  reach: Pair;
  views: Pair;
  engagement: Pair;
  newFollowers: Pair;
  followers: number | null;
  platforms: string[];
};
export type PortalSeoResult = {
  calendarId: string;
  month: string;
  aiImpressions: Pair;
  aiPages: Pair;
  citations: Pair;
  trackedTop10: Pair;
  trackedTop3: Pair;
  tracked: number;
  clicks: Pair;
  leads: Pair;
  websiteClicks: Pair;
  bottomLine: string | null;
};
export type PortalResults = { social: PortalSocialResult | null; seo: PortalSeoResult[] };

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * Public: the client's results for the portal Home. Social figures are this month so far next to last month
 * (summed across the connected platforms); SEO & GEO comes from the latest monthly report already shared
 * with the client, never from one still being prepared.
 */
export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { company, error, status } = await findPortal(token);
  if (!company) return NextResponse.json({ error }, { status });

  const { data: calendars } = await supabaseAdmin.from("social_projects").select("id, service").eq("company_id", company.id).in("status", ["active", "paused"]);
  const cal = (calendars ?? []) as { id: string; service: string | null }[];
  const socialIds = cal.filter((c) => (c.service ?? "social") === "social").map((c) => c.id);
  const seoIds = cal.filter((c) => c.service === "seo").map((c) => c.id);

  // Social: this month so far and last month, across every connected platform of every social calendar.
  let social: PortalSocialResult | null = null;
  if (socialIds.length) {
    const month = dubaiMonth();
    const previousMonth = dubaiMonth(-1);
    const [now, before] = await Promise.all([
      Promise.all(socialIds.map((id) => savedMonth(id, month))).then((r) => r.flat()),
      Promise.all(socialIds.map((id) => savedMonth(id, previousMonth))).then((r) => r.flat()),
    ]);
    const sum = (rows: typeof now, key: "reach" | "views" | "engagement" | "net_followers") => {
      const vals = rows.filter((r) => !r.error).map((r) => num(r.metrics?.[key])).filter((v): v is number => v != null);
      return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
    };
    const followers = now.filter((r) => !r.error).map((r) => num(r.metrics?.followers_total)).filter((v): v is number => v != null);
    if (now.length || before.length)
      social = {
        month,
        previousMonth,
        reach: [sum(before, "reach"), sum(now, "reach")],
        views: [sum(before, "views"), sum(now, "views")],
        engagement: [sum(before, "engagement"), sum(now, "engagement")],
        newFollowers: [sum(before, "net_followers"), sum(now, "net_followers")],
        followers: followers.length ? followers.reduce((a, b) => a + b, 0) : null,
        platforms: [...new Set(now.filter((r) => !r.error).map((r) => r.platform))],
      };
  }

  // SEO & GEO: the latest report the team has generated and shared, per SEO calendar.
  const seo: PortalSeoResult[] = [];
  if (seoIds.length) {
    const { data: reports } = await supabaseAdmin.from("social_reports").select("project_id, report_month, kpi_data").in("project_id", seoIds).order("report_month", { ascending: false });
    for (const id of seoIds) {
      const latest = ((reports ?? []) as { project_id: string; report_month: string; kpi_data: { generated?: boolean; draft?: boolean } | null }[]).find(
        (r) => r.project_id === id && r.kpi_data?.generated && !r.kpi_data?.draft,
      );
      if (!latest) continue;
      const month = latest.report_month.slice(0, 7);
      const report = await loadReport(id, month).catch(() => null);
      if (!report) continue;
      const g = report.model.glance;
      const pair = (p: readonly unknown[]): Pair => [num(p[0]), num(p[1])];
      seo.push({
        calendarId: id,
        month,
        aiImpressions: pair(g.aiImpressions),
        aiPages: pair(g.aiPages),
        citations: pair(g.citations),
        trackedTop10: pair(g.trackedTop10),
        trackedTop3: pair(g.trackedTop3),
        tracked: report.model.tracked?.length ?? 0,
        clicks: pair(g.clicks),
        leads: pair(g.leads),
        websiteClicks: pair(g.websiteClicks),
        bottomLine: report.narrative?.bottomLine?.trim() || null,
      });
    }
  }

  return NextResponse.json({ social, seo } satisfies PortalResults);
}
