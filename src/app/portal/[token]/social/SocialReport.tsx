"use client";

import { shareFetch } from "@/lib/shareFetch";

import { useEffect, useState } from "react";
import { CompetitorTable, CompetitorTopPosts, type CompetitorAccount } from "@/app/social-media/[id]/SocialCompetitors";
import { liveTitle, periodLabel } from "@/lib/seoReportTitle";
import { assetPreviewSrc, fallBackToFullImage } from "@/lib/dropbox";
import { formatTime12 } from "@/lib/social/time";
import { PLATFORM_NAMES, SOCIAL_DELIVERABLES, countDeliverables, monthLabel, shiftMonth, socialReportTitle, throughDay, totalFigures, type SocialDeliverables, type SocialNarrative, type SocialTarget } from "@/lib/socialStrategy";
import type { SocialPoint } from "@/app/api/portal/[token]/social/route";
import Odometer from "../Odometer";

type Metrics = Partial<Record<"views" | "reach" | "engagement" | "engagement_rate" | "net_followers" | "followers_total" | "profile_taps" | "watch_minutes" | "posts", number>>;
type TopPost = { id: string; url: string | null; caption: string; image: string | null; date: string; views: number | null; engagement: number | null };
type Row = { platform: string; metrics: Metrics; top_posts: TopPost[]; error: string | null; fetched_at: string };
type Loaded = {
  clientName: string;
  /** The six months up to the report's, for the charts (the portal passes its own; Cream's PDF uses this). */
  series?: SocialPoint[];
  platforms: string[];
  current: Row[];
  previous: Row[];
  targets: SocialTarget[];
  deliverables: { planned: SocialDeliverables; done: SocialDeliverables };
  stories: Record<string, { count: number; views: number; reach: number }>;
  competitors: CompetitorAccount[];
  posts: {
    id: string;
    subject: string | null;
    caption: string | null;
    content_type: string | null;
    workflow_status: string | null;
    platforms: string[];
    scheduled_date: string | null;
    scheduled_time: string | null;
    image: string | null;
    links: { platform: string; url: string }[];
  }[];
  report: { title: string | null; status: string; narrative: SocialNarrative | null } | null;
};

// The same figures as the team's report, in the same order.
const OVERVIEW: { key: keyof Metrics; label: string; tone: string; ink: string; percent?: boolean; signed?: boolean; series?: keyof SocialPoint }[] = [
  { key: "views", label: "Views", tone: "text-[#2F4AA8]", ink: "#2F4AA8", series: "views" },
  { key: "reach", label: "Accounts reached", tone: "text-[#2F4AA8]", ink: "#2F4AA8", series: "reach" },
  { key: "engagement", label: "Engagements", tone: "text-[#6B3FB8]", ink: "#6B3FB8", series: "engagement" },
  { key: "engagement_rate", label: "Engagement rate", tone: "text-[#6B3FB8]", ink: "#6B3FB8", percent: true },
  { key: "net_followers", label: "Net new followers", tone: "text-[#1F6B6B]", ink: "#1F6B6B", signed: true, series: "net_followers" },
  { key: "followers_total", label: "Followers", tone: "text-[#1F6B6B]", ink: "#1F6B6B" },
  { key: "posts", label: "Posts published", tone: "text-[#8A5A00]", ink: "#8A5A00" },
  { key: "profile_taps", label: "Profile button taps", tone: "text-[#8A5A00]", ink: "#8A5A00" },
];
const TABLE: { key: keyof Metrics; label: string; percent?: boolean; signed?: boolean }[] = [
  { key: "views", label: "Views" },
  { key: "reach", label: "Reach" },
  { key: "engagement", label: "Engagement" },
  { key: "engagement_rate", label: "Engagement rate", percent: true },
  { key: "net_followers", label: "Net new followers", signed: true },
  { key: "followers_total", label: "Followers" },
  { key: "profile_taps", label: "Profile button taps" },
  { key: "watch_minutes", label: "Watch time (minutes)" },
  { key: "posts", label: "Posts published" },
];
const DIRECTION: Record<string, { label: string; cls: string }> = {
  UP: { label: "Up", cls: "bg-[color:var(--g-e6f4df)] text-[#2F7D32]" },
  DOWN: { label: "Down", cls: "bg-[#FDE8E4] text-[#B3261E]" },
  NEW: { label: "New", cls: "bg-[#E8EDFD] text-[#2F5BD3]" },
  BASELINE: { label: "Baseline", cls: "bg-[#E8EDFD] text-[#2F5BD3]" },
  LEVEL: { label: "Steady", cls: "bg-[#F1F0EC] text-[#55544F]" },
  CHECK: { label: "Watch", cls: "bg-[#FDF0E3] text-[#B4600F]" },
};

const exact = (v: number, percent?: boolean, signed?: boolean) => (percent ? `${v.toFixed(2)}%` : `${signed && v > 0 ? "+" : ""}${Math.round(v).toLocaleString("en-GB")}`);
const sumOf = (rows: { metrics: Metrics }[], key: keyof Metrics) => {
  const values = rows.map((r) => r.metrics?.[key]).filter((v): v is number => typeof v === "number");
  return values.length ? values.reduce((a, b) => a + b, 0) : undefined;
};
const short = (m: string) => monthLabel(m).split(" ")[0];

function Card({ id, children, className = "" }: { id?: string; children: React.ReactNode; className?: string }) {
  return (
    // A card that sets its own background doesn't also get white, so the two never compete.
    <section id={id} className={`min-w-0 scroll-mt-28 rounded-[24px] border border-[#ECEAE4] p-4 break-inside-avoid md:p-6 ${/\bbg-/.test(className) ? "" : "bg-white"} ${className}`}>
      {children}
    </section>
  );
}

function Head({ kicker, title, sub }: { kicker?: string; title: string; sub?: string }) {
  return (
    <div className="mb-4">
      {kicker && <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8F8D87]">{kicker}</p>}
      <h2 className="mt-1 text-lg font-semibold tracking-[-0.02em] md:text-xl">{title}</h2>
      {sub && <p className="text-[13px] text-[#6B6A65]">{sub}</p>}
    </div>
  );
}

function Spark({ values, ink }: { values: (number | null)[]; ink: string }) {
  const pts = values.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] != null);
  if (pts.length < 2) return null;
  const w = 112;
  const h = 30;
  const lo = Math.min(...pts.map((p) => p[1]));
  const span = Math.max(...pts.map((p) => p[1])) - lo || 1;
  const xy = pts.map(([i, v]) => [(i / (values.length - 1)) * w, h - 3 - ((v - lo) / span) * (h - 8)] as const);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"} ${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const id = `rs-${ink.slice(1)}`;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0 overflow-visible" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={ink} stopOpacity="0.18" />
          <stop offset="1" stopColor={ink} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L ${xy[xy.length - 1][0].toFixed(1)} ${h} L ${xy[0][0].toFixed(1)} ${h} Z`} fill={`url(#${id})`} className="portal-fade" />
      <path d={line} fill="none" stroke={ink} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" pathLength={100} className="portal-draw" />
      <circle cx={xy[xy.length - 1][0]} cy={xy[xy.length - 1][1]} r="2.6" fill={ink} className="portal-fade" />
    </svg>
  );
}

/** Six months of one figure as columns, the report's month in lime. */
function Columns({ series, month, metric, title, sub }: { series: SocialPoint[]; month: string; metric: "reach" | "views" | "engagement"; title: string; sub: string }) {
  const values = series.map((s) => s[metric]);
  const max = Math.max(...values.map((v) => v ?? 0), 1);
  return (
    <Card>
      <Head title={title} sub={sub} />
      <div className="flex h-[200px] items-end gap-2 md:gap-4">
        {series.map((s, i) => {
          const v = s[metric];
          const on = s.month === month;
          return (
            <div key={s.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
              <span className={`mb-1.5 text-[11px] ${on ? "font-semibold text-[#111111]" : "text-[#8F8D87]"}`}>{v == null ? "–" : Math.round(v).toLocaleString("en-GB")}</span>
              <div
                className={`portal-bar w-full max-w-[64px] rounded-t-[12px] rounded-b-md ${on ? "bg-gradient-to-b from-[color:var(--g-d4f26a)] to-[color:var(--g-b5d86a)]" : "bg-gradient-to-b from-[#DCDAD3] to-[#CFCCC5]"}`}
                style={{ height: v == null ? 0 : `${Math.max(3, (v / max) * 100)}%`, animationDelay: `${i * 60}ms` }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-2 md:gap-4">
        {series.map((s) => (
          <span key={s.month} className={`flex-1 text-center text-[12px] ${s.month === month ? "font-semibold" : "text-[#8F8D87]"}`}>
            {new Date(`${s.month}-01T00:00:00`).toLocaleDateString("en-GB", { month: "short" })}
          </span>
        ))}
      </div>
    </Card>
  );
}

/**
 * The monthly social media report the team generates in Cream, with every section and exact figure it holds,
 * laid out in the portal's design. Read-only, with Download PDF.
 */
export default function SocialReport({ shareToken, month, series: given, onBack }: { shareToken: string; month: string; series?: SocialPoint[]; onBack: () => void }) {
  const [state, setState] = useState<{ data: Loaded | null; error: string | null }>({ data: null, error: null });
  useEffect(() => {
    let alive = true;
    shareFetch(`/api/share/calendar/${encodeURIComponent(shareToken)}/social-report?month=${month}`)
      .then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .then(({ ok, body }) => alive && setState(ok ? { data: body as Loaded, error: null } : { data: null, error: (body as { error?: string }).error ?? "This report isn't available." }))
      .catch(() => alive && setState({ data: null, error: "This report isn't available." }));
    return () => {
      alive = false;
    };
  }, [shareToken, month]);

  const toolbar = (
    <div className="flex flex-wrap items-center gap-3 print:hidden">
      <button type="button" onClick={onBack} className="flex h-10 items-center gap-2 rounded-full border border-[#ECEAE4] bg-white pl-3 pr-4 text-sm font-medium hover:bg-[#F7F6F3]">
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m15 5-7 7 7 7" />
        </svg>
        All reports
      </button>
      <div className="flex-1" />
      {state.data && (
        <button type="button" onClick={() => window.print()} className="flex h-10 items-center gap-2 rounded-full bg-[#111111] px-5 text-sm font-medium text-white hover:opacity-90">
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" />
          </svg>
          Download PDF
        </button>
      )}
    </div>
  );

  if (state.error)
    return (
      <div className="space-y-4">
        {toolbar}
        <Card className="py-12 text-center text-[14px] text-[#6B6A65]">{state.error}</Card>
      </div>
    );
  const data = state.data;
  if (!data)
    return (
      <div className="space-y-4">
        {toolbar}
        <div className="h-[220px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[140px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />
          ))}
        </div>
      </div>
    );
  const series = given?.length ? given : (data.series ?? []);

  const n = data.report?.narrative ?? null;
  const prev = shiftMonth(month, -1);
  const lastPulled = data.current.map((r) => r.fetched_at).sort().pop();
  const through = lastPulled ? throughDay(lastPulled, month) : null;
  const title = liveTitle(data.report?.title, socialReportTitle(data.clientName, month), month, through);
  const now = totalFigures(data.current);
  const before = totalFigures(data.previous);
  const valueOf = (rows: Row[], totals: typeof now, key: keyof Metrics) => (key === "profile_taps" ? sumOf(rows, key) : key === "watch_minutes" ? sumOf(rows, key) : totals[key as keyof typeof now]);
  const shownRows = TABLE.filter((t) => data.current.some((r) => r.metrics?.[t.key] != null));
  const topPosts = data.current
    .flatMap((r) => r.top_posts.map((p) => ({ ...p, platform: r.platform })))
    .filter((p) => !p.date || p.date.slice(0, 7) === month)
    .sort((a, b) => (b.views ?? -1) - (a.views ?? -1) || (b.engagement ?? 0) - (a.engagement ?? 0))
    .slice(0, 6);
  const cols = [...new Set([...data.platforms, ...data.posts.flatMap((p) => p.platforms.map((x) => x.toLowerCase()))])].filter((p) => PLATFORM_NAMES[p]);
  const livePosts = data.posts.filter((p) => p.workflow_status === "published");
  const perPlatform = Object.fromEntries(
    cols.map((c) => {
      const counts = countDeliverables(livePosts.filter((p) => p.platforms.some((x) => x.toLowerCase() === c)));
      return [c, { ...counts, stories: Math.max(counts.stories ?? 0, data.stories?.[c]?.count ?? 0) }];
    }),
  );
  const loggedStories = Math.max(0, ...Object.values(data.stories ?? {}).map((x) => x.count));
  const published = { ...data.deliverables.done, stories: Math.max(data.deliverables.done.stories ?? 0, loggedStories) };
  const hasCompetitors = data.competitors?.some((c) => !c.is_self);
  const sections = [
    ["overview", "Overview"],
    ["platforms", "By platform"],
    ["top", "Top posts"],
    ["delivered", "Delivered"],
    ["posts", "Posts"],
    ...(hasCompetitors ? [["competitors", "Competitors"]] : []),
    ...(n ? [["next", "Findings and priorities"]] : []),
  ];

  return (
    <div className="space-y-4 md:space-y-5">
      {toolbar}

      {/* Title, bottom line and the written summary */}
      <Card className="bg-[color:var(--g-f2f9dc)] [border-color:var(--g-e3f0b8)]">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--g-3b6212)]">
          {periodLabel(month, through)} · compared with {monthLabel(prev)}
        </p>
        <h1 className="mt-2 text-[24px] font-semibold leading-tight tracking-[-0.03em] md:text-[32px]">{title}</h1>
        {n && (
          <div className="mt-5 grid gap-5 lg:grid-cols-[3fr_2fr]">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#55544F]">Where things stand</p>
              <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-[#3A3A36]">{n.summary}</p>
            </div>
            <div className="rounded-[20px] bg-white p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--g-3b6212)]">The bottom line</p>
              <p className="mt-2 whitespace-pre-wrap text-[16px] font-medium leading-relaxed">{n.bottomLine}</p>
            </div>
          </div>
        )}
      </Card>

      <nav className="sticky top-0 z-10 -mx-1 hidden gap-2 overflow-x-auto bg-[#F4F3EF]/90 px-1 py-2 backdrop-blur print:hidden md:flex">
        {sections.map(([anchor, label]) => (
          <a
            key={anchor}
            href={`#${anchor}`}
            onClick={(e) => {
              e.preventDefault();
              document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            className="whitespace-nowrap rounded-full border border-[#ECEAE4] bg-white px-4 py-2 text-[13px] font-medium hover:bg-[#F7F6F3]"
          >
            {label}
          </a>
        ))}
      </nav>

      {/* Overview: the figures, exactly as reported */}
      <div id="overview" className="scroll-mt-28 space-y-4 md:space-y-5">
        <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
          {OVERVIEW.map((k) => {
            const v = valueOf(data.current, now, k.key);
            const b = k.key === "followers_total" ? undefined : valueOf(data.previous, before, k.key);
            const diff = v != null && b != null ? v - b : null;
            const rel = diff != null && b && !k.percent && !k.signed ? Math.round((diff / Math.abs(b)) * 100) : null;
            return (
              <div key={k.key} className="flex min-w-0 flex-col rounded-[22px] border border-[#ECEAE4] bg-white p-5 break-inside-avoid">
                <p className={`truncate text-[11px] font-semibold uppercase tracking-[0.14em] ${k.tone}`}>{k.label}</p>
                <div className="mt-2 flex flex-wrap items-baseline gap-x-2">
                  <span className="text-[28px] font-semibold leading-none tracking-[-0.035em] md:text-[32px]">{v == null ? "–" : <Odometer value={exact(v, k.percent, k.signed)} />}</span>
                  {rel != null && <span className={`text-[12px] font-semibold ${rel >= 0 ? "text-[color:var(--g-8db33a)]" : "text-[#B3261E]"}`}>{`${rel > 0 ? "+" : ""}${rel}%`}</span>}
                </div>
                <div className="mt-1.5 flex items-end justify-between gap-3">
                  <p className="min-w-0 text-[12px] leading-snug text-[#8F8D87]">
                    {k.key === "followers_total"
                      ? "Across the connected accounts today"
                      : diff == null
                        ? ""
                        : diff === 0 || (k.percent && Math.abs(diff) < 0.005)
                          ? `Same as ${short(prev)}`
                          : `${diff > 0 ? "▲" : "▼"} ${k.percent ? `${Math.abs(diff).toFixed(2)} pt` : Math.abs(Math.round(diff)).toLocaleString("en-GB")} vs ${short(prev)}`}
                  </p>
                  {k.series && <Spark values={series.map((p) => p[k.series as "views"])} ink={k.ink} />}
                </div>
              </div>
            );
          })}
        </div>
        {series.length > 1 && (
          <div className="grid gap-4 lg:grid-cols-2 lg:gap-5">
            <Columns series={series} month={month} metric={series.some((p) => p.reach) ? "reach" : "views"} title="Accounts reached by month" sub="People who saw your content, last 6 months" />
            <Columns series={series} month={month} metric="engagement" title="Engagements by month" sub="Likes, comments, shares and saves, last 6 months" />
          </div>
        )}
      </div>

      {shownRows.length > 0 && (
        <Card id="platforms">
          <Head kicker="By platform" title="The month by platform" />
          <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
            <table className="w-full min-w-[520px] text-[14px]">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-[0.12em] text-[#8F8D87]">
                  <th className="py-2 font-semibold">Figure</th>
                  {data.platforms.map((p) => (
                    <th key={p} className="py-2 text-right font-semibold">
                      {PLATFORM_NAMES[p] ?? p}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F0EC]">
                {shownRows.map((t) => (
                  <tr key={t.key}>
                    <td className="py-3 text-[#3A3A36]">{t.label}</td>
                    {data.platforms.map((p) => {
                      const value = data.current.find((r) => r.platform === p)?.metrics?.[t.key];
                      const before = data.previous.find((r) => r.platform === p)?.metrics?.[t.key];
                      const target = data.targets.find((x) => x.platform === p && x.key === t.key)?.target;
                      const change = value != null && before != null && before !== 0 && !t.signed && t.key !== "followers_total" ? ((value - before) / Math.abs(before)) * 100 : null;
                      return (
                        <td key={p} className="py-3 text-right align-top">
                          <span className="font-semibold">{value == null ? "–" : exact(value, t.percent, t.signed)}</span>
                          {change != null && Math.round(change) !== 0 && (
                            <span className={`ml-1.5 text-[11px] font-semibold ${change > 0 ? "text-[color:var(--g-8db33a)]" : "text-[#B3261E]"}`}>
                              {change > 0 ? "+" : "−"}
                              {Math.abs(change).toFixed(0)}%
                            </span>
                          )}
                          {before != null && t.key !== "followers_total" && (
                            <span className="block text-[12px] text-[#8F8D87]">
                              {short(prev)}: {exact(before, t.percent, t.signed)}
                            </span>
                          )}
                          {target != null && value != null && (
                            <span className={`mt-1 inline-block rounded-md px-1.5 py-0.5 text-[11px] font-medium ${value >= target ? "bg-[color:var(--g-e6f4df)] text-[#2F7D32]" : "bg-[#FDF0E3] text-[#B4600F]"}`}>
                              Target {exact(target, t.percent, t.signed)}
                              {value >= target ? " · hit" : ""}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {topPosts.length > 0 && (
        <Card id="top">
          <Head kicker="Best content" title="Top posts" />
          <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 xl:grid-cols-6">
            {topPosts.map((p, i) => (
              <a key={`${p.platform}-${p.id}`} href={p.url ?? undefined} target="_blank" rel="noopener noreferrer" className="group min-w-0 break-inside-avoid">
                <div className="relative aspect-[4/5] overflow-hidden rounded-[18px] border border-[#ECEAE4] bg-white">
                  {p.image && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.image} alt="" loading="lazy" draggable={false} onError={(e) => (e.currentTarget.style.display = "none")} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
                  )}
                  <span className="absolute left-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-white text-[12px] font-semibold shadow-[0_1px_4px_rgba(17,17,17,0.08)]">{i + 1}</span>
                </div>
                <p className="mt-2 line-clamp-2 text-[13px] font-medium leading-snug">{p.caption || "Untitled post"}</p>
                <p className="mt-1 text-[12px] text-[#8F8D87]">
                  {PLATFORM_NAMES[p.platform] ?? p.platform}
                  {p.date ? ` · ${new Date(p.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}
                </p>
                <p className="mt-0.5 text-[12px] font-medium">
                  {p.views != null && `${p.views.toLocaleString("en-GB")} views`}
                  {p.views != null && p.engagement != null && " · "}
                  {p.engagement != null && `${p.engagement.toLocaleString("en-GB")} engagements`}
                </p>
              </a>
            ))}
          </div>
        </Card>
      )}

      <Card id="delivered">
        <Head kicker="Deliverables" title={`What we delivered in ${short(month)}`} />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {SOCIAL_DELIVERABLES.map((d) => {
            const planned = data.deliverables.planned[d.key];
            const done = published[d.key] ?? 0;
            const share = planned ? Math.min(100, Math.round((done / planned) * 100)) : done ? 100 : 0;
            return (
              <div key={d.key} className="rounded-[18px] bg-[#F7F6F3] p-4 break-inside-avoid">
                <p className="text-[13px] text-[#55544F]">{d.label}</p>
                <p className="mt-1 text-[26px] font-semibold leading-none tracking-[-0.03em]">
                  <Odometer value={String(done)} />
                  <span className="text-[14px] font-normal text-[#8F8D87]"> / {planned ?? "–"}</span>
                </p>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#EFEDE8]">
                  <div className={`portal-grow h-full rounded-full bg-gradient-to-r from-[color:var(--g-c9e66b)] to-[color:var(--g-8db33a)]`} style={{ width: `${share}%` }} />
                </div>
                <p className="mt-2 text-[11px] text-[#8F8D87]">{cols.map((c) => `${PLATFORM_NAMES[c]} ${perPlatform[c][d.key] ?? 0}`).join(" · ")}</p>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-[#8F8D87]">
          Published against planned. A post that went to several platforms counts once in the total and under each platform. Stories include the ones posted straight on Instagram and Facebook.
          {Object.entries(data.stories ?? {}).map(([p, v]) => (v.views ? ` ${PLATFORM_NAMES[p] ?? p} stories: ${v.views.toLocaleString("en-GB")} views.` : "")).join("")}
        </p>
      </Card>

      <Card id="posts">
        <Head kicker="Content" title={`Posts this month (${data.posts.length})`} />
        {data.posts.length === 0 ? (
          <p className="text-[14px] text-[#6B6A65]">No posts on the calendar for this month.</p>
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {data.posts.map((post) => {
              const live = post.workflow_status === "published";
              return (
                <div key={post.id} className="min-w-0 break-inside-avoid">
                  <div className="relative flex aspect-[4/5] items-center justify-center overflow-hidden rounded-[18px] border border-[#ECEAE4] bg-white">
                    {post.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={assetPreviewSrc(post.image, 640)} alt="" loading="lazy" draggable={false} onError={(e) => fallBackToFullImage(e.currentTarget, post.image ?? "")} className="h-full w-full object-cover" />
                    ) : (
                      <span className="text-[12px] text-[#9A9893]">No image</span>
                    )}
                    <span className={`absolute left-2.5 top-2.5 rounded-full border border-[#ECEAE4] bg-white px-2.5 py-1 text-[11px] font-semibold ${live ? "text-[color:var(--g-8db33a)]" : "text-[#B4600F]"}`}>{live ? "Live" : "Not published"}</span>
                  </div>
                  <p className="mt-3 line-clamp-2 text-[14px] font-semibold leading-snug">{post.subject || "No subject"}</p>
                  <p className="mt-1 text-[12px] text-[#8F8D87]">
                    {post.scheduled_date ? new Date(post.scheduled_date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "Not scheduled"}
                    {post.scheduled_time ? ` · ${formatTime12(post.scheduled_time)}` : ""}
                  </p>
                  {post.content_type && <p className="mt-1 text-[12px] text-[#55544F]">{post.content_type}</p>}
                  {post.links.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 print:hidden">
                      {post.links.map((l) => (
                        <a key={l.platform} href={l.url} target="_blank" rel="noopener noreferrer" className="text-[12px] font-medium text-[color:var(--g-3b6212)] hover:underline">
                          View on {PLATFORM_NAMES[l.platform] ?? l.platform} →
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {hasCompetitors && (
        <Card id="competitors">
          <Head kicker="Competitors" title="Against competitors" />
          <div className="space-y-6">
            {(["instagram", "youtube"] as const).map((p) => {
              const list = data.competitors.filter((c) => c.platform === p);
              if (!list.some((c) => !c.is_self)) return null;
              return (
                <div key={p}>
                  <p className="mb-2 text-[14px] font-semibold">{PLATFORM_NAMES[p]}</p>
                  <CompetitorTable platform={p} accounts={list} />
                  <CompetitorTopPosts accounts={list} />
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {n && (
        <div id="next" className="grid scroll-mt-28 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-5">
          {n.findings.length > 0 && (
            <Card>
              <Head kicker="Findings" title="What happened and what it means" />
              <div className="divide-y divide-[#F1F0EC]">
                {n.findings.map((f, i) => (
                  <div key={i} className="grid gap-2 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1.3fr)] md:gap-5">
                    <div>
                      <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${(DIRECTION[f.direction] ?? DIRECTION.LEVEL).cls}`}>{(DIRECTION[f.direction] ?? DIRECTION.LEVEL).label}</span>
                      <p className="mt-2 text-[15px] font-semibold leading-snug">{f.movement}</p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87] md:hidden">What we found</p>
                      <p className="text-[14px] leading-relaxed text-[#3A3A36]">{f.found}</p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87] md:hidden">Business impact</p>
                      <p className="text-[14px] leading-relaxed text-[#55544F]">{f.impact}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
          <Card className="bg-[#141413] text-white [border-color:#141413]">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--g-d4f26a)]">Next steps</p>
            <h2 className="mt-1 text-lg font-semibold tracking-[-0.02em] md:text-xl">Priorities for {short(shiftMonth(month, 1))}</h2>
            <ol className="mt-4 space-y-4">
              {n.priorities.map((p, i) => (
                <li key={i} className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[color:var(--g-d4f26a)] text-[12px] font-semibold text-[#111111]">{i + 1}</span>
                  <div>
                    <p className="text-[14px] font-semibold leading-snug">{p.title}</p>
                    <p className="mt-0.5 text-[13px] leading-relaxed text-white/70">{p.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
            {n.focus && (
              <p className="mt-5 rounded-2xl bg-white/10 px-4 py-3 text-[14px] leading-relaxed">
                <b className="font-semibold">Our focus: </b>
                {n.focus}
              </p>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
