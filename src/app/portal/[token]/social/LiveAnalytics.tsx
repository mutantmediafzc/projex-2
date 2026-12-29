"use client";

import { useEffect, useState } from "react";
import { KindIcon, ViewsChart, platformLogo, type Kind, type Line } from "@/app/social-media/[id]/SocialAnalytics";
import { PLATFORM_NAMES } from "@/lib/socialStrategy";
import { Card, Empty, PERIODS, PeriodPills, Placeholder, dayLabel, lastDaysDubai, type PeriodId } from "../ui";

type Metrics = Partial<Record<string, number | null>>;
type Post = { id: string; url: string | null; caption: string; image: string | null; date: string; views: number | null; engagement: number | null; kind?: Kind };
type Row = { platform: string; metrics: Metrics; top_posts: Post[]; error: string | null };
type Breakdown = { kind: "ads" | "followers"; a: number; b: number; series: { a: number[]; b: number[] } };
type TypeTotals = Partial<Record<"post" | "carousel" | "reel" | "story", { views?: number; interactions?: number; reach?: number }>>;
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
const COLORS = { total: "#0a7c86", a: "#3b9be6", b: "#9fd8f5" };
const ORDER = ["facebook", "instagram", "tiktok", "youtube", "linkedin"];

function Change({ now, was }: { now?: number | null; was?: number | null }) {
  if (now == null || was == null || was === 0) return null;
  const pct = ((now - was) / Math.abs(was)) * 100;
  if (Math.abs(pct) < 0.05) return <span className="text-[12px] text-[#8F8D87]">0%</span>;
  return <span className={`text-[12px] font-semibold ${pct > 0 ? "text-[#2F7D32]" : "text-[#B3261E]"}`}>{`${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`}</span>;
}

/** Social Media Analytics, live from the connected accounts for the chosen period: what the team sees. */
export default function LiveAnalytics({ shareToken }: { shareToken: string }) {
  const [period, setPeriod] = useState<PeriodId>("30");
  const days = PERIODS.find((p) => p.id === period)!.days;
  const key = `${shareToken}:${period}`;
  const [cache, setCache] = useState<Record<string, { data: Live | null; error: string | null }>>({});
  useEffect(() => {
    if (cache[key]) return;
    let alive = true;
    const { from, to } = lastDaysDubai(days);
    fetch(`/api/share/calendar/${encodeURIComponent(shareToken)}/social-analytics?from=${from}&to=${to}`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .then(({ ok, body }) => alive && setCache((c) => ({ ...c, [key]: { data: ok ? (body as Live) : null, error: ok ? null : ((body as { error?: string }).error ?? "Couldn't load the figures.") } })))
      .catch(() => alive && setCache((c) => ({ ...c, [key]: { data: null, error: "Couldn't load the figures." } })));
    return () => {
      alive = false;
    };
    // The cache is read, not watched: a new period is what triggers a load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, shareToken, days]);
  const state = cache[key];
  const data = state?.data;
  const rangeLabel = data ? (data.from === data.to ? dayLabel(data.from) : `${dayLabel(data.from)} to ${dayLabel(data.to)}`) : "";
  const prev = days === 1 ? "the day before" : `the previous ${PERIODS.find((p) => p.id === period)!.label}`;
  const rows = [...(data?.current ?? [])].sort((a, b) => ORDER.indexOf(a.platform) - ORDER.indexOf(b.platform));

  return (
    <div className="space-y-4 md:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PeriodPills value={period} onChange={setPeriod} />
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
              <Platform row={row} before={data.previous.find((r) => r.platform === row.platform)} buckets={data.series?.buckets ?? []} views={data.series?.series[row.platform]} detail={data.detail?.[row.platform]} rangeLabel={rangeLabel} />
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
function Platform({ row, before, buckets, views, detail, rangeLabel }: { row: Row; before?: Row; buckets: { from: string; to: string }[]; views?: number[]; detail?: { breakdowns: Breakdown[]; types?: TypeTotals }; rangeLabel: string }) {
  const [type, setType] = useState<(typeof TYPE_TABS)[number]["key"]>("all");
  const [split, setSplit] = useState<"none" | "ads" | "followers">("none");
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
  const breakdown = available.find((b) => b.kind === split);
  const name = PLATFORM_NAMES[row.platform] ?? row.platform;

  const tiles: { label: string; now?: number | null; was?: number | null; show: (v?: number | null) => string; hint: string }[] = [
    { label: "Views", now: type === "all" ? m.views : typed("views"), was: type === "all" ? p.views : undefined, show: compact, hint: "How many times your content was played or displayed" },
    { label: "Viewers", now: type === "all" ? m.reach : typed("reach"), was: type === "all" ? p.reach : undefined, show: compact, hint: "Unique accounts that saw your content" },
    { label: "Content interactions", now: type === "all" ? m.engagement : typed("interactions"), was: type === "all" ? p.engagement : undefined, show: compact, hint: "Reactions, comments, shares and saves" },
    ...(m.watch_minutes != null ? [{ label: "Watch time", now: m.watch_minutes, was: p.watch_minutes, show: minutes, hint: "Total time people watched your videos" }] : []),
    ...(type === "all" ? [{ label: "Net follows", now: m.net_followers, was: p.net_followers, show: (v?: number | null) => (v == null ? "–" : `${v > 0 ? "+" : ""}${compact(v)}`), hint: "Follows minus unfollows" }] : []),
  ];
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
                <button key={t.key} type="button" onClick={() => setType(t.key)} className={`h-9 shrink-0 rounded-full px-4 text-[13px] font-medium ${type === t.key ? "bg-[#D4F26A]" : "bg-[#F4F3EF] text-[#3A3A36] hover:bg-[#ECEAE4]"}`}>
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
            <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {tiles.map((t, i) => (
                <div key={t.label} title={t.hint} className={`rounded-[18px] px-4 py-3.5 ${i === 0 ? "bg-[#141413] text-white" : "bg-[#F7F6F3]"}`}>
                  <p className={`text-[13px] font-medium ${i === 0 ? "text-white/75" : "text-[#55544F]"}`}>{t.label}</p>
                  <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
                    <span className="text-[28px] font-semibold leading-none tracking-[-0.035em]">{t.show(t.now)}</span>
                    <Change now={t.now} was={t.was} />
                  </p>
                </div>
              ))}
            </div>

            {type === "all" && lines.length > 0 && (
              <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_15rem]">
                <div className="min-w-0">
                  {available.length > 0 && (
                    <div className="mb-3 flex flex-wrap gap-1.5">
                      {(["none", ...available.map((b) => b.kind)] as const).map((k) => (
                        <button key={k} type="button" onClick={() => setSplit(k)} className={`h-8 rounded-full px-3.5 text-[12px] font-medium ${split === k ? "bg-[#111111] text-white" : "border border-[#ECEAE4] bg-white hover:bg-[#F7F6F3]"}`}>
                          {k === "none" ? "No breakdown" : BREAKDOWN_LABEL[k].menu}
                        </button>
                      ))}
                    </div>
                  )}
                  <ViewsChart buckets={buckets} lines={lines} />
                </div>
                <div className="space-y-4 lg:border-l lg:border-[#F1F0EC] lg:pl-6">
                  <div>
                    <p className="text-[15px] font-semibold">Views breakdown</p>
                    <p className="text-[12px] text-[#8F8D87]">{rangeLabel}</p>
                  </div>
                  <Side label="Total" value={n(m.views)} change={<Change now={m.views} was={p.views} />} />
                  {side && (
                    <>
                      <Side label={BREAKDOWN_LABEL[side.kind].a} value={n(side.a)} />
                      <div className="border-b border-[#F1F0EC] pb-4">
                        <Side label={BREAKDOWN_LABEL[side.kind].b} value={n(side.b)} />
                      </div>
                    </>
                  )}
                  <Side label="Viewers" value={n(m.reach)} change={<Change now={m.reach} was={p.reach} />} />
                </div>
              </div>
            )}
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

function Side({ label, value, change }: { label: string; value: string; change?: React.ReactNode }) {
  return (
    <div>
      <p className="text-[13px] font-medium text-[#55544F]">{label}</p>
      <p className="flex items-baseline gap-2">
        <span className="text-[24px] font-semibold tracking-[-0.03em]">{value}</span>
        {change}
      </p>
    </div>
  );
}
