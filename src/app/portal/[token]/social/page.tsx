"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SharedCalendarView } from "@/app/social-media/view/[token]/SharedCalendarView";
import type { SocialAnalytics, SocialPoint, SocialReportItem, SocialStrategyItem, SocialTotals } from "@/app/api/portal/[token]/social/route";
import { SOCIAL_DELIVERABLES } from "@/lib/socialStrategy";
import { usePortal } from "../portalData";
import Odometer from "../Odometer";

type Tab = "content" | "analytics" | "strategy" | "reports";
const TABS: { key: Tab; label: string }[] = [
  { key: "content", label: "Content" },
  { key: "analytics", label: "Analytics" },
  { key: "strategy", label: "Strategy" },
  { key: "reports", label: "Reports" },
];
const PLATFORM: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", youtube: "YouTube", linkedin: "LinkedIn" };
// Platform inks, in a fixed order so a platform keeps its colour wherever it appears.
const PLATFORM_INK: Record<string, string> = { instagram: "#1F1F1C", facebook: "#C7EE4F", tiktok: "#9BBF5A", youtube: "#D9D7D0", linkedin: "#6B6A65" };

const monthName = (m: string, year = true) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-GB", year ? { month: "long", year: "numeric" } : { month: "short" });
const compact = (v: number | null | undefined) =>
  v == null ? "–" : Math.abs(v) >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : Math.abs(v) >= 10_000 ? `${Math.round(v / 1000)}K` : Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}K` : Math.round(v).toLocaleString("en-GB");
const pct = (now?: number | null, before?: number | null) => (now == null || !before ? null : Math.round(((now - before) / Math.abs(before)) * 100));
const currentMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const shift = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

function useSocial<T>(token: string, calendar: string, query: string) {
  const key = `${calendar}:${query}`;
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null }>({ key: "", data: null, error: null });
  useEffect(() => {
    let alive = true;
    fetch(`/api/portal/${encodeURIComponent(token)}/social?calendar=${calendar}&${query}`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .then(({ ok, body }) => alive && setState({ key, data: ok ? (body as T) : null, error: ok ? null : ((body as { error?: string }).error ?? "Couldn't load this.") }))
      .catch(() => alive && setState({ key, data: null, error: "Couldn't load this." }));
    return () => {
      alive = false;
    };
  }, [token, calendar, query, key]);
  const current = state.key === key;
  return { data: current ? state.data : null, error: current ? state.error : null, loading: !current };
}

export default function PortalSocialPage() {
  return (
    <Suspense>
      <SocialSection />
    </Suspense>
  );
}

/** Social Media: Content (the posts, to review and approve), Analytics, Strategy and Reports. */
function SocialSection() {
  const { token, data } = usePortal();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const calendars = (data?.calendars ?? []).filter((c) => c.service === "social");
  const picked = calendars.find((c) => c.id === params.get("calendar")) ?? calendars[0];
  const asked = params.get("tab");
  const tab: Tab = params.get("open") ? "content" : asked === "analytics" || asked === "strategy" || asked === "reports" ? asked : "content";

  const go = (next: { tab?: Tab; calendar?: string }) => {
    const q = new URLSearchParams();
    q.set("calendar", next.calendar ?? picked?.id ?? "");
    const t = next.tab ?? tab;
    if (t !== "content") q.set("tab", t);
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };

  if (!picked) return <p className="m-4 rounded-[24px] border border-[#ECEAE4] bg-white p-8 text-center text-sm text-[#6B6A65] md:mx-6 lg:mx-8">No social media calendar yet.</p>;

  return (
    <div className="w-full px-4 pb-4 md:px-6 md:pt-6 lg:px-8">
      {/* Title on the left, the tabs on the right */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="hidden min-w-0 md:block">
          <h1 className="text-[40px] font-semibold leading-[1.05] tracking-[-0.04em]">Social Media</h1>
          <p className="mt-2 text-[15px] text-[#6B6A65]">
            {picked.waiting > 0 ? (
              <>
                <b className="font-semibold text-[#111111]">{picked.waiting} {picked.waiting === 1 ? "post is" : "posts are"}</b> waiting for your approval.
              </>
            ) : (
              "Your posts, how they're performing, the plan and your monthly reports."
            )}
          </p>
        </div>
        <nav className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0" aria-label="Social Media">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => go({ tab: t.key })}
              aria-current={tab === t.key ? "page" : undefined}
              className={`flex h-11 shrink-0 items-center gap-2 rounded-full px-5 text-sm font-medium transition-colors ${tab === t.key ? "bg-[#D4F26A] text-[#111111]" : "border border-[#ECEAE4] bg-white text-[#111111] hover:bg-[#F7F6F3]"}`}
            >
              {t.label}
              {t.key === "content" && picked.waiting > 0 && <span className={`rounded-full px-1.5 text-[11px] font-semibold ${tab === t.key ? "bg-[#111111] text-white" : "bg-[#D4F26A]"}`}>{picked.waiting}</span>}
            </button>
          ))}
        </nav>
      </div>

      {calendars.length > 1 && (
        <div className="mt-4 flex gap-2 overflow-x-auto [scrollbar-width:none]">
          {calendars.map((c) => (
            <button key={c.id} type="button" onClick={() => go({ calendar: c.id })} className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium ${c.id === picked.id ? "bg-[#111111] text-white" : "bg-[#F4F3EF] text-[#3A3A36]"}`}>
              {c.name}
            </button>
          ))}
        </div>
      )}

      <div key={`${picked.id}:${tab}`} className="portal-rise mt-5" style={{ "--rise-delay": "60ms" } as React.CSSProperties}>
        {tab === "content" && (
          <div className="-mx-4 md:-mx-6 lg:-mx-8 [&_main]:pt-4">
            <SharedCalendarView key={`${picked.token}:${params.get("open") ?? ""}`} token={picked.token} embedded gridOnly link={`?${params.toString()}`} />
          </div>
        )}
        {tab === "analytics" && <Analytics token={token} calendar={picked.id} />}
        {tab === "strategy" && <Strategy token={token} calendar={picked.id} />}
        {tab === "reports" && <Reports token={token} calendar={picked.id} />}
      </div>
    </div>
  );
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <article className={`min-w-0 rounded-[24px] border border-[#ECEAE4] bg-white p-4 md:p-6 ${className}`}>{children}</article>;
}

function Empty({ text }: { text: string }) {
  return <Card className="py-12 text-center text-[14px] text-[#6B6A65]">{text}</Card>;
}

function MonthPicker({ month, onChange, max }: { month: string; onChange: (m: string) => void; max?: string }) {
  return (
    <div className="flex h-11 w-fit items-center gap-1 rounded-full border border-[#ECEAE4] bg-white p-1">
      <button type="button" onClick={() => onChange(shift(month, -1))} aria-label="Previous month" className="flex h-9 w-9 items-center justify-center rounded-full text-[#55544F] hover:bg-[#F4F3EF]">
        ‹
      </button>
      <span className="min-w-[130px] text-center text-sm font-semibold">{monthName(month)}</span>
      <button type="button" onClick={() => onChange(shift(month, 1))} disabled={!!max && month >= max} aria-label="Next month" className="flex h-9 w-9 items-center justify-center rounded-full text-[#55544F] hover:bg-[#F4F3EF] disabled:opacity-30">
        ›
      </button>
    </div>
  );
}

const KPIS: { key: "views" | "reach" | "engagement" | "net_followers"; label: string; tone: string; ink: string; explain: string }[] = [
  { key: "views", label: "Views", tone: "text-[#2F4AA8]", ink: "#2F4AA8", explain: "Times your content was seen" },
  { key: "reach", label: "Reach", tone: "text-[#2F4AA8]", ink: "#2F4AA8", explain: "People who saw it" },
  { key: "engagement", label: "Engagement", tone: "text-[#6B3FB8]", ink: "#6B3FB8", explain: "Likes, comments, shares, saves" },
  { key: "net_followers", label: "New followers", tone: "text-[#1F6B6B]", ink: "#1F6B6B", explain: "Gained, minus anyone who left" },
];

/** A small trend line with a soft wash under it, drawn in from the left. */
function Spark({ values, ink }: { values: (number | null)[]; ink: string }) {
  const pts = values.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] != null);
  if (pts.length < 2) return null;
  const w = 104;
  const h = 40;
  const lo = Math.min(...pts.map((p) => p[1]));
  const hi = Math.max(...pts.map((p) => p[1]));
  const span = hi - lo || 1;
  const xy = pts.map(([i, v]) => [(i / (values.length - 1)) * w, h - 3 - ((v - lo) / span) * (h - 8)] as const);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"} ${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const id = `spark-${ink.slice(1)}`;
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

/** A headline figure: label, value with its change beside it, a note and a sparkline underneath. */
function KpiCard({ k, now, before, series, note, compare, small = false }: { k: (typeof KPIS)[number]; now: SocialTotals; before: SocialTotals; series: SocialPoint[]; note: string; compare: string; small?: boolean }) {
  const v = now[k.key];
  const followers = k.key === "net_followers";
  const d = followers ? null : pct(v, before[k.key]);
  return (
    <div className={`flex min-w-0 flex-col rounded-[22px] border border-[#ECEAE4] bg-white ${small ? "p-4" : "p-5 md:p-6"}`}>
      <p className={`truncate text-[11px] font-semibold uppercase tracking-[0.14em] ${k.tone}`}>{k.label}</p>
      <div className="mt-2.5 flex flex-wrap items-baseline gap-x-2">
        <span className={`font-semibold leading-none tracking-[-0.035em] ${small ? "text-[26px]" : "text-[32px] md:text-[38px]"}`}>
          <Odometer value={followers && (v ?? 0) > 0 ? `+${compact(v)}` : compact(v)} />
        </span>
        {d != null && <span className={`text-[12px] font-semibold ${d >= 0 ? "text-[#2F7D32]" : "text-[#B3261E]"}`}>{`${d > 0 ? "+" : ""}${d}%`}</span>}
      </div>
      <div className="mt-auto flex items-end justify-between gap-3 pt-4">
        <p className="min-w-0 text-[12px] leading-snug text-[#8F8D87]">
          {followers ? (before.net_followers == null ? note : `${before.net_followers > 0 ? "+" : ""}${compact(before.net_followers)} ${compare}`) : d == null ? note : `vs ${compare.replace(/^in /, "")}`}
        </p>
        <Spark values={series.map((p) => p[k.key])} ink={k.ink} />
      </div>
    </div>
  );
}

/** Analytics: the month's headline figures, six months of reach, where views came from, each platform and the top posts. */
function Analytics({ token, calendar }: { token: string; calendar: string }) {
  const today = currentMonth();
  const [month, setMonth] = useState(today);
  const { data, error, loading } = useSocial<SocialAnalytics>(token, calendar, `view=analytics&month=${month}`);
  const partial = month === today;

  return (
    <div className="space-y-4 md:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthPicker month={month} onChange={setMonth} max={today} />
        {partial && <p className="text-[13px] text-[#8F8D87]">{monthName(month, false)} so far, compared with all of last month</p>}
      </div>
      {error && <Empty text={error} />}
      {loading && !error && (
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[150px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />
          ))}
        </div>
      )}
      {data && !data.platforms.length && <Empty text={`No figures for ${monthName(month)} yet. They appear once your accounts are connected and the month has data.`} />}
      {data && data.platforms.length > 0 && (
        <>
          <section className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
            {KPIS.map((k) => (
              <KpiCard key={k.key} k={k} now={data.now} before={data.before} series={data.series} note={k.explain} compare="last month" />
            ))}
          </section>

          <section className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-5">
            <ReachChart series={data.series} selected={month} />
            <PlatformMix platforms={data.platforms} />
          </section>

          <PlatformTable platforms={data.platforms} />
          {data.topPosts.length > 0 && <TopPosts posts={data.topPosts} month={month} />}
        </>
      )}
    </div>
  );
}

/** Six months of reach as columns, the chosen month in lime. */
const CHART_TEXT = {
  reach: { title: "Reach", sub: "People who saw your content" },
  views: { title: "Views", sub: "Times your content was seen" },
  engagement: { title: "Engagement", sub: "Likes, comments, shares and saves" },
} as const;

function ReachChart({ series, selected, metric: asked }: { series: SocialPoint[]; selected: string; metric?: "reach" | "views" | "engagement" }) {
  const [hover, setHover] = useState<number | null>(null);
  const metric = asked ?? (series.some((s) => s.reach) ? "reach" : "views");
  const values = series.map((s) => s[metric] ?? 0);
  const max = Math.max(...values, 1);
  const total = values.reduce((a, b) => a + b, 0);
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-[-0.02em]">{CHART_TEXT[metric].title} by month</h2>
          <p className="text-[13px] text-[#6B6A65]">{CHART_TEXT[metric].sub}, last 6 months</p>
        </div>
        <span className="shrink-0 rounded-full bg-[#EEF7D8] px-3 py-1 text-[12px] font-medium text-[#3B6212]">6 months {compact(total)}</span>
      </div>
      <div className="mt-6 flex h-[230px] items-end gap-2 md:gap-4" onMouseLeave={() => setHover(null)}>
        {series.map((s, i) => {
          const v = s[metric] ?? 0;
          // A month with no figure gets no column rather than a stub that reads as "almost nothing".
          const h = s[metric] == null ? 0 : Math.max(3, (v / max) * 100);
          const on = s.month === selected;
          return (
            <div key={s.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" onMouseEnter={() => setHover(i)}>
              <span className={`mb-1.5 text-[11px] ${hover === i || on ? "font-semibold text-[#111111]" : "text-[#8F8D87]"}`}>{s[metric] == null ? "–" : compact(v)}</span>
              <div
                className={`portal-bar w-full max-w-[72px] rounded-t-[14px] rounded-b-md ${on ? "bg-gradient-to-b from-[#D4F26A] to-[#B5D86A]" : hover === i ? "bg-[#2A2A27]" : "bg-gradient-to-b from-[#DCDAD3] to-[#CFCCC5]"}`}
                style={{ height: `${h}%`, animationDelay: `${i * 60}ms` }}
                title={`${monthName(s.month)}: ${s[metric] == null ? "no figure" : v.toLocaleString("en-GB")}`}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-2 md:gap-4">
        {series.map((s) => (
          <span key={s.month} className={`flex-1 text-center text-[12px] ${s.month === selected ? "font-semibold text-[#111111]" : "text-[#8F8D87]"}`}>
            {monthName(s.month, false)}
          </span>
        ))}
      </div>
    </Card>
  );
}

/** Where the month's views came from, as a doughnut with the platforms beside it. */
function PlatformMix({ platforms }: { platforms: SocialAnalytics["platforms"] }) {
  const rows = platforms.map((p) => ({ platform: p.platform, v: p.now.views ?? 0 })).filter((r) => r.v > 0);
  const total = rows.reduce((a, r) => a + r.v, 0);
  const R = 70;
  // Where each arc starts: the running total of the arcs before it, in percent of the ring.
  const starts = rows.map((_, i) => rows.slice(0, i).reduce((a, r) => a + (r.v / total) * 100, 0));
  return (
    <Card className="flex flex-col">
      <h2 className="text-lg font-semibold tracking-[-0.02em]">Views by platform</h2>
      <p className="text-[13px] text-[#6B6A65]">Where people saw your content this month</p>
      {total === 0 ? (
        <p className="mt-6 text-[14px] text-[#6B6A65]">No views recorded yet.</p>
      ) : (
        <div className="mt-5 flex flex-1 flex-col items-center gap-6 sm:flex-row">
          <div className="relative h-[180px] w-[180px] shrink-0">
            <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90" role="img" aria-label={rows.map((r) => `${PLATFORM[r.platform] ?? r.platform} ${Math.round((r.v / total) * 100)}%`).join(", ")}>
              <circle cx="90" cy="90" r={R} fill="none" stroke="#F1F0EC" strokeWidth="26" />
              {rows.map((r, i) => {
                // Lengths in percent of the ring (pathLength 100), so each arc can draw in from zero.
                const len = (r.v / total) * 100;
                const seg = (
                  <circle
                    key={r.platform}
                    cx="90"
                    cy="90"
                    r={R}
                    pathLength={100}
                    fill="none"
                    stroke={PLATFORM_INK[r.platform] ?? "#9A9893"}
                    strokeWidth="26"
                    strokeDashoffset={-starts[i]}
                    className="portal-arc"
                    style={{ strokeDasharray: `${Math.max(0, len - 1.2)} 100` }}
                  />
                );
                return seg;
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[26px] font-semibold tracking-[-0.03em]">
                <Odometer value={compact(total)} />
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9A9893]">Views</span>
            </div>
          </div>
          <ul className="w-full space-y-3">
            {[...rows]
              .sort((a, b) => b.v - a.v)
              .map((r) => (
                <li key={r.platform} className="flex items-center gap-3 text-[14px]">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: PLATFORM_INK[r.platform] ?? "#9A9893" }} />
                  <span className="flex-1">{PLATFORM[r.platform] ?? r.platform}</span>
                  <span className="font-semibold">{Math.round((r.v / total) * 100)}%</span>
                </li>
              ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

/** Each platform's figures for the month, with the change on last month. */
function PlatformTable({ platforms }: { platforms: SocialAnalytics["platforms"] }) {
  const cols: { key: "views" | "reach" | "engagement" | "net_followers" | "followers_total"; label: string }[] = [
    { key: "views", label: "Views" },
    { key: "reach", label: "Reach" },
    { key: "engagement", label: "Engagement" },
    { key: "net_followers", label: "New followers" },
    { key: "followers_total", label: "Followers" },
  ];
  return (
    <Card>
      <h2 className="text-lg font-semibold tracking-[-0.02em]">By platform</h2>
      <div className="-mx-4 mt-3 overflow-x-auto px-4 md:mx-0 md:px-0">
        <table className="w-full min-w-[560px] text-left text-[14px]">
          <thead>
            <tr className="text-[11px] uppercase tracking-[0.12em] text-[#8F8D87]">
              <th className="py-2 font-semibold">Platform</th>
              {cols.map((c) => (
                <th key={c.key} className="py-2 text-right font-semibold">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F0EC]">
            {platforms.map((p) => (
              <tr key={p.platform}>
                <td className="py-3.5">
                  <span className="flex items-center gap-2.5 font-medium">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: PLATFORM_INK[p.platform] ?? "#9A9893" }} />
                    {PLATFORM[p.platform] ?? p.platform}
                  </span>
                </td>
                {cols.map((c) => {
                  const d = c.key === "followers_total" || c.key === "net_followers" ? null : pct(p.now[c.key], p.before[c.key]);
                  return (
                    <td key={c.key} className="py-3.5 text-right">
                      <span className="font-semibold">{p.now[c.key] == null ? "–" : c.key === "net_followers" && (p.now[c.key] ?? 0) > 0 ? `+${compact(p.now[c.key])}` : compact(p.now[c.key])}</span>
                      {d != null && <span className={`ml-1.5 text-[11px] ${d >= 0 ? "text-[#2F7D32]" : "text-[#B3261E]"}`}>{d > 0 ? `+${d}` : d}%</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function TopPosts({ posts, month }: { posts: SocialAnalytics["topPosts"]; month: string }) {
  return (
    <Card>
      <h2 className="text-lg font-semibold tracking-[-0.02em]">Top posts</h2>
      <p className="text-[13px] text-[#6B6A65]">Your best performers in {monthName(month)}</p>
      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 xl:grid-cols-6">
        {posts.map((p, i) => {
          const inner = (
            <>
              <div className="relative aspect-[4/5] overflow-hidden rounded-[18px] border border-[#ECEAE4] bg-white">
                {p.image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.image} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.display = "none")} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
                )}
                <span className="absolute left-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-white text-[12px] font-semibold shadow-[0_1px_4px_rgba(17,17,17,0.08)]">{i + 1}</span>
              </div>
              <p className="mt-2 line-clamp-2 text-[13px] font-medium leading-snug">{p.caption || "Post"}</p>
              <p className="mt-1 text-[12px] text-[#8F8D87]">
                {p.views != null ? `${compact(p.views)} views` : ""}
                {p.views != null && p.engagement != null ? " · " : ""}
                {p.engagement != null ? `${compact(p.engagement)} engagements` : ""}
              </p>
            </>
          );
          return p.url ? (
            <a key={`${p.platform}:${p.id}`} href={p.url} target="_blank" rel="noopener noreferrer" className="group min-w-0">
              {inner}
            </a>
          ) : (
            <div key={`${p.platform}:${p.id}`} className="group min-w-0">
              {inner}
            </div>
          );
        })}
      </div>
    </Card>
  );
}


function BackPill({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} className="flex h-10 w-fit items-center gap-2 rounded-full border border-[#ECEAE4] bg-white pl-3 pr-4 text-sm font-medium hover:bg-[#F7F6F3]">
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="m15 5-7 7 7 7" />
      </svg>
      {label}
    </button>
  );
}

function Chevron() {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#ECEAE4] text-[#6B6A65] transition-colors group-hover:bg-[#111111] group-hover:text-white" aria-hidden>
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m9 6 6 6-6 6" />
      </svg>
    </span>
  );
}

/** Strategy: every published plan, newest first; open one to read it in full. */
function Strategy({ token, calendar }: { token: string; calendar: string }) {
  const { data, error, loading } = useSocial<{ items: SocialStrategyItem[] }>(token, calendar, "view=strategy");
  const [open, setOpen] = useState<string | null>(null);
  const items = data?.items ?? [];
  if (error) return <Empty text={error} />;
  if (loading) return <div className="h-[200px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />;
  if (!items.length) return <Empty text="Your social media strategy will appear here once it's ready." />;
  const s = items.find((i) => i.month === open);
  if (s) return <StrategyDetail s={s} onBack={() => setOpen(null)} />;
  return (
    <div className="space-y-3">
      {items.map((it, i) => {
        const made = SOCIAL_DELIVERABLES.filter((x) => (it.data.deliverables?.[x.key] ?? 0) > 0);
        return (
          <button
            key={it.month}
            type="button"
            onClick={() => setOpen(it.month)}
            className="portal-rise group flex w-full items-center gap-4 rounded-[24px] border border-[#ECEAE4] bg-white p-4 text-left transition-shadow hover:shadow-[0_8px_28px_rgba(17,17,17,0.06)] md:gap-6 md:p-6"
            style={{ "--rise-delay": `${i * 60}ms` } as React.CSSProperties}
          >
            <span className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-[#F4F3EF] leading-none">
              <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#8F8D87]">{monthName(it.month, false)}</span>
              <span className="mt-1 text-[15px] font-semibold">{it.month.slice(0, 4)}</span>
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">
                {monthName(it.month)} strategy {i === 0 && <span className="rounded-md bg-[#D4F26A] px-1.5 py-0.5 text-[10px] tracking-normal text-[#111111]">Latest</span>}
              </p>
              <p className="mt-1 line-clamp-1 text-[17px] font-semibold tracking-[-0.01em]">{it.title || it.data.focus || "Monthly plan"}</p>
              {it.data.focus && it.title && <p className="mt-0.5 line-clamp-2 text-[14px] text-[#6B6A65]">{it.data.focus}</p>}
              {made.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {made.map((x) => (
                    <span key={x.key} className="rounded-md bg-[#F4F3EF] px-2 py-0.5 text-[12px] text-[#3A3A36]">
                      {it.data.deliverables[x.key]} {x.label.toLowerCase()}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <Chevron />
          </button>
        );
      })}
    </div>
  );
}

function StrategyDetail({ s, onBack }: { s: SocialStrategyItem; onBack: () => void }) {
  const d = s.data;
  const deliverables = SOCIAL_DELIVERABLES.filter((x) => (d.deliverables?.[x.key] ?? 0) > 0);
  return (
    <div className="space-y-4 md:space-y-5">
      <BackPill onClick={onBack} label="All strategies" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-5">
        <Card className="bg-[#141413] text-white">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#D4F26A]">{monthName(s.month)} · Focus</p>
          <h2 className="mt-3 text-[24px] font-semibold leading-tight tracking-[-0.02em] md:text-[28px]">{s.title || "This month's plan"}</h2>
          {d.focus && <p className="mt-3 text-[15px] leading-relaxed text-white/75">{d.focus}</p>}
          {(d.pillars?.length ?? 0) > 0 && (
            <div className="mt-5 flex flex-wrap gap-2">
              {d.pillars.map((p) => (
                <span key={p} className="rounded-full bg-white/10 px-3 py-1.5 text-[13px]">
                  {p}
                </span>
              ))}
            </div>
          )}
        </Card>
        <Card>
          <h3 className="text-lg font-semibold tracking-[-0.02em]">What we&apos;ll make</h3>
          <p className="text-[13px] text-[#6B6A65]">Content planned for {monthName(s.month)}</p>
          {deliverables.length ? (
            <div className="mt-4 grid grid-cols-2 gap-3">
              {deliverables.map((x) => (
                <div key={x.key} className="rounded-2xl bg-[#F7F6F3] px-4 py-3">
                  <p className="text-[26px] font-semibold leading-none tracking-[-0.03em]">
                    <Odometer value={String(d.deliverables[x.key])} />
                  </p>
                  <p className="mt-1 text-[13px] text-[#6B6A65]">{x.label}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-[14px] text-[#6B6A65]">To be confirmed.</p>
          )}
        </Card>
      </div>

      {(d.priorities?.length ?? 0) > 0 && (
        <section>
          <h3 className="mb-3 px-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8F8D87]">Priorities</h3>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {d.priorities.map((p, i) => (
              <Card key={p.title}>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#D4F26A] text-sm font-semibold">{i + 1}</span>
                <p className="mt-3 text-[16px] font-semibold leading-snug">{p.title}</p>
                <p className="mt-1.5 text-[14px] leading-relaxed text-[#55544F]">{p.detail}</p>
              </Card>
            ))}
          </div>
        </section>
      )}

      {(d.targets?.length ?? 0) > 0 && (
        <Card>
          <h3 className="text-lg font-semibold tracking-[-0.02em]">Targets</h3>
          <p className="text-[13px] text-[#6B6A65]">Where we&apos;re aiming by the end of {monthName(s.month)}</p>
          <div className="mt-4 space-y-4">
            {d.targets.map((t) => {
              const progress = t.baseline != null && t.target ? Math.min(100, Math.round((t.baseline / t.target) * 100)) : 0;
              return (
                <div key={`${t.platform}:${t.key}`}>
                  <div className="flex items-baseline justify-between gap-3 text-[14px]">
                    <span>
                      <span className="font-medium">{PLATFORM[t.platform] ?? t.platform}</span> <span className="text-[#6B6A65]">· {t.label}</span>
                    </span>
                    <span className="shrink-0 text-[13px] text-[#6B6A65]">
                      {compact(t.baseline)} → <b className="font-semibold text-[#111111]">{compact(t.target)}</b>
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#EFEDE8]">
                    <div className="portal-grow h-full rounded-full bg-[#111111]" style={{ width: `${progress}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-[12px] text-[#9A9893]">The bar shows where we started against the target.</p>
        </Card>
      )}
    </div>
  );
}

const DIRECTION: Record<string, { label: string; cls: string }> = {
  UP: { label: "Up", cls: "bg-[#E6F4DF] text-[#2F7D32]" },
  DOWN: { label: "Down", cls: "bg-[#FDE8E4] text-[#B3261E]" },
  NEW: { label: "New", cls: "bg-[#E8EDFD] text-[#2F5BD3]" },
  LEVEL: { label: "Steady", cls: "bg-[#F1F0EC] text-[#55544F]" },
  CHECK: { label: "Watch", cls: "bg-[#FDF0E3] text-[#B4600F]" },
};

/** Reports: every published monthly report as a list, newest first, each with its figures; open one for the full report. */
function Reports({ token, calendar }: { token: string; calendar: string }) {
  const { data, error, loading } = useSocial<{ items: SocialReportItem[] }>(token, calendar, "view=reports");
  const [open, setOpen] = useState<string | null>(null);
  const items = useMemo(() => data?.items ?? [], [data]);
  if (error) return <Empty text={error} />;
  if (loading) return <div className="h-[260px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />;
  if (!items.length) return <Empty text="Your monthly social media reports will appear here once the first one is ready." />;
  const r = items.find((i) => i.month === open);
  if (r) return <ReportDetail r={r} onBack={() => setOpen(null)} />;
  return (
    <div className="space-y-4">
      {items.map((it, i) => (
        <button
          key={it.month}
          type="button"
          onClick={() => setOpen(it.month)}
          className="portal-rise group block w-full rounded-[26px] border border-[#ECEAE4] bg-white p-4 text-left transition-shadow hover:shadow-[0_10px_32px_rgba(17,17,17,0.07)] md:p-6"
          style={{ "--rise-delay": `${i * 70}ms` } as React.CSSProperties}
        >
          <div className="flex items-start gap-4">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">
                {monthName(it.month)} report {i === 0 && <span className="rounded-md bg-[#D4F26A] px-1.5 py-0.5 text-[10px] tracking-normal text-[#111111]">Latest</span>}
              </p>
              <p className="mt-1.5 line-clamp-2 text-[17px] font-semibold leading-snug tracking-[-0.01em] md:text-[19px]">{it.narrative?.bottomLine || it.title || "Monthly report"}</p>
            </div>
            <Chevron />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
            {KPIS.map((k) => (
              <KpiCard key={k.key} k={k} now={it.now} before={it.before} series={it.series} note={k.explain} compare={`in ${monthName(shift(it.month, -1), false)}`} small />
            ))}
          </div>
        </button>
      ))}
    </div>
  );
}

function ReportDetail({ r, onBack }: { r: SocialReportItem; onBack: () => void }) {
  const n = r.narrative;
  return (
    <div className="space-y-4 md:space-y-5">
      <BackPill onClick={onBack} label="All reports" />
      <Card className="bg-[#F2F9DC] [border-color:#E3F0B8]">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#3B6212]">{monthName(r.month)} report</p>
        <h2 className="mt-2 text-[22px] font-semibold leading-snug tracking-[-0.02em] md:text-[26px]">{n?.bottomLine || r.title || "Your monthly report"}</h2>
        {n?.summary && <p className="mt-3 max-w-3xl text-[15px] leading-relaxed text-[#3A3A36]">{n.summary}</p>}
      </Card>

      <section className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        {KPIS.map((k) => (
          <KpiCard key={k.key} k={k} now={r.now} before={r.before} series={r.series} note={k.explain} compare={`in ${monthName(shift(r.month, -1), false)}`} />
        ))}
      </section>

      <section className="grid gap-4 lg:grid-cols-2 lg:gap-5">
        <ReachChart series={r.series} selected={r.month} metric={r.series.some((p) => p.reach) ? "reach" : "views"} />
        <ReachChart series={r.series} selected={r.month} metric="engagement" />
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-5">
        {(n?.findings?.length ?? 0) > 0 && (
          <Card>
            <h3 className="text-lg font-semibold tracking-[-0.02em]">What happened</h3>
            <div className="mt-2 divide-y divide-[#F1F0EC]">
              {n!.findings.map((f, i) => (
                <div key={i} className="flex gap-4 py-4">
                  <span className={`h-fit shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${(DIRECTION[f.direction] ?? DIRECTION.LEVEL).cls}`}>{(DIRECTION[f.direction] ?? DIRECTION.LEVEL).label}</span>
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold leading-snug">{f.movement}</p>
                    <p className="mt-1 text-[14px] leading-relaxed text-[#55544F]">{f.found}</p>
                    {f.impact && <p className="mt-1 text-[13px] leading-relaxed text-[#8F8D87]">{f.impact}</p>}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}
        {(n?.priorities?.length ?? 0) > 0 && (
          <Card>
            <h3 className="text-lg font-semibold tracking-[-0.02em]">Next month</h3>
            {n?.focus && <p className="mt-1 text-[14px] leading-relaxed text-[#55544F]">{n.focus}</p>}
            <ol className="mt-4 space-y-4">
              {n!.priorities.map((p, i) => (
                <li key={p.title} className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#D4F26A] text-[12px] font-semibold">{i + 1}</span>
                  <div>
                    <p className="text-[14px] font-semibold leading-snug">{p.title}</p>
                    <p className="mt-0.5 text-[13px] leading-relaxed text-[#6B6A65]">{p.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        )}
      </div>
    </div>
  );
}
