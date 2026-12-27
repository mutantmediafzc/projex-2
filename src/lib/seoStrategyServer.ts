import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { shiftMonth } from "@/lib/seoArticles";
import { projectTargets, strategyMonthFor, strategyTitle, type StrategyData, type StrategyDeliverables, type TargetKey } from "@/lib/seoStrategy";

type Narrative = { focus?: string; priorities?: { title?: string; detail?: string }[] };
type Blog = { content_type: string | null; platforms: string[] | null };

/** Planned deliverables: the month's targets from the Articles tab, otherwise what is already on the calendar. */
function countDeliverables(targets: Record<string, number> | undefined, blogs: Blog[]): StrategyDeliverables {
  const has = (key: string) => typeof targets?.[key] === "number";
  const on = (p: string) => blogs.filter((b) => (b.platforms ?? []).includes(p)).length;
  return {
    on_page: has("on_page") ? targets!.on_page : blogs.filter((b) => (b.platforms ?? []).includes("website") || (b.content_type === "on_page" && !(b.platforms ?? []).length)).length,
    linkedin: has("linkedin") ? targets!.linkedin : on("linkedin"),
    gmb: has("gmb") ? targets!.gmb : on("google_business_profile"),
    pr: has("pr") ? targets!.pr : blogs.filter((b) => b.content_type === "press_release").length,
  };
}

/**
 * Drafts next month's strategy from a generated report: the report's focus and priorities, targets
 * projected from recent months, and the month's planned deliverables. Never touches a strategy that
 * already exists for that month, so a report regenerated later can't overwrite the team's edits.
 */
export async function draftStrategyFromReport(projectId: string, reportMonth: string, userId: string | null) {
  const month = strategyMonthFor(reportMonth);
  const { data: existing } = await supabaseAdmin.from("seo_strategies").select("id").eq("project_id", projectId).eq("month", `${month}-01`).maybeSingle();
  if (existing) return { created: false, month };

  const [reports, narrative, project, blogs] = await Promise.all([
    supabaseAdmin.from("social_reports").select("report_month, kpi_data").eq("project_id", projectId).lte("report_month", `${reportMonth}-01`).order("report_month", { ascending: false }).limit(6),
    supabaseAdmin.from("seo_monthly_data").select("data").eq("client_id", projectId).eq("source", "narrative").eq("month", `${reportMonth}-01`).maybeSingle(),
    supabaseAdmin.from("social_projects").select("name, article_targets, company:companies(name)").eq("id", projectId).maybeSingle(),
    supabaseAdmin.from("website_blogs").select("content_type, platforms").eq("project_id", projectId).gte("scheduled_date", `${month}-01`).lt("scheduled_date", `${shiftMonth(month, 1)}-01`),
  ]);

  const history = (reports.data ?? [])
    .map((r) => (r.kpi_data ?? {}) as Record<string, unknown>)
    .filter((k) => k.generated && !k.draft) as Partial<Record<TargetKey | "tracked_searches", number | null>>[];
  // Only a generated report seeds a strategy.
  if (!history.length || (reports.data?.[0]?.report_month as string | undefined)?.slice(0, 7) !== reportMonth) return { created: false, month };

  const nar = (narrative.data?.data ?? {}) as Narrative;
  const company = (Array.isArray(project.data?.company) ? project.data?.company[0] : project.data?.company) as { name?: string } | null;
  const client = company?.name || (project.data?.name as string) || "Client";
  const targets = (project.data?.article_targets as Record<string, Record<string, number>> | null)?.[month];

  const data: StrategyData = {
    basedOn: reportMonth,
    focus: nar.focus ?? "",
    priorities: (nar.priorities ?? []).map((p) => ({ title: p.title ?? "", detail: p.detail ?? "" })).filter((p) => p.title || p.detail),
    targets: projectTargets(history),
    deliverables: countDeliverables(targets, (blogs.data ?? []) as Blog[]),
  };

  const { error } = await supabaseAdmin
    .from("seo_strategies")
    .upsert({ project_id: projectId, month: `${month}-01`, title: strategyTitle(client, month), status: "draft", data, created_by_user_id: userId }, { onConflict: "project_id,month", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
  return { created: true, month };
}
