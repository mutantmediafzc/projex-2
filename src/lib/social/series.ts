import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { shiftMonth } from "@/lib/socialStrategy";

export type SocialSeriesPoint = { month: string; views: number | null; reach: number | null; engagement: number | null; net_followers: number | null };
const KEYS = ["views", "reach", "engagement", "net_followers"] as const;

/** The six months up to and including the given one, summed across platforms (the report's small charts). */
export async function socialSeries(projectId: string, month: string): Promise<SocialSeriesPoint[]> {
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
  const { data } = await supabaseAdmin
    .from("social_monthly_metrics")
    .select("month, metrics, error")
    .eq("project_id", projectId)
    .in("month", months.map((m) => `${m}-01`));
  return months.map((m) => {
    const rows = ((data ?? []) as { month: string; metrics: Record<string, unknown> | null; error: string | null }[]).filter((r) => r.month.slice(0, 7) === m && !r.error);
    const point: SocialSeriesPoint = { month: m, views: null, reach: null, engagement: null, net_followers: null };
    for (const r of rows) {
      for (const k of KEYS) {
        const v = r.metrics?.[k];
        if (typeof v === "number" && Number.isFinite(v)) point[k] = (point[k] ?? 0) + v;
      }
    }
    return point;
  });
}
