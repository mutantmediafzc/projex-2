import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { findPortal } from "@/lib/portal";
import { savedMonth, type MonthMetrics, type TopPost } from "@/lib/social/insights";
import { shiftMonth, type SocialNarrative, type SocialStrategyData } from "@/lib/socialStrategy";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const KEYS = ["views", "reach", "engagement", "net_followers", "followers_total", "posts"] as const;
type Key = (typeof KEYS)[number];
export type SocialTotals = Partial<Record<Key, number>>;
export type SocialPlatformRow = { platform: string; now: MonthMetrics; before: MonthMetrics };
export type SocialAnalytics = {
  month: string;
  platforms: SocialPlatformRow[];
  now: SocialTotals;
  before: SocialTotals;
  series: { month: string; views: number | null; reach: number | null; engagement: number | null }[];
  topPosts: (TopPost & { platform: string })[];
};
export type SocialStrategyItem = { month: string; title: string | null; data: SocialStrategyData };
export type SocialReportItem = {
  month: string;
  title: string | null;
  narrative: Pick<SocialNarrative, "summary" | "bottomLine" | "findings" | "priorities" | "focus"> | null;
  now: SocialTotals;
  before: SocialTotals;
};

const dubaiMonth = () => new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 7);

function totals(rows: Awaited<ReturnType<typeof savedMonth>>): SocialTotals {
  const out: SocialTotals = {};
  for (const r of rows) {
    if (r.error) continue;
    for (const k of KEYS) {
      const v = r.metrics?.[k];
      if (typeof v === "number" && Number.isFinite(v)) out[k] = (out[k] ?? 0) + v;
    }
  }
  return out;
}

/**
 * Public: one social calendar's Analytics, Strategy or Reports for the client portal (?calendar=&view=).
 * Only strategies and reports the team has published are shared; drafts stay internal.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { company, error, status } = await findPortal(token);
  if (!company) return NextResponse.json({ error }, { status });

  const sp = request.nextUrl.searchParams;
  const calendarId = sp.get("calendar") ?? "";
  const { data: cal } = await supabaseAdmin.from("social_projects").select("id, service").eq("id", calendarId).eq("company_id", company.id).maybeSingle();
  if (!cal || (cal.service ?? "social") !== "social") return NextResponse.json({ error: "This calendar isn't available." }, { status: 404 });

  const view = sp.get("view");
  if (view === "analytics") {
    const month = /^\d{4}-\d{2}$/.test(sp.get("month") ?? "") ? (sp.get("month") as string) : dubaiMonth();
    const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
    const [history, before] = await Promise.all([Promise.all(months.map((m) => savedMonth(cal.id, m))), savedMonth(cal.id, shiftMonth(month, -1))]);
    const now = history[5];
    const platforms: SocialPlatformRow[] = [...new Set([...now, ...before].filter((r) => !r.error).map((r) => r.platform))].map((platform) => ({
      platform,
      now: now.find((r) => r.platform === platform && !r.error)?.metrics ?? {},
      before: before.find((r) => r.platform === platform && !r.error)?.metrics ?? {},
    }));
    const series = months.map((m, i) => {
      const t = totals(history[i]);
      return { month: m, views: t.views ?? null, reach: t.reach ?? null, engagement: t.engagement ?? null };
    });
    const topPosts = now
      .filter((r) => !r.error)
      .flatMap((r) => (r.top_posts ?? []).map((p) => ({ ...p, platform: r.platform })))
      .sort((a, b) => (b.views ?? b.engagement ?? 0) - (a.views ?? a.engagement ?? 0))
      .slice(0, 6);
    return NextResponse.json({ month, platforms, now: totals(now), before: totals(before), series, topPosts } satisfies SocialAnalytics);
  }

  if (view === "strategy") {
    const { data } = await supabaseAdmin.from("social_strategies").select("month, title, data").eq("project_id", cal.id).eq("status", "published").order("month", { ascending: false }).limit(12);
    const items: SocialStrategyItem[] = ((data ?? []) as { month: string; title: string | null; data: SocialStrategyData }[]).map((r) => ({ month: r.month.slice(0, 7), title: r.title, data: r.data }));
    return NextResponse.json({ items });
  }

  if (view === "reports") {
    const { data } = await supabaseAdmin
      .from("social_monthly_reports")
      .select("month, title, narrative")
      .eq("project_id", cal.id)
      .eq("status", "published")
      .order("month", { ascending: false })
      .limit(12);
    const rows = (data ?? []) as { month: string; title: string | null; narrative: SocialNarrative | null }[];
    const items: SocialReportItem[] = await Promise.all(
      rows.map(async (r) => {
        const month = r.month.slice(0, 7);
        const [now, before] = await Promise.all([savedMonth(cal.id, month), savedMonth(cal.id, shiftMonth(month, -1))]);
        const n = r.narrative;
        return {
          month,
          title: r.title,
          narrative: n ? { summary: n.summary, bottomLine: n.bottomLine, findings: n.findings ?? [], priorities: n.priorities ?? [], focus: n.focus } : null,
          now: totals(now),
          before: totals(before),
        };
      }),
    );
    return NextResponse.json({ items });
  }

  return NextResponse.json({ error: "Pick a view." }, { status: 400 });
}
