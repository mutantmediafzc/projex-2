"use client";

import { useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { KindIcon, platformLogo, type Kind, type Line } from "@/app/social-media/[id]/SocialAnalytics";
import LineChart, { CHART_GREEN, ChartStats } from "../LineChart";
import { PLATFORM_NAMES } from "@/lib/socialStrategy";
import { Card, Empty, PERIODS, PeriodPills, Placeholder, dayLabel, lastDaysDubai, type PeriodId } from "../ui";

type Metrics = Partial<Record<string, number | null>>;
type Post = { id: string; url: string | null; caption: string; image: string | null; date: string; views: number | null; engagement: number | null; kind?: Kind };
type Row = { platform: string; metrics: Metrics; top_posts: Post[]; error: string | null };
type Breakdown = { kind: "ads" | "followers"; a: number; b: number; series: { a: number[]; b: number[] } };
type TypeTotals = Partial<Record<"post" | "carousel" | "reel" | "story", { views?: number; interactions?: number; reach?: number }>>;
type Extra = Partial<Record<"reach" | "engagement" | "watch_minutes", number[]>>;
type Live = {
  platforms: string[];
  from: string;
  to: string;
  current: Row[];
  previous: Row[];
  series?: { buckets: { from: string; to: string }[]; series: Partial<Record<string, number[]>> };
  detail?: Partial<Record<string, { breakdowns: Breakdown[]; types?: TypeTotals }>>;
};

const n = (v: number | null | undefined) => (v == null ? "–" : Math.round(v).toLocaleString("en-GB"));
const compact = (v: number | null | undefined) => {
  if (v == null) return "–";
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (Math.abs(v) >= 10_000) return `${(v / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return Math.round(v).toLocaleString("en-GB");
};
const minutes = (v: number | null | undefined) => {
  if (v == null) return "–";
  const total = Math.round(v * 60);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m ${String(total % 60).padStart(2, "0")}s`;
};
const TYPE_TABS: { key: "all" | "posts" | "stories" | "reels"; label: string; kinds: Kind[] }[] = [
  { key: "all", label: "All", kinds: [] },
  { key: "posts", label: "Posts", kinds: ["post", "carousel", "video"] },
  { key: "stories", label: "Stories", kinds: ["story"] },
  { key: "reels", label: "Reels", kinds: ["reel"] },
];
const BREAKDOWN_LABEL = { ads: { menu: "Organic and ads", a: "From organic", b: "From ads" }, followers: { menu: "Followers", a: "From non-followers", b: "From followers" } };
const COLORS = { total: CHART_GREEN, a: "#1F1F1C", b: "#B8B5AD" };
/** Ticked tiles take these, in order, and the same colour draws their line. */
const TONES = [
  { bg: "#141413", light: true, line: "#141413" },
  { bg: "var(--g-d4f26a)", light: false, line: "var(--g-8db33a)" },
  { bg: "#6B6A65", light: true, line: "#8F8D87" },
  { bg: "#D9D7D0", light: false, line: "#B8B5AD" },
  { bg: "#E3F1F1", light: false, line: "#1F6B6B" },
];
const ORDER = ["facebook", "instagram", "tiktok", "youtube", "linkedin"];

function Change({ now, was }: { now?: number | null; was?: number | null }) {
  if (now == null || was == null || was === 0) return null;
  const pct = ((now - was) / Math.abs(was)) * 100;
  if (Math.abs(pct) < 0.05) return <span className="text-[12px] text-[#8F8D87]">0%</span>;
  return <span className={`text-[12px] font-semibold ${pct > 0 ? "text-[color:var(--g-8db33a)]" : "text-[#B3261E]"}`}>{`${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`}</span>;
}

/**
 * Social Media Analytics, live from the connected accounts for the chosen period: what the team sees.
 * The portal passes its share link and picks a period with pills; Cream's own Analytics tab passes the
 * project and its date range (from its own picker), and reads the team's endpoint, which keeps the
 * platforms' full error messages.
 */
export default function LiveAnalytics({ shareToken, projectId, range }: { shareToken?: string; projectId?: string; range?: { from: string; to: string } }) {
  const [period, setPeriod] = useState<PeriodId>("30");
  const days = range ? Math.round((Date.parse(`${range.to}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)) / 86_400_000) + 1 : PERIODS.find((p) => p.id === period)!.days;
  const span = range ?? lastDaysDubai(days);
  const key = `${shareToken ?? projectId}:${span.from}:${span.to}`;
  const [cache, setCache] = useState<Record<string, { data: Live | null; error: string | null }>>({});
  const [extras, setExtras] = useState<Record<string, Partial<Record<string, Extra>>>>({});
  useEffect(() => {
    if (cache[key]) return;
    let alive = true;
    const { from, to } = span;
    const load = async (part = "") => {
      if (projectId) {
        const { data: session } = await supabaseClient.auth.getSession();
        return fetch(`/api/social-media/${projectId}/analytics?from=${from}&to=${to}${part}`, { headers: { Authorization: `Bearer ${session.session?.access_token ?? ""}` } });
      }
      return fetch(`/api/share/calendar/${encodeURIComponent(shareToken ?? "")}/social-analytics?from=${from}&to=${to}${part}`, { cache: "no-store" });
    };
    // The extra chart lines (viewers, interactions, watch time) come on their own request so the figures show first.
    load("&part=extra")
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { extra?: Partial<Record<string, Extra>> } | null) => alive && setExtras((e) => ({ ...e, [key]: body?.extra ?? {} })))
      .catch(() => alive && setExtras((e) => ({ ...e, [key]: {} })));
    load()
      .then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .then(({ ok, body }) => alive && setCache((c) => ({ ...c, [key]: { data: ok ? (body as Live) : null, error: ok ? null : ((body as { error?: string }).error ?? "Couldn't load the figures.") } })))
      .catch(() => alive && setCache((c) => ({ ...c, [key]: { data: null, error: "Couldn't load the figures." } })));
    return () => {
      alive = false;
    };
    // The cache is read, not watched: a new period is what triggers a load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const state = cache[key];
  const data = state?.data;
  const rangeLabel = data ? (data.from === data.to ? dayLabel(data.from) : `${dayLabel(data.from)} to ${dayLabel(data.to)}`) : "";
  const prev = days === 1 ? "the day before" : range ? `the previous ${days} days` : `the previous ${PERIODS.find((p) => p.id === period)!.label}`;
  const rows = [...(data?.current ?? [])].sort((a, b) => ORDER.indexOf(a.platform) - ORDER.indexOf(b.platform));

  return (
    <div className="space-y-4 md:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {range ? <span /> : <PeriodPills value={period} onChange={setPeriod} />}
        {data && <p className="text-[13px] text-[#8F8D87]">{rangeLabel}, compared with {prev}</p>}
      </div>
      {!state ? (
        <Placeholder cards={4} />
      ) : state.error || !data ? (
        <Empty text={state.error ?? "Couldn't load the figures."} />
      ) : !data.platforms.length ? (
        <Empty text="Your figures will appear here once your accounts are connected." />
      ) : (
        <>
          {rows.map((row, i) => (
            <div key={row.platform} className="portal-rise space-y-4 md:space-y-5" style={{ "--rise-delay": `${i * 90}ms` } as React.CSSProperties}>
              <Platform row={row} before={data.previous.find((r) => r.platform === row.platform)} buckets={data.series?.buckets ?? []} views={data.series?.series[row.platform]} extra={extras[key]?.[row.platform]} detail={data.detail?.[row.platform]} rangeLabel={rangeLabel} prev={prev} />
            </div>
          ))}
          <p className="text-[12px] text-[#8F8D87]">
            Viewers are unique accounts, so they can&apos;t be added up across days: Facebook shows its own daily, weekly or 28-day figure, whichever fits the period best. Today&apos;s figures fill in through the day.
          </p>
        </>
      )}
    </div>
  );
}

/** One platform's content overview: figures, views over the period with a breakdown, and the top content. */
function Platform({ row, before, buckets, views, extra, detail, rangeLabel, prev }: { row: Row; before?: Row; buckets: { from: string; to: string }[]; views?: number[]; extra?: Extra; detail?: { breakdowns: Breakdown[]; types?: TypeTotals }; rangeLabel: string; prev: string }) {
  const [type, setType] = useState<(typeof TYPE_TABS)[number]["key"]>("all");
  const [pick, setSplit] = useState<"none" | "ads" | "followers">("none");
  const [picked, setActive] = useState<string[] | null>(null);
  const m = row.metrics ?? {};
  const p = before?.metrics ?? {};
  const types = detail?.types;
  const tab = TYPE_TABS.find((t) => t.key === type)!;
  const typed = (k: "views" | "interactions" | "reach") =>
    type === "all" || !types
      ? undefined
      : tab.kinds.reduce<number | undefined>((sum, kind) => {
          const v = types[kind as keyof TypeTotals]?.[k];
          return v == null ? sum : (sum ?? 0) + v;
        }, undefined);
  const available = detail?.breakdowns ?? [];
  // The ticked tiles already chart total views, so the views card below shows a breakdown only.
  const split = pick === "none" ? (available[0]?.kind ?? "none") : pick;
  const breakdown = available.find((b) => b.kind === split);
  const name = PLATFORM_NAMES[row.platform] ?? row.platform;

  const all = type === "all";
  const tiles: { label: string; now?: number | null; was?: number | null; show: (v?: number | null) => string; hint: string; values?: number[] }[] = [
    { label: "Views", now: all ? m.views : typed("views"), was: all ? p.views : undefined, show: compact, hint: "How many times your content was played or displayed", values: views },
    // YouTube gives no unique-viewer figure, so the box is left out rather than shown empty.
    ...(row.platform === "youtube" && m.reach == null ? [] : [{ label: "Viewers", now: all ? m.reach : typed("reach"), was: all ? p.reach : undefined, show: compact, hint: "Unique accounts that saw your content", values: extra?.reach }]),
    { label: "Content interactions", now: all ? m.engagement : typed("interactions"), was: all ? p.engagement : undefined, show: compact, hint: "Reactions, comments, shares and saves", values: extra?.engagement },
    ...(m.watch_minutes != null ? [{ label: "Watch time", now: m.watch_minutes, was: p.watch_minutes, show: minutes, hint: "Total time people watched your videos", values: extra?.watch_minutes }] : []),
    ...(all ? [{ label: "Net follows", now: m.net_followers, was: p.net_followers, show: (v?: number | null) => (v == null ? "–" : `${v > 0 ? "+" : ""}${compact(v)}`), hint: "Follows minus unfollows" }] : []),
  ];
  // Only the "All" view has a line per day for each figure; the content-type tabs show totals only.
  // Net follows is a plain white box: it is not charted.
  const chartable = all ? tiles.slice(0, -1).filter((t) => t.values?.length) : []; // the last box is always plain white
  // The first two charted figures start ticked (black and lime), whichever platform it is.
  const active = picked ?? chartable.slice(0, 2).map((t) => t.label);
  const tone = (label: string) => TONES[Math.max(0, chartable.findIndex((t) => t.label === label))];
  const ticked = chartable.filter((t) => active.includes(t.label));
  const toggle = (label: string) => setActive(active.includes(label) ? (active.length > 1 ? active.filter((x) => x !== label) : active) : [...active, label]);
  const lines: Line[] = views
    ? [
        { key: "total", label: "Views", color: COLORS.total, values: views, bold: true },
        ...(breakdown
          ? [
              { key: "a", label: BREAKDOWN_LABEL[breakdown.kind].a, color: COLORS.a, values: breakdown.series.a },
              { key: "b", label: BREAKDOWN_LABEL[breakdown.kind].b, color: COLORS.b, values: breakdown.series.b },
            ]
          : []),
      ]
    : [];
  const posts = row.top_posts.filter((post) => type === "all" || tab.kinds.includes(post.kind ?? "post"));
  const side = breakdown ?? available[0];

  return (
    <>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2.5 text-lg font-semibold tracking-[-0.02em] md:text-xl">
            <span className="flex h-7 w-7 items-center justify-center">{platformLogo(row.platform)}</span>
            {name} · Content overview
          </h2>
          {types && (
            <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
              {TYPE_TABS.map((t) => (
                <button key={t.key} type="button" onClick={() => setType(t.key)} className={`h-9 shrink-0 rounded-full px-4 text-[13px] font-medium ${type === t.key ? "bg-[color:var(--g-d4f26a)]" : "bg-[#F4F3EF] text-[#3A3A36] hover:bg-[#ECEAE4]"}`}>
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {row.error ? (
          <p className="mt-5 rounded-2xl bg-[#F7F6F3] px-4 py-6 text-center text-[13px] text-[#8F8D87]">{row.error}</p>
        ) : (
          <>
            <div className={`mt-5 grid grid-cols-2 gap-2 ${tiles.length > 4 ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
              {tiles.map((t) => {
                const canChart = chartable.includes(t);
                const on = canChart && active.includes(t.label);
                const c = tone(t.label);
                const light = on && c.light;
                const diff = t.now != null && t.was != null ? t.now - t.was : null;
                const change =
                  diff === null ? " " : Math.abs(diff) < 0.5 ? `Same as ${prev}` : `${diff > 0 ? "▲" : "▼"} ${t.show(Math.abs(diff)).replace(/^\+/, "")} vs ${prev}`;
                const body = (
                  <>
                    <span className="flex items-center gap-2 text-[13px] font-medium">
                      {canChart && (
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border-2 text-[10px] leading-none ${on ? (light ? "border-white bg-white" : "border-[#111111] bg-[#111111]") : "border-[#B8B5AD]"}`}
                          style={on ? { color: light ? c.bg : "#FFFFFF" } : undefined}
                        >
                          {on ? "✓" : ""}
                        </span>
                      )}
                      {t.label}
                    </span>
                    <span className="mt-2 block text-[28px] font-semibold leading-none tracking-[-0.035em]">{t.show(t.now)}</span>
                    <span className={`mt-2 block text-[12px] ${light ? "text-white/75" : on ? "text-[#3A3A36]" : "text-[#8F8D87]"}`}>{change}</span>
                  </>
                );
                return canChart ? (
                  <button
                    key={t.label}
                    type="button"
                    title={t.hint}
                    onClick={() => toggle(t.label)}
                    aria-pressed={on}
                    className={`rounded-[18px] px-4 py-3.5 text-left transition-colors ${light ? "text-white" : "text-[#111111]"} ${on ? "" : "bg-[#F7F6F3] hover:bg-[#F1F0EC]"}`}
                    style={on ? { background: c.bg } : undefined}
                  >
                    {body}
                  </button>
                ) : (
                  <div key={t.label} title={t.hint} className="rounded-[18px] border border-[#ECEAE4] px-4 py-3.5 text-[#111111]">
                    {body}
                  </div>
                );
              })}
            </div>

            {ticked.length > 0 && (
              <div className="mt-4 px-1">
                <LineChart
                  labels={buckets.map((b) => short(b.from))}
                  tips={buckets.map((b) => (b.from === b.to ? short(b.from) : `${short(b.from)} to ${short(b.to)}`))}
                  ownScale
                  series={ticked.map((t) => ({ key: t.label, label: t.label, color: tone(t.label).line, values: t.values!, format: (v: number) => t.show(v) }))}
                />
              </div>
            )}

            {type === "all" && breakdown && lines.length > 1 && <ViewsCard lines={lines} buckets={buckets} total={m.views} before={p.views} viewers={m.reach} viewersBefore={p.reach} available={available} split={split} onSplit={setSplit} side={side} rangeLabel={rangeLabel} />}
          </>
        )}
      </Card>

      {posts.length > 0 && (
        <Card>
          <h2 className="mb-4 flex items-center gap-2.5 text-lg font-semibold tracking-[-0.02em] md:text-xl">
            <span className="flex h-7 w-7 items-center justify-center">{platformLogo(row.platform)}</span>
            Top content by views
          </h2>
          <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:px-0">
            {posts.map((post) => (
              <a key={post.id} href={post.url ?? undefined} target="_blank" rel="noreferrer" className="group w-44 shrink-0" title={post.caption}>
                <span className="relative block aspect-[4/5] overflow-hidden rounded-[16px] bg-[#F4F3EF]">
                  {post.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={post.image} alt="" draggable={false} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
                  ) : (
                    <span className="flex h-full items-center justify-center">{platformLogo(row.platform)}</span>
                  )}
                  <KindIcon kind={post.kind} />
                </span>
                <span className="mt-2 block text-[14px] font-semibold tabular-nums">{post.views != null ? `${n(post.views)} views` : "–"}</span>
                <span className="block text-[12px] text-[#8F8D87]">
                  {post.date ? dayLabel(post.date.slice(0, 10)) : ""}
                  {post.engagement != null ? ` · ${n(post.engagement)} interactions` : ""}
                </span>
              </a>
            ))}
          </div>
        </Card>
      )}
    </>
  );
}

const short = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Views over the period: the total and its change on top, the curve, then the best day, the daily average and viewers. */
function ViewsCard({
  lines,
  buckets,
  total,
  before,
  viewers,
  viewersBefore,
  available,
  split,
  onSplit,
  side,
  rangeLabel,
}: {
  lines: Line[];
  buckets: { from: string; to: string }[];
  total?: number | null;
  before?: number | null;
  viewers?: number | null;
  viewersBefore?: number | null;
  available: Breakdown[];
  split: "none" | "ads" | "followers";
  onSplit: (k: "none" | "ads" | "followers") => void;
  side?: Breakdown;
  rangeLabel: string;
}) {
  const views = lines[0].values;
  const daily = buckets.every((b) => b.from === b.to);
  const best = views.reduce((bi, v, i) => (v > (views[bi] ?? -1) ? i : bi), 0);
  const avg = views.length ? views.reduce((a, v) => a + v, 0) / views.length : 0;
  const label = (b: { from: string; to: string }) => (b.from === b.to ? short(b.from) : `${short(b.from)} to ${short(b.to)}`);
  return (
    <div className="mt-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[17px] font-semibold tracking-[-0.02em]">Where views came from</p>
          <p className="text-[13px] text-[#8F8D87]">{daily ? "Per day" : "Per week"} · {rangeLabel}</p>
        </div>
        <div className="text-right">
          <p className="text-[28px] font-semibold leading-none tracking-[-0.035em]">{n(total)}</p>
          <div className="mt-1">
            <Change now={total} was={before} />
          </div>
        </div>
      </div>
      {available.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {available.map((b) => b.kind).map((k) => (
            <button key={k} type="button" onClick={() => onSplit(k)} className={`h-8 rounded-full px-3.5 text-[12px] font-medium ${split === k ? "bg-[#111111] text-white" : "border border-[#ECEAE4] bg-white hover:bg-[#F7F6F3]"}`}>
              {BREAKDOWN_LABEL[k].menu}
            </button>
          ))}
        </div>
      )}
      <div className="mt-4">
        <LineChart labels={buckets.map((b) => short(b.from))} tips={buckets.map(label)} series={lines.slice(1).map((l) => ({ key: l.key, label: l.label, color: l.color, values: l.values }))} legend />
      </div>
      <ChartStats
        items={[
          { label: daily ? "Best day" : "Best week", value: n(views[best]), note: buckets[best] ? label(buckets[best]) : undefined },
          { label: daily ? "Daily average" : "Weekly average", value: n(avg), note: "Views" },
          side
            ? { label: BREAKDOWN_LABEL[side.kind].b, value: n(side.b), note: `${n(side.a)} ${BREAKDOWN_LABEL[side.kind].a.toLowerCase()}` }
            : { label: "Viewers", value: n(viewers), note: viewersBefore != null && viewers != null ? `${n(viewersBefore)} before` : "Unique accounts" },
        ]}
      />
    </div>
  );
}
