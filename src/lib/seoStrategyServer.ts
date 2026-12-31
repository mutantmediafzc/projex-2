import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { shiftMonth } from "@/lib/seoArticles";
import { projectAiTargets, projectTargets, strategyMonthFor, strategyTitle, type AiTargetKey, type StrategyAi, type StrategyData, type StrategyDeliverables, type StrategyPriority, type TargetKey, focusForStrategy } from "@/lib/seoStrategy";
import { asked, type MonthData } from "@/lib/seoReportModel";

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

const path = (url: string) => {
  try {
    const u = new URL(url);
    return u.pathname === "/" ? u.hostname.replace(/^www\./, "") : decodeURIComponent(u.pathname).replace(/\/$/, "");
  } catch {
    return url;
  }
};
const list = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);
const quote = (items: string[]) => list(items.map((x) => `"${x}"`));

/**
 * The AI part of a strategy, from the report month's AI data: Google AI features (Search Console),
 * AI citations (Bing), the tracked AI questions and the AI readiness checks.
 */
export async function buildAiPlan(projectId: string, reportMonth: string, prCount: number | null): Promise<StrategyAi | null> {
  const prev = shiftMonth(reportMonth, -1);
  const [{ data: rows }, { data: settings }] = await Promise.all([
    supabaseAdmin
      .from("seo_monthly_data")
      .select("month, source, data")
      .eq("client_id", projectId)
      .in("source", ["gsc", "gsc_ai", "ai_citations", "ai_answers", "crawl"])
      .is("error", null)
      .gte("month", `${prev}-01`)
      .lte("month", `${reportMonth}-01`),
    supabaseAdmin.from("seo_report_settings").select("ai_prompts, competitors").eq("client_id", projectId).maybeSingle(),
  ]);
  const months: Record<string, MonthData> = {};
  for (const r of rows ?? []) (months[(r.month as string).slice(0, 7)] ??= {} as MonthData)[r.source as keyof MonthData] = r.data as never;
  const cur = months[reportMonth] ?? {};
  const before = months[prev] ?? {};
  if (!cur.gsc_ai && !cur.ai_citations && !cur.ai_answers && !cur.crawl && !(settings?.ai_prompts as string[] | null)?.length) return null;

  const checked = (cur.ai_answers?.answers ?? []).filter((a) => a.prompt);
  // Questions set in Settings but not yet checked against the AI assistants still belong in the plan.
  const prompts = ((settings?.ai_prompts as string[] | null) ?? []).filter(Boolean);
  const answers = checked.length
    ? checked
    : prompts.map((prompt) => ({ engine: "", prompt, named: null as boolean | null, competitorsNamed: [] as string[] }));
  const competitors = ((settings?.competitors as string[] | null) ?? []).map((d) => d.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "")).filter(Boolean);
  const crawl = cur.crawl as { scores?: { aiReadiness?: number }; ai?: { llmsTxt?: { found?: boolean }; crawlers?: { bot: string; allowed: boolean }[]; sitemapInRobots?: boolean }; site?: { structuredData?: number; pagesLoad?: number; businessMarkup?: number; faqMarkup?: number } } | undefined;
  const beforeCrawl = before.crawl as typeof crawl;
  const stat = (m: MonthData, c: typeof crawl): Partial<Record<AiTargetKey, number | null>> => ({
    ai_named: m.ai_answers?.answers.length ? m.ai_answers.answers.filter((a) => a.named).length : null,
    ai_impressions: m.gsc_ai?.totals.impressions ?? null,
    ai_pages: m.gsc_ai?.pageCount ?? null,
    ai_citations: m.ai_citations?.total ?? null,
    ai_readiness: c?.scores?.aiReadiness ?? null,
  });
  const targets = projectAiTargets(stat(cur, crawl), stat(before, beforeCrawl), checked.length || null).filter((t) => !(t.key === "ai_readiness" && (t.baseline ?? 0) >= 100));

  const actions: StrategyPriority[] = [];
  const unnamed = answers.filter((a) => a.named === false);
  const rivals = new Map<string, number>();
  for (const a of answers) for (const c of a.competitorsNamed ?? []) rivals.set(c, (rivals.get(c) ?? 0) + 1);
  const namedRivals = [...rivals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([d]) => d);

  // 1. The AI questions we track.
  if (checked.length && unnamed.length) {
    actions.push({
      title: "Get named in AI answers",
      detail: `AI assistants name the business in ${checked.length - unnamed.length} of the ${checked.length} questions we track. This month we publish clear, direct answers on the site for ${quote(unnamed.slice(0, 3).map((a) => a.prompt))}${namedRivals.length ? `, where AI currently names ${list(namedRivals)}` : ""}.`,
    });
  } else if (!checked.length && answers.length) {
    actions.push({
      title: "Win the AI questions we track",
      detail: `We track ${answers.length} questions people ask AI assistants, such as ${quote(answers.slice(0, 3).map((a) => a.prompt))}. This month we publish clear, direct answers to them on the site and check which assistants name the business.`,
    });
  }

  // 2. Pages Google's AI already shows.
  const aiPages = [...(cur.gsc_ai?.pages ?? [])].sort((a, b) => b.i - a.i).slice(0, 3);
  if (aiPages.length) {
    actions.push({
      title: "Strengthen the pages AI already shows",
      detail: `Google's AI features showed the site ${(cur.gsc_ai?.totals.impressions ?? 0).toLocaleString("en-GB")} times across ${cur.gsc_ai?.pageCount ?? aiPages.length} pages. ${list(aiPages.map((p) => path(p.url)))} lead, so we keep them current and add short question-and-answer sections with FAQ markup, so AI keeps choosing them.`,
    });
  }

  // 3. Searches that bring up AI answers, or failing that, the questions people ask Google.
  const seen = new Set<string>(answers.map((a) => a.prompt.toLowerCase()));
  const pick = (qs: { q: string; n: number }[]) =>
    qs
      .filter((q) => q.q && !seen.has(q.q.toLowerCase()))
      .sort((a, b) => b.n - a.n)
      .filter((q) => !seen.has(q.q.toLowerCase()) && seen.add(q.q.toLowerCase()))
      .slice(0, 3)
      .map((q) => q.q);
  const aiQueries = pick([...(cur.ai_citations?.queries ?? []).map((q) => ({ q: q.q, n: q.citations })), ...(cur.gsc_ai?.queries ?? []).map((q) => ({ q: q.q, n: q.i }))]);
  const questions = asked(cur);
  if (aiQueries.length) {
    actions.push({
      title: "Cover the searches that bring up AI answers",
      detail: `The searches where AI already draws on the site include ${quote(aiQueries)}. We build out the answers to these and the questions around them in this month's articles.`,
    });
  } else if (questions.length) {
    const top = pick(questions.map((t) => ({ q: t.q, n: t.i })));
    if (top.length)
      actions.push({
        title: "Answer the questions people ask",
        detail: `${questions.length.toLocaleString("en-GB")} question-style searches showed the site on Google, led by ${quote(top)}. AI assistants answer these same questions, so each article this month opens with a short, direct answer they can quote.`,
      });
  }

  // 4. Arabic answers.
  const ai = cur.gsc_ai;
  if (ai && ai.pageCount > 0 && ai.arabicPageCount < Math.max(3, ai.pageCount * 0.1)) {
    actions.push({
      title: "Add Arabic answers",
      detail: `Only ${ai.arabicPageCount} of the ${ai.pageCount} pages in Google's AI features are in Arabic (${(ai.arabicImpressions ?? 0).toLocaleString("en-GB")} impressions). Arabic versions of the leading AI pages give assistants an Arabic source to quote.`,
    });
  }

  // 5. Technical AI readiness.
  if (crawl) {
    const fixes: string[] = [];
    const blocked = (crawl.ai?.crawlers ?? []).filter((c) => !c.allowed).map((c) => c.bot);
    if (blocked.length) fixes.push(`allow ${list(blocked)} in robots.txt`);
    if (crawl.ai?.llmsTxt && !crawl.ai.llmsTxt.found) fixes.push("publish an llms.txt summary of the site");
    if (crawl.ai && crawl.ai.sitemapInRobots === false) fixes.push("list the sitemap in robots.txt");
    const sc = crawl.site;
    if (sc && typeof sc.structuredData === "number" && typeof sc.pagesLoad === "number" && sc.structuredData < sc.pagesLoad) fixes.push(`add structured data to the ${sc.pagesLoad - sc.structuredData} pages without it`);
    if (sc && sc.businessMarkup === 0) fixes.push("mark up the business details");
    if (sc && sc.faqMarkup === 0) fixes.push("mark up the FAQ answers");
    if (fixes.length) actions.push({ title: "Make the site easier for AI to read", detail: `To raise the AI readiness score we ${list(fixes)}.` });
  }

  // 6. Mentions on other sites.
  const rivalsToName = namedRivals.length ? namedRivals : competitors.slice(0, 3);
  if (rivalsToName.length || prCount) {
    actions.push({
      title: "Earn mentions on the sites AI reads",
      detail: `AI answers lean on other websites, not only the business's own.${rivalsToName.length ? ` ${namedRivals.length ? `${list(rivalsToName)} ${rivalsToName.length === 1 ? "is" : "are"} named more often` : `Competitors such as ${list(rivalsToName)} compete for the same answers`}, so` : " So"} ${prCount ? `this month's ${prCount === 1 ? "press release" : `${prCount} press releases`} and ` : ""}LinkedIn articles go out to build mentions on the sites AI draws from.`,
    });
  }

  return {
    targets,
    questions: answers.slice(0, 10).map((a) => ({ prompt: a.prompt, named: a.named, competitors: a.competitorsNamed ?? [] })),
    actions,
  };
}

/** Adds the AI plan to a strategy that has none. With force (the Redraft button) it replaces only the AI section. */
export async function fillAiPlan(projectId: string, month: string, force = false) {
  const { data: row } = await supabaseAdmin.from("seo_strategies").select("id, data").eq("project_id", projectId).eq("month", `${month}-01`).maybeSingle();
  const data = row?.data as StrategyData | undefined;
  if (!row || !data || (data.ai && !force) || !data.basedOn) return { filled: false };
  const ai = await buildAiPlan(projectId, data.basedOn, data.deliverables?.pr ?? null);
  if (!ai) return { filled: false };
  const { error } = await supabaseAdmin.from("seo_strategies").update({ data: { ...data, ai }, updated_at: new Date().toISOString() }).eq("id", row.id);
  if (error) throw new Error(error.message);
  return { filled: true };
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
    focus: focusForStrategy(nar.focus),
    priorities: (nar.priorities ?? []).map((p) => ({ title: p.title ?? "", detail: p.detail ?? "" })).filter((p) => p.title || p.detail),
    targets: projectTargets(history),
    deliverables: countDeliverables(targets, (blogs.data ?? []) as Blog[]),
  };
  const ai = await buildAiPlan(projectId, reportMonth, data.deliverables.pr);
  if (ai) data.ai = ai;
  // Focused countries rarely change: carry them over from the latest earlier strategy.
  const { data: earlier } = await supabaseAdmin.from("seo_strategies").select("data").eq("project_id", projectId).lt("month", `${month}-01`).order("month", { ascending: false }).limit(1).maybeSingle();
  const carried = (earlier?.data as StrategyData | undefined)?.countries;
  if (carried && (carried.priority?.length || carried.secondary?.length)) data.countries = carried;

  const { error } = await supabaseAdmin
    .from("seo_strategies")
    .upsert({ project_id: projectId, month: `${month}-01`, title: strategyTitle(client, month), status: "draft", data, created_by_user_id: userId }, { onConflict: "project_id,month", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
  return { created: true, month };
}
