/** Monthly social media strategy and report, the same pattern as SEO & GEO (seoStrategy.ts). */

export const SOCIAL_PLATFORMS = ["instagram", "facebook", "tiktok", "youtube"] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];
export const PLATFORM_NAMES: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", youtube: "YouTube" };

export type SocialMetricKey = "views" | "reach" | "engagement" | "net_followers";
export const SOCIAL_METRICS: { key: SocialMetricKey; label: string; only?: SocialPlatform[] }[] = [
  { key: "views", label: "Views" },
  { key: "reach", label: "Reach", only: ["instagram", "facebook"] },
  { key: "engagement", label: "Engagement" },
  { key: "net_followers", label: "Net new followers" },
];

export type SocialTarget = { platform: string; key: SocialMetricKey; label: string; baseline: number | null; target: number | null };
export type SocialPriority = { title: string; detail: string };
/** A content pillar: a recurring subject the posts come back to, with what it covers. */
export type SocialPillar = { title: string; detail: string };

/** Pillars were saved as plain names before they had a description; read either. */
export function normalisePillars(raw: unknown): SocialPillar[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((p) => (typeof p === "string" ? { title: p, detail: "" } : p && typeof p === "object" ? { title: String((p as SocialPillar).title ?? ""), detail: String((p as SocialPillar).detail ?? "") } : null))
    .filter((p): p is SocialPillar => p !== null);
}
export type DeliverableKey = "reels" | "statics" | "carousels" | "stories" | "long_form";
export type SocialDeliverables = Record<DeliverableKey, number | null>;

export const SOCIAL_DELIVERABLES: { key: DeliverableKey; label: string; types: string[] }[] = [
  { key: "reels", label: "Reels", types: ["Reel (9:16)", "Reel (9:16) + Story (9:16)"] },
  { key: "statics", label: "Static posts", types: ["Static Post (4:5)", "Static Post (4:5) + Story (9:16)"] },
  { key: "carousels", label: "Carousels", types: ["Carousel Post (4:5)"] },
  { key: "stories", label: "Stories", types: ["Story (9:16)", "Static Post (4:5) + Story (9:16)", "Reel (9:16) + Story (9:16)"] },
  { key: "long_form", label: "Long-form videos", types: ["Long-Form Video (16:9)"] },
];

export type SocialStrategyData = {
  /** The report month ("YYYY-MM") the draft was written from. */
  basedOn: string | null;
  focus: string;
  priorities: SocialPriority[];
  pillars: SocialPillar[];
  targets: SocialTarget[];
  deliverables: SocialDeliverables;
  /** Countries the month targets: priority first, then secondary. */
  countries?: { priority: string[]; secondary: string[] };
};
export type SocialStrategyRow = { id: string; project_id: string; month: string; title: string | null; status: "draft" | "published"; data: SocialStrategyData; created_at: string; updated_at: string };

export type SocialNarrative = {
  summary: string;
  bottomLine: string;
  findings: { movement: string; direction: "UP" | "DOWN" | "NEW" | "LEVEL" | "CHECK"; found: string; impact: string }[];
  priorities: SocialPriority[];
  focus: string;
  notes: Record<string, string>;
};

export const emptyDeliverables = (): SocialDeliverables => ({ reels: null, statics: null, carousels: null, stories: null, long_form: null });

export const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

export const monthLabel = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
};

export const socialStrategyTitle = (client: string, month: string) => `${client} ${monthLabel(month)} Social Media Strategy`;
/** "01-30 November 2026" (a month in progress runs to yesterday), the same period wording as the SEO & GEO reports. */
export function reportPeriod(month: string) {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const today = new Date();
  const isCurrent = today.getFullYear() === y && today.getMonth() + 1 === m;
  const end = isCurrent ? Math.max(1, today.getDate() - 1) : last;
  return `01-${String(end).padStart(2, "0")} ${monthLabel(month)}`;
}
/** "Libya Build 01-30 November 2026 Social Media Report" */
export const socialReportTitle = (client: string, month: string) => `${client} ${reportPeriod(month)} Social Media Report`;

/** The strategy for the month after a report. */
export const strategyMonthFor = (reportMonth: string) => shiftMonth(reportMonth, 1);

/** Counts each deliverable among posts, by content type. A Static + Story post counts as both. */
export function countDeliverables(posts: { content_type: string | null }[]): SocialDeliverables {
  const out = emptyDeliverables();
  for (const d of SOCIAL_DELIVERABLES) out[d.key] = posts.filter((p) => d.types.includes(p.content_type ?? "")).length;
  return out;
}

function round(n: number) {
  if (Math.abs(n) >= 10000) return Math.round(n / 100) * 100;
  if (Math.abs(n) >= 1000) return Math.round(n / 10) * 10;
  return Math.round(n);
}

type MonthFigures = Partial<Record<string, Partial<Record<SocialMetricKey, number>>>>;

/** Every target asks for 5% more than the report month's figure; the team edits any that should differ. */
export const TARGET_UPLIFT = 0.05;

/**
 * Targets per platform: the report month's figure plus 5%. Net new followers can be zero or negative, so
 * they aim 5% better than the figure, by at least one follower. Every target stays editable.
 */
export function projectSocialTargets(platforms: string[], history: MonthFigures[]): SocialTarget[] {
  const latest = history[0] ?? {};
  return platforms.flatMap((platform) =>
    SOCIAL_METRICS.filter((m) => !m.only || m.only.includes(platform as SocialPlatform)).map(({ key, label }) => {
      const baseline = latest[platform]?.[key];
      if (typeof baseline !== "number") return { platform, key, label, baseline: null, target: null };
      return { platform, key, label, baseline, target: socialTarget(key, baseline) };
    }),
  );
}

export function socialTarget(key: SocialMetricKey, baseline: number) {
  if (key === "net_followers") return baseline + Math.max(1, Math.round(Math.abs(baseline) * TARGET_UPLIFT));
  return round(baseline * (1 + TARGET_UPLIFT));
}

export type FigureKey = "views" | "reach" | "engagement" | "net_followers" | "followers_total" | "posts";
export const TOTAL_FIGURES: { key: FigureKey; label: string; signed?: boolean }[] = [
  { key: "views", label: "Views" },
  { key: "reach", label: "Reach" },
  { key: "engagement", label: "Engagement" },
  { key: "net_followers", label: "Net new followers", signed: true },
  { key: "followers_total", label: "Followers" },
  { key: "posts", label: "Posts published" },
];

/** Adds the platforms' figures into one set for the month. A figure no platform reported stays undefined. */
export function totalFigures(rows: { metrics: Partial<Record<string, number | null>> }[]) {
  const out: Partial<Record<FigureKey | "engagement_rate", number>> = {};
  for (const { key } of TOTAL_FIGURES) {
    const values = rows.map((r) => r.metrics?.[key]).filter((v): v is number => typeof v === "number");
    if (values.length) out[key] = values.reduce((a, b) => a + b, 0);
  }
  if (out.engagement != null && out.reach) out.engagement_rate = Math.round((out.engagement / out.reach) * 10_000) / 100;
  return out;
}

/** The last day (YYYY-MM-DD) a month's figures reach: the day before they were pulled (Dubai time), or the month's last day once it has ended. */
export function throughDay(fetchedAt: string, month: string) {
  const pulled = new Date(new Date(fetchedAt).getTime() + 4 * 3_600_000 - 86_400_000).toISOString().slice(0, 10);
  const [y, m] = month.split("-").map(Number);
  const last = `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
  return pulled < `${month}-01` ? `${month}-01` : pulled > last ? last : pulled;
}
