import { shiftMonth } from "@/lib/seoArticles";

/** Monthly SEO & GEO strategy, stored in seo_strategies.data. */
export type StrategyPriority = { title: string; detail: string };
export type StrategyTarget = { key: TargetKey; label: string; baseline: number | null; target: number | null };
export type StrategyDeliverables = { on_page: number | null; linkedin: number | null; gmb: number | null; pr: number | null };
export type StrategyData = {
  /** The report month ("YYYY-MM") the draft was written from. */
  basedOn: string | null;
  focus: string;
  priorities: StrategyPriority[];
  targets: StrategyTarget[];
  deliverables: StrategyDeliverables;
  /** AI search plan: targets, the AI questions we track, and the actions for the month. */
  ai?: StrategyAi;
  /** Countries the month targets: priority first, then secondary. */
  countries?: { priority: string[]; secondary: string[] };
};
export type AiTargetKey = "ai_named" | "ai_impressions" | "ai_pages" | "ai_citations" | "ai_readiness";
export type StrategyAiTarget = { key: AiTargetKey; label: string; baseline: number | null; target: number | null; outOf?: number | null };
export type StrategyAiQuestion = { prompt: string; named: boolean | null; competitors: string[] };
export type StrategyAi = { targets: StrategyAiTarget[]; questions: StrategyAiQuestion[]; actions: StrategyPriority[] };

export const AI_TARGET_METRICS: { key: AiTargetKey; label: string }[] = [
  { key: "ai_named", label: "AI questions that name the business" },
  { key: "ai_impressions", label: "Impressions in Google AI features" },
  { key: "ai_pages", label: "Pages shown in Google AI features" },
  { key: "ai_citations", label: "Times AI answers cited the site" },
  { key: "ai_readiness", label: "AI readiness score" },
];
export type StrategyRow = { id: string; project_id: string; month: string; title: string | null; status: "draft" | "published"; data: StrategyData; created_at: string; updated_at: string };

export type TargetKey = "clicks" | "impressions" | "search_queries" | "top10" | "top3" | "leads";

export const TARGET_METRICS: { key: TargetKey; label: string }[] = [
  { key: "clicks", label: "Google clicks" },
  { key: "impressions", label: "Google impressions" },
  { key: "search_queries", label: "Keywords showing the site" },
  { key: "top10", label: "Tracked keywords in the top 10" },
  { key: "top3", label: "Tracked keywords in the top 3" },
  { key: "leads", label: "Leads (forms and purchases)" },
];

export const DELIVERABLES: { key: keyof StrategyDeliverables; label: string }[] = [
  { key: "on_page", label: "Website articles" },
  { key: "linkedin", label: "LinkedIn articles" },
  { key: "gmb", label: "Google Business Profile posts" },
  { key: "pr", label: "Press releases" },
];

export const strategyTitle = (client: string, month: string) => {
  const [y, m] = month.split("-").map(Number);
  const name = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  return `${client} ${name} SEO & GEO Strategy`;
};

/** The strategy for the month after a report. */
export const strategyMonthFor = (reportMonth: string) => shiftMonth(reportMonth, 1);

type Kpi = Partial<Record<TargetKey | "tracked_searches", number | null>>;

function round(n: number) {
  if (n >= 10000) return Math.round(n / 100) * 100;
  if (n >= 1000) return Math.round(n / 10) * 10;
  return Math.round(n);
}

/**
 * Targets carry the last three months' average growth forward, between +5% and +25% a month
 * (+10% when there is only one month to go on). Counts out of the tracked list rise by at least one
 * and never pass the number tracked. Every target stays editable.
 */
export function projectTargets(history: Kpi[]): StrategyTarget[] {
  const latest = history[0] ?? {};
  const tracked = typeof latest.tracked_searches === "number" ? latest.tracked_searches : null;
  return TARGET_METRICS.map(({ key, label }) => {
    const baseline = typeof latest[key] === "number" ? (latest[key] as number) : null;
    if (baseline === null) return { key, label, baseline, target: null };
    const rates: number[] = [];
    for (let i = 0; i < Math.min(3, history.length - 1); i++) {
      const now = history[i]?.[key];
      const before = history[i + 1]?.[key];
      if (typeof now === "number" && typeof before === "number" && before > 0) rates.push(now / before - 1);
    }
    const growth = rates.length ? Math.min(0.25, Math.max(0.05, rates.reduce((s, r) => s + r, 0) / rates.length)) : 0.1;
    let target = round(baseline * (1 + growth));
    if (key === "top10" || key === "top3" || key === "leads") target = Math.max(baseline + 1, Math.round(baseline * (1 + growth)));
    if ((key === "top10" || key === "top3") && tracked !== null) target = Math.min(target, tracked);
    return { key, label, baseline, target };
  });
}

/**
 * AI targets. Named questions rise by two (never past the number asked); AI impressions and
 * citations carry last month's growth forward between +10% and +30% (+15% with one month);
 * pages shown rise by at least two; the readiness score aims one check higher (each is 20 points).
 */
export function projectAiTargets(now: Partial<Record<AiTargetKey, number | null>>, before: Partial<Record<AiTargetKey, number | null>>, asked: number | null): StrategyAiTarget[] {
  const grow = (n: number, b: number | null | undefined) => {
    const rate = typeof b === "number" && b > 0 ? Math.min(0.3, Math.max(0.1, n / b - 1)) : 0.15;
    return round(n * (1 + rate));
  };
  return AI_TARGET_METRICS.flatMap(({ key, label }) => {
    const base = now[key];
    if (typeof base !== "number") return [];
    let target: number;
    if (key === "ai_named") target = Math.min(asked ?? base + 2, base + 2);
    else if (key === "ai_pages") target = Math.max(base + 2, Math.round(base * 1.1));
    else if (key === "ai_readiness") target = Math.min(100, base + 20);
    else target = grow(base, before[key]);
    return [{ key, label, baseline: base, target, outOf: key === "ai_named" ? asked : null }];
  });
}

/**
 * The report's focus is written for "next month"; in that month's strategy it is this month.
 * "Next month, turn AI citations…" becomes "This month, turn AI citations…".
 */
export function focusForStrategy(focus: string | null | undefined) {
  return (focus ?? "").replace(/^\s*next month\b,?\s*/i, "This month, ");
}
