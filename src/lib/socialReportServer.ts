import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { reportPlatforms, savedMonth } from "@/lib/social/insights";
import {
  countDeliverables,
  emptyDeliverables,
  projectSocialTargets,
  shiftMonth,
  socialStrategyTitle,
  strategyMonthFor,
  type SocialMetricKey,
  type SocialNarrative,
  type SocialStrategyData,
} from "@/lib/socialStrategy";

/** Server-only: everything a social client's monthly report needs (figures, targets, deliverables, write-up). */
export async function loadSocialReport(projectId: string, month: string) {
  const next = `${shiftMonth(month, 1)}-01`;
  const [client, platforms, current, previous, strategy, posts, report] = await Promise.all([
    supabaseAdmin.from("social_projects").select("name, calendar_name, company:companies(name, logo_url)").eq("id", projectId).maybeSingle(),
    reportPlatforms(projectId),
    savedMonth(projectId, month),
    savedMonth(projectId, shiftMonth(month, -1)),
    supabaseAdmin.from("social_strategies").select("data, status").eq("project_id", projectId).eq("month", `${month}-01`).maybeSingle(),
    supabaseAdmin.from("social_posts").select("content_type, workflow_status").eq("project_id", projectId).gte("scheduled_date", `${month}-01`).lt("scheduled_date", next),
    supabaseAdmin.from("social_monthly_reports").select("title, status, narrative, generated_at").eq("project_id", projectId).eq("month", `${month}-01`).maybeSingle(),
  ]);
  const company = (Array.isArray(client.data?.company) ? client.data?.company[0] : client.data?.company) as { name?: string; logo_url?: string } | null;
  const clientName = (client.data?.calendar_name as string | null)?.trim() || company?.name || (client.data?.name as string) || "Client";
  const all = (posts.data ?? []) as { content_type: string | null; workflow_status: string | null }[];
  const plan = strategy.data?.data as SocialStrategyData | undefined;
  return {
    clientName,
    logo: company?.logo_url ?? null,
    platforms: platforms.map((p) => p.platform),
    current,
    previous,
    targets: plan?.targets ?? [],
    deliverables: {
      planned: plan?.deliverables ?? countDeliverables(all),
      done: countDeliverables(all.filter((p) => p.workflow_status === "published")),
    },
    report: (report.data as { title: string | null; status: "draft" | "published"; narrative: SocialNarrative | null; generated_at: string | null } | null) ?? null,
  };
}

/** Drafts next month's strategy from a report month, unless one exists. Targets come from the figures, deliverables from the calendar. */
export async function draftSocialStrategy(projectId: string, reportMonth: string, userId: string | null) {
  const month = strategyMonthFor(reportMonth);
  const { data: existing } = await supabaseAdmin.from("social_strategies").select("id").eq("project_id", projectId).eq("month", `${month}-01`).maybeSingle();
  if (existing) return { created: false, month };

  const months = [0, 1, 2, 3].map((i) => shiftMonth(reportMonth, -i));
  const [platforms, history, report, prevStrategy, client, planned] = await Promise.all([
    reportPlatforms(projectId),
    Promise.all(months.map((m) => savedMonth(projectId, m))),
    supabaseAdmin.from("social_monthly_reports").select("narrative").eq("project_id", projectId).eq("month", `${reportMonth}-01`).maybeSingle(),
    supabaseAdmin.from("social_strategies").select("data").eq("project_id", projectId).eq("month", `${reportMonth}-01`).maybeSingle(),
    supabaseAdmin.from("social_projects").select("name, calendar_name, company:companies(name)").eq("id", projectId).maybeSingle(),
    supabaseAdmin.from("social_posts").select("content_type").eq("project_id", projectId).gte("scheduled_date", `${month}-01`).lt("scheduled_date", `${shiftMonth(month, 1)}-01`),
  ]);
  const figures = history.map((rows) => Object.fromEntries(rows.map((r) => [r.platform, r.metrics as Partial<Record<SocialMetricKey, number>>])));
  const narrative = report.data?.narrative as SocialNarrative | null | undefined;
  const before = prevStrategy.data?.data as SocialStrategyData | undefined;
  const plannedPosts = (planned.data ?? []) as { content_type: string | null }[];
  const data: SocialStrategyData = {
    basedOn: reportMonth,
    focus: narrative?.focus ?? "",
    priorities: narrative?.priorities ?? [],
    pillars: before?.pillars ?? [],
    themes: [],
    targets: projectSocialTargets(platforms.map((p) => p.platform), figures),
    deliverables: plannedPosts.length ? countDeliverables(plannedPosts) : (before?.deliverables ?? emptyDeliverables()),
  };
  const company = (Array.isArray(client.data?.company) ? client.data?.company[0] : client.data?.company) as { name?: string } | null;
  const clientName = (client.data?.calendar_name as string | null)?.trim() || company?.name || (client.data?.name as string) || "Client";
  const { error } = await supabaseAdmin
    .from("social_strategies")
    .insert({ project_id: projectId, month: `${month}-01`, title: socialStrategyTitle(clientName, month), data, created_by_user_id: userId });
  if (error) throw new Error(error.message);
  return { created: true, month };
}
