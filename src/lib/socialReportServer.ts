import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { focusForStrategy } from "@/lib/seoStrategy";
import { reportPlatforms, savedMonth } from "@/lib/social/insights";
import { storiesInMonth } from "@/lib/social/stories";
import { competitorMonth } from "@/lib/social/competitors";
import { askClaudeJson } from "@/lib/claudeJson";
import { brandProfileForProject, brandProfilePrompt } from "@/lib/brandProfile";
import {
  normalisePillars,
  type SocialPillar,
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

type ReportPost = {
  id: string;
  subject: string | null;
  caption: string | null;
  content_type: string | null;
  workflow_status: string | null;
  platforms: string[] | null;
  scheduled_date: string | null;
  scheduled_time: string | null;
  image_asset_url: string | null;
  media_urls: { url: string; type: string }[] | null;
  publish_results: Record<string, { status?: string; url?: string | null }> | null;
};

/** Server-only: everything a social client's monthly report needs (figures, targets, deliverables, write-up). */
export async function loadSocialReport(projectId: string, month: string) {
  const next = `${shiftMonth(month, 1)}-01`;
  const [client, platforms, current, previous, strategy, posts, report, stories, competitors] = await Promise.all([
    supabaseAdmin.from("social_projects").select("name, calendar_name, company:companies(name, logo_url)").eq("id", projectId).maybeSingle(),
    reportPlatforms(projectId),
    savedMonth(projectId, month),
    savedMonth(projectId, shiftMonth(month, -1)),
    supabaseAdmin.from("social_strategies").select("data, status").eq("project_id", projectId).eq("month", `${month}-01`).maybeSingle(),
    supabaseAdmin
      .from("social_posts")
      .select("id, subject, caption, content_type, workflow_status, platforms, scheduled_date, scheduled_time, image_asset_url, media_urls, publish_results")
      .eq("project_id", projectId)
      .gte("scheduled_date", `${month}-01`)
      .lt("scheduled_date", next)
      .order("scheduled_date")
      .order("scheduled_time"),
    supabaseAdmin.from("social_monthly_reports").select("title, status, narrative, generated_at").eq("project_id", projectId).eq("month", `${month}-01`).maybeSingle(),
    storiesInMonth(projectId, month),
    competitorMonth(projectId, month),
  ]);
  const company = (Array.isArray(client.data?.company) ? client.data?.company[0] : client.data?.company) as { name?: string; logo_url?: string } | null;
  const clientName = (client.data?.calendar_name as string | null)?.trim() || company?.name || (client.data?.name as string) || "Client";
  const all = (posts.data ?? []) as ReportPost[];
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
    posts: all.map((p) => ({
      id: p.id,
      subject: p.subject,
      caption: p.caption,
      content_type: p.content_type,
      workflow_status: p.workflow_status,
      platforms: p.platforms ?? [],
      scheduled_date: p.scheduled_date,
      scheduled_time: p.scheduled_time,
      image: p.image_asset_url || (Array.isArray(p.media_urls) ? p.media_urls.find((m) => m?.type === "image")?.url : null) || null,
      links: Object.entries(p.publish_results ?? {})
        .filter(([, r]) => r?.status === "published" && r.url)
        .map(([platform, r]) => ({ platform, url: r.url as string })),
    })),
    stories,
    competitors: competitors.filter((c) => c.error == null && Object.keys(c.metrics).length > 0),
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
  // Pillars are written fresh from the account's recent content; the last ones are kept if that fails.
  const pillars = await suggestSocialPillars(projectId, month).catch(() => null);
  const data: SocialStrategyData = {
    basedOn: reportMonth,
    focus: focusForStrategy(narrative?.focus),
    priorities: narrative?.priorities ?? [],
    pillars: pillars?.length ? pillars : normalisePillars(before?.pillars),
    targets: projectSocialTargets(platforms.map((p) => p.platform), figures),
    deliverables: plannedPosts.length ? countDeliverables(plannedPosts) : (before?.deliverables ?? emptyDeliverables()),
    // Focused countries carry over from the previous month's strategy.
    ...(before?.countries ? { countries: before.countries } : {}),
  };
  const company = (Array.isArray(client.data?.company) ? client.data?.company[0] : client.data?.company) as { name?: string } | null;
  const clientName = (client.data?.calendar_name as string | null)?.trim() || company?.name || (client.data?.name as string) || "Client";
  const { error } = await supabaseAdmin
    .from("social_strategies")
    .insert({ project_id: projectId, month: `${month}-01`, title: socialStrategyTitle(clientName, month), data, created_by_user_id: userId });
  if (error) throw new Error(error.message);
  return { created: true, month };
}

const PILLAR_MODEL = process.env.CLAUDE_MODEL || "claude-haiku-5-5";

/**
 * Four to five content pillars for a strategy month, written by Claude from the brand profile, the last three
 * months of posts (what they were about and how the best ones did), the latest report's findings and focus,
 * and the pillars used before. The team edits them in the strategy.
 */
export async function suggestSocialPillars(projectId: string, month: string): Promise<SocialPillar[]> {
  const from = `${shiftMonth(month, -3)}-01`;
  const reportMonth = shiftMonth(month, -1);
  const [brand, posts, report, previous, history, client] = await Promise.all([
    brandProfileForProject(projectId).catch(() => null),
    supabaseAdmin.from("social_posts").select("subject, caption, content_type, scheduled_date").eq("project_id", projectId).gte("scheduled_date", from).lt("scheduled_date", `${month}-01`).order("scheduled_date", { ascending: false }).limit(90),
    supabaseAdmin.from("social_monthly_reports").select("narrative").eq("project_id", projectId).eq("month", `${reportMonth}-01`).maybeSingle(),
    supabaseAdmin.from("social_strategies").select("data").eq("project_id", projectId).lt("month", `${month}-01`).order("month", { ascending: false }).limit(1).maybeSingle(),
    Promise.all([0, 1, 2].map((i) => savedMonth(projectId, shiftMonth(reportMonth, -i)))),
    supabaseAdmin.from("social_projects").select("name, calendar_name, company:companies(name)").eq("id", projectId).maybeSingle(),
  ]);
  const company = (Array.isArray(client.data?.company) ? client.data?.company[0] : client.data?.company) as { name?: string } | null;
  const narrative = report.data?.narrative as SocialNarrative | null | undefined;
  const facts = {
    client: (client.data?.calendar_name as string | null)?.trim() || company?.name || (client.data?.name as string) || "Client",
    strategyMonth: month,
    recentPosts: ((posts.data ?? []) as { subject: string | null; caption: string | null; content_type: string | null }[]).map((p) => ({
      subject: p.subject,
      caption: (p.caption ?? "").slice(0, 160),
      type: p.content_type,
    })),
    bestPosts: history
      .flat()
      .filter((r) => !r.error)
      .flatMap((r) => (r.top_posts ?? []).map((p) => ({ platform: r.platform, caption: (p.caption ?? "").slice(0, 120), views: p.views, engagement: p.engagement })))
      .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
      .slice(0, 10),
    lastReport: narrative ? { focus: narrative.focus, findings: narrative.findings?.map((f) => `${f.movement}: ${f.found}`), priorities: narrative.priorities?.map((p) => p.title) } : null,
    previousPillars: normalisePillars((previous.data?.data as SocialStrategyData | undefined)?.pillars).map((p) => p.title),
  };
  const out = await askClaudeJson<{ pillars: SocialPillar[] }>({
    model: PILLAR_MODEL,
    max_tokens: 1500,
    system: [
      ...(brandProfilePrompt(brand) ? [brandProfilePrompt(brand)] : []),
      "You plan the content pillars in Mutant Media's monthly social media strategy for a client. Mutant Media is a Dubai creative and growth agency.",
      "A pillar is a recurring subject the account's posts keep coming back to, broad enough for several posts a month and specific to this brand, never generic (not 'Engagement' or 'Promotions').",
      "Ground them in what the account already posts and what performed best; keep a previous pillar where it still earns its place, and add one where the last report's findings point to a gap.",
      "Plain language the client understands. British English. Never use em dashes. Never mention tools, data providers or internal setup.",
      "Return only JSON: { pillars: [4 to 5 of { title (2 to 5 words), detail (one sentence: what posts under it show, with an example angle) }] }.",
    ].join("\n"),
    messages: [{ role: "user", content: `Facts (JSON):\n${JSON.stringify(facts)}` }],
  });
  return normalisePillars(out?.pillars).filter((p) => p.title.trim()).slice(0, 6);
}
