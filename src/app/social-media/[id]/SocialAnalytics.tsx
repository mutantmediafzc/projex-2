"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { formatDay } from "@/components/DateRangePicker";
import { lastDays } from "@/components/PeriodPicker";
import GscPeriodPicker from "@/components/GscPeriodPicker";
import { PLATFORM_NAMES } from "@/lib/socialStrategy";
import { PLATFORM_ICONS } from "./socialMediaUtils";
import LoadingBlock from "@/components/LoadingBlock";

/**
 * Live analytics per platform, laid out like Meta Business Suite's "Content overview":
 * metric figures with their change, a views chart with an organic/ads or followers breakdown,
 * the breakdown totals beside it, and the top content by views.
 */

type Kind = "post" | "carousel" | "reel" | "story" | "video" | "live";
type Metrics = Partial<Record<string, number | null>>;
type Post = { id: string; url: string | null; caption: string; image: string | null; date: string; views: number | null; engagement: number | null; kind?: Kind };
type Row = { platform: string; metrics: Metrics; top_posts: Post[]; error: string | null };
type Breakdown = { kind: "ads" | "followers"; a: number; b: number; series: { a: number[]; b: number[] } };
type TypeTotals = Partial<Record<"post" | "carousel" | "reel" | "story", { views?: number; interactions?: number; reach?: number }>>;
type Result = {
  platforms: string[];
  from: string;
  to: string;
  current: Row[];
  previous: Row[];
  series?: { buckets: { from: string; to: string }[]; series: Partial<Record<string, number[]>> };
  detail?: Partial<Record<string, { breakdowns: Breakdown[]; types?: TypeTotals; problems?: string[] }>>;
};

const DAY = 86_400_000;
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
  const s = total % 60;
  return h ? `${h}h ${m}m` : `${m}m ${String(s).padStart(2, "0")}s`;
};

/** Meta's change figure: an arrow and the percentage, green up and red down. */
function Change({ now, was }: { now?: number | null; was?: number | null }) {
  if (now == null || was == null || was === 0) return null;
  const pct = ((now - was) / Math.abs(was)) * 100;
  if (Math.abs(pct) < 0.05) return <span className="text-sm text-slate-500">0%</span>;
  const up = pct > 0;
  return (
    <span className={`inline-flex items-center gap-0.5 text-sm font-medium ${up ? "text-[#0a7c5a]" : "text-[#c4122f]"}`}>
      {up ? "↑" : "↓"} {Math.abs(pct).toFixed(1)}%
    </span>
  );
}

// ── Chart ────────────────────────────────────────────────────────────────────

type Line = { key: string; label: string; color: string; values: number[]; bold?: boolean };

function niceMax(v: number) {
  if (v <= 0) return 1;
  const step = v / 3;
  const p = 10 ** Math.floor(Math.log10(step));
  const unit = [1, 2, 2.5, 5, 10].find((m) => m * p >= step) ?? 10;
  return unit * p * 3;
}

function ViewsChart({ buckets, lines }: { buckets: { from: string; to: string }[]; lines: Line[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(700);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(300, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 240;
  const P = { top: 12, right: 12, bottom: 28, left: 44 };
  const w = width - P.left - P.right;
  const h = H - P.top - P.bottom;
  const max = niceMax(Math.max(0, ...lines.flatMap((l) => l.values)));
  const x = (i: number) => P.left + (buckets.length <= 1 ? w / 2 : (i / (buckets.length - 1)) * w);
  const y = (v: number) => P.top + h - (v / max) * h;
  const every = Math.max(1, Math.ceil(buckets.length / Math.max(2, Math.floor(w / 80))));
  const label = (b: { from: string }) => new Date(`${b.from}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

  return (
    <div ref={box} className="relative">
      <svg
        width={width}
        height={H}
        className="block select-none"
        onMouseMove={(e) => {
          const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
          const i = buckets.length <= 1 ? 0 : Math.round(((px - P.left) / w) * (buckets.length - 1));
          setHover(Math.min(buckets.length - 1, Math.max(0, i)));
        }}
        onMouseLeave={() => setHover(null)}
      >
        {[0, 1, 2, 3].map((k) => {
          const v = (max * k) / 3;
          return (
            <g key={k}>
              <line x1={P.left} x2={width - P.right} y1={y(v)} y2={y(v)} stroke="#e4e6eb" />
              <text x={P.left - 8} y={y(v) + 4} textAnchor="end" fontSize={11} fill="#65676b">
                {compact(v)}
              </text>
            </g>
          );
        })}
        {buckets.map((b, i) =>
          i % every === 0 ? (
            <text key={b.from} x={x(i)} y={H - 8} textAnchor="middle" fontSize={11} fill="#65676b">
              {label(b)}
            </text>
          ) : null,
        )}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={P.top} y2={P.top + h} stroke="#bcc0c4" />}
        {lines.map((l) => (
          <polyline key={l.key} fill="none" stroke={l.color} strokeWidth={l.bold ? 2.5 : 2} strokeLinejoin="round" points={l.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
        ))}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute top-2 z-10 w-44 rounded-lg border border-slate-200 bg-white p-2.5 text-xs shadow-lg" style={{ left: Math.min(Math.max(x(hover) + 10, 0), width - 180) }}>
          <p className="mb-1 font-semibold text-slate-900">
            {buckets[hover].from === buckets[hover].to ? formatDay(buckets[hover].from) : `${formatDay(buckets[hover].from)} – ${formatDay(buckets[hover].to)}`}
          </p>
          {lines.map((l) => (
            <p key={l.key} className="flex justify-between gap-2 py-0.5">
              <span className="flex items-center gap-1.5 text-slate-600">
                <span className="h-2 w-2 rounded-full" style={{ background: l.color }} />
                {l.label}
              </span>
              <span className="font-semibold tabular-nums text-slate-900">{n(l.values[hover])}</span>
            </p>
          ))}
        </div>
      )}
      <div className="mt-1 flex flex-wrap justify-center gap-5 text-sm text-slate-700">
        {lines.map((l) => (
          <span key={l.key} className="flex items-center gap-2">
            <span className="h-1 w-5 rounded-full" style={{ background: l.color }} />
            {l.label}
          </span>
        ))}
      </div>
    </div>
  );
}

// ── One platform: Content overview ───────────────────────────────────────────

const TYPE_TABS: { key: "all" | "posts" | "stories" | "reels" | "live"; label: string; kinds: Kind[] }[] = [
  { key: "all", label: "All", kinds: [] },
  { key: "posts", label: "Posts", kinds: ["post", "carousel", "video"] },
  { key: "stories", label: "Stories", kinds: ["story"] },
  { key: "reels", label: "Reels", kinds: ["reel"] },
  { key: "live", label: "Live", kinds: ["live"] },
];

/** The platforms' own coloured logos, as on Meta Business Suite and YouTube Studio. */
const PLATFORM_LOGOS: Record<string, React.ReactNode> = {
  facebook: (
    <svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden>
      <circle cx="12" cy="12" r="12" fill="#0866FF" />
      <path fill="#fff" d="M15.12 15.47l.53-3.47h-3.33V9.75c0-.95.47-1.87 1.96-1.87h1.51V4.93s-1.37-.24-2.69-.24c-2.74 0-4.53 1.66-4.53 4.67V12H5.53v3.47h3.04V24c.61.1 1.24.15 1.88.15s1.27-.05 1.88-.15v-8.53h2.79z" />
    </svg>
  ),
  instagram: (
    <svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden>
      <defs>
        <radialGradient id="ig-logo" cx="30%" cy="107%" r="150%">
          <stop offset="0" stopColor="#fdf497" />
          <stop offset="0.05" stopColor="#fdf497" />
          <stop offset="0.45" stopColor="#fd5949" />
          <stop offset="0.6" stopColor="#d6249f" />
          <stop offset="0.9" stopColor="#285AEB" />
        </radialGradient>
      </defs>
      <rect width="24" height="24" rx="6" fill="url(#ig-logo)" />
      <rect x="5" y="5" width="14" height="14" rx="4" fill="none" stroke="#fff" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="3.3" fill="none" stroke="#fff" strokeWidth="1.8" />
      <circle cx="16.3" cy="7.7" r="1.05" fill="#fff" />
    </svg>
  ),
  tiktok: (
    <svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden>
      <rect width="24" height="24" rx="6" fill="#000" />
      <g transform="translate(3.2 3.2) scale(0.73)">
        <path fill="#25F4EE" d="M18.59 5.69a4.83 4.83 0 0 1-3.77-4.25V1h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.3 0 .6.04.88.13V8.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 4 19.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4c-.35 0-.7-.03-1.04-.1z" />
        <path fill="#FE2C55" d="M20.59 7.69a4.83 4.83 0 0 1-3.77-4.25V3h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.3 0 .6.04.88.13V10.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 6 21.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4c-.35 0-.7-.03-1.04-.1z" />
        <path fill="#fff" d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.3 0 .6.04.88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4c-.35 0-.7-.03-1.04-.1z" />
      </g>
    </svg>
  ),
  youtube: (
    <svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden>
      <path fill="#FF0000" d="M23.5 6.19a3.02 3.02 0 0 0-2.12-2.14C19.5 3.55 12 3.55 12 3.55s-7.5 0-9.38.5A3.02 3.02 0 0 0 .5 6.19C0 8.07 0 12 0 12s0 3.93.5 5.81a3.02 3.02 0 0 0 2.12 2.14c1.88.5 9.38.5 9.38.5s7.5 0 9.38-.5a3.02 3.02 0 0 0 2.12-2.14C24 15.93 24 12 24 12s0-3.93-.5-5.81z" />
      <path fill="#fff" d="M9.55 15.57V8.43L15.82 12z" />
    </svg>
  ),
};
const platformLogo = (platform: string) => PLATFORM_LOGOS[platform] ?? PLATFORM_ICONS[platform];
const BREAKDOWN_LABEL = { ads: { menu: "Organic/ads", a: "From organic", b: "From ads" }, followers: { menu: "Followers/non-followers", a: "From non-followers", b: "From followers" } };
const COLORS = { total: "#0a7c86", a: "#3b9be6", b: "#9fd8f5" };

function KindIcon({ kind }: { kind?: Kind }) {
  if (!kind || kind === "post") return null;
  const d =
    kind === "live"
      ? "M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2"
      : kind === "reel" || kind === "video"
      ? "M4 4h16v16H4zM4 9h16M9 4l2 5M15 4l2 5M10.5 12.5v5l4-2.5z"
      : kind === "carousel"
        ? "M7 7h12v12H7zM4 16V4h12"
        : "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2";
  return (
    <span className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-md bg-black/40 text-white">
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={d} />
      </svg>
    </span>
  );
}

function PlatformOverview({
  row,
  before,
  buckets,
  views,
  detail,
  rangeLabel,
}: {
  row: Row;
  before?: Row;
  buckets: { from: string; to: string }[];
  views?: number[];
  detail?: { breakdowns: Breakdown[]; types?: TypeTotals; problems?: string[] };
  rangeLabel: string;
}) {
  const [type, setType] = useState<(typeof TYPE_TABS)[number]["key"]>("all");
  const [split, setSplit] = useState<"none" | "ads" | "followers">("none");
  const [menu, setMenu] = useState(false);
  const m = row.metrics ?? {};
  const p = before?.metrics ?? {};
  const types = detail?.types;
  const tab = TYPE_TABS.find((t) => t.key === type)!;
  const typed = (key: "views" | "interactions" | "reach") =>
    type === "all" || !types ? undefined : tab.kinds.reduce<number | undefined>((sum, k) => {
      const v = types[k as keyof TypeTotals]?.[key];
      return v == null ? sum : (sum ?? 0) + v;
    }, undefined);
  const breakdown = detail?.breakdowns.find((b) => b.kind === split);
  const available = detail?.breakdowns ?? [];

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
  const showTypeTabs = Boolean(types);
  const posts = row.top_posts.filter((post) => type === "all" || tab.kinds.includes(post.kind ?? "post"));

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2.5 text-lg font-semibold text-slate-900">
            <span className="flex h-7 w-7 items-center justify-center">{platformLogo(row.platform)}</span>
            {PLATFORM_NAMES[row.platform] ?? row.platform} · Content overview
          </h3>
          {available.length > 0 && (
            <div className="relative">
              <button type="button" onClick={() => setMenu((v) => !v)} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 hover:bg-slate-50">
                Breakdown: {split === "none" ? "None" : BREAKDOWN_LABEL[split].menu} <span className="text-xs">▾</span>
              </button>
              {menu && (
                <div className="absolute right-0 z-20 mt-1 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                  {(["none", ...available.map((b) => b.kind)] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        setSplit(k);
                        setMenu(false);
                      }}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm ${split === k ? "bg-[#e7f3ff]" : "hover:bg-slate-50"}`}
                    >
                      <span className={`flex h-4 w-4 items-center justify-center rounded-full border-2 ${split === k ? "border-[#0866ff]" : "border-slate-400"}`}>
                        {split === k && <span className="h-2 w-2 rounded-full bg-[#0866ff]" />}
                      </span>
                      {k === "none" ? "No breakdown" : BREAKDOWN_LABEL[k].menu}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {!showTypeTabs && row.platform === "facebook" && (detail?.problems?.length ?? 0) > 0 && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800" title={detail!.problems!.join("\n")}>
            Posts, Stories, Reels and Live figures aren&apos;t available: Meta didn&apos;t return them for this Page ({detail!.problems![0]}).
          </p>
        )}
        {showTypeTabs && (
          <div className="mt-4 flex gap-1">
            {TYPE_TABS.filter((t) => t.key !== "live" || row.platform === "facebook").map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setType(t.key)}
                className={`rounded-lg px-4 py-2 text-sm font-medium ${type === t.key ? "bg-[#e7f3ff] text-[#0866ff]" : "text-slate-700 hover:bg-slate-100"}`}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}

        {row.error ? (
          <p className="mt-5 text-sm text-amber-700">{row.error}</p>
        ) : (
          <>
            <div className="mt-5 flex flex-wrap gap-x-10 gap-y-4">
              {tiles.map((t, i) => (
                <div key={t.label} className={`min-w-[9rem] rounded-lg px-3 py-2 ${i === 0 ? "border-2 border-[#0866ff]" : ""}`} title={t.hint}>
                  <p className="text-sm font-semibold text-slate-800">{t.label}</p>
                  <p className="mt-1 flex items-baseline gap-2">
                    <span className="text-3xl tabular-nums text-slate-900">{t.show(t.now)}</span>
                    <Change now={t.now} was={t.was} />
                  </p>
                </div>
              ))}
            </div>

            {type === "all" && lines.length > 0 && (
              <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_15rem]">
                <ViewsChart buckets={buckets} lines={lines} />
                <div className="space-y-4 lg:border-l lg:border-slate-200 lg:pl-6">
                  <div>
                    <p className="text-base font-semibold text-slate-900">Views breakdown</p>
                    <p className="text-xs text-slate-500">{rangeLabel}</p>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-800">Total</p>
                    <p className="flex items-baseline gap-2">
                      <span className="text-2xl tabular-nums text-slate-900">{n(m.views)}</span>
                      <Change now={m.views} was={p.views} />
                    </p>
                  </div>
                  {(breakdown ?? available[0]) &&
                    (() => {
                      const b = breakdown ?? available[0];
                      return (
                        <>
                          <div>
                            <p className="text-sm font-semibold text-slate-800">{BREAKDOWN_LABEL[b.kind].a}</p>
                            <p className="text-2xl tabular-nums text-slate-900">{n(b.a)}</p>
                          </div>
                          <div className="border-b border-slate-200 pb-4">
                            <p className="text-sm font-semibold text-slate-800">{BREAKDOWN_LABEL[b.kind].b}</p>
                            <p className="text-2xl tabular-nums text-slate-900">{n(b.b)}</p>
                          </div>
                        </>
                      );
                    })()}
                  <div>
                    <p className="text-sm font-semibold text-slate-800">Viewers</p>
                    <p className="flex items-baseline gap-2">
                      <span className="text-2xl tabular-nums text-slate-900">{n(m.reach)}</span>
                      <Change now={m.reach} was={p.reach} />
                    </p>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {posts.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h3 className="mb-4 flex items-center gap-2.5 text-lg font-semibold text-slate-900">
            <span className="flex h-7 w-7 items-center justify-center">{platformLogo(row.platform)}</span>
            Top content by views
          </h3>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {posts.map((post) => (
              <a
                key={post.id}
                href={post.url ?? undefined}
                target="_blank"
                rel="noreferrer"
                className="group w-44 shrink-0"
                title={post.caption}
              >
                <span className="relative block aspect-[4/5] overflow-hidden rounded-lg bg-slate-100">
                  {post.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={post.image} alt="" className="h-full w-full object-cover transition-transform group-hover:scale-[1.02]" />
                  ) : (
                    <span className="flex h-full items-center justify-center">{platformLogo(row.platform)}</span>
                  )}
                  <KindIcon kind={post.kind} />
                </span>
                <span className="mt-2 block text-sm font-semibold tabular-nums text-slate-900">{post.views != null ? `${n(post.views)} views` : "–"}</span>
                <span className="block text-xs text-slate-500">
                  {post.date ? formatDay(post.date.slice(0, 10)) : ""}
                  {post.engagement != null ? ` · ${n(post.engagement)} interactions` : ""}
                </span>
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────

/** Live figures from the connected accounts for any period, compared with the same number of days before it. */
export default function SocialAnalytics({ projectId }: { projectId: string }) {
  const [range, setRange] = useState(() => lastDays(28));
  const [data, setData] = useState<Result | null>(null);
  const [cache, setCache] = useState<Record<string, Result>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const cacheKey = `${range.from}_${range.to}`;
    const hit = cache[cacheKey];
    let cancelled = false;
    void (async () => {
      if (hit) {
        setData(hit);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const { data: session } = await supabaseClient.auth.getSession();
        const res = await fetch(`/api/social-media/${projectId}/analytics?from=${range.from}&to=${range.to}`, {
          headers: { Authorization: `Bearer ${session.session?.access_token ?? ""}` },
        });
        const body = (await res.json().catch(() => ({}))) as Result & { error?: string };
        if (!res.ok) throw new Error(body.error ?? "Couldn't read the figures.");
        if (cancelled) return;
        setData(body);
        setCache((c) => ({ ...c, [cacheKey]: body }));
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Couldn't read the figures.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // The cache is read, not watched: a new range is what triggers a load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, range.from, range.to]);

  const days = data ? Math.round((Date.parse(`${data.to}T00:00:00Z`) - Date.parse(`${data.from}T00:00:00Z`)) / DAY) + 1 : 0;
  const rangeLabel = data ? (data.from === data.to ? formatDay(data.from) : `${formatDay(data.from)} – ${formatDay(data.to)}`) : "";
  const order = useMemo(() => ["facebook", "instagram", "tiktok", "youtube"], []);
  const rows = [...(data?.current ?? [])].sort((a, b) => order.indexOf(a.platform) - order.indexOf(b.platform));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Analytics</h2>
          <p className="text-sm text-slate-500">
            Live from the connected accounts{data ? ` · ${rangeLabel}, changes compared with the previous ${days === 1 ? "day" : `${days} days`}` : ""}
          </p>
        </div>
        <GscPeriodPicker value={range} onChange={setRange} initial="28" longest={12} />
      </div>

      {error && <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}

      {loading && !data ? (
        <div className="space-y-4">
          <LoadingBlock className="h-[420px]" label="Loading analytics from the connected accounts" />
          <LoadingBlock className="h-64" showLabel={false} />
        </div>
      ) : data && !data.platforms.length ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No accounts are connected yet. Connect them in the Settings tab to see figures here.
        </div>
      ) : data ? (
        <div className={`space-y-8 transition-opacity ${loading ? "opacity-50" : ""}`}>
          {rows.map((row) => (
            <PlatformOverview
              key={row.platform}
              row={row}
              before={data.previous.find((r) => r.platform === row.platform)}
              buckets={data.series?.buckets ?? []}
              views={data.series?.series[row.platform]}
              detail={data.detail?.[row.platform]}
              rangeLabel={rangeLabel}
            />
          ))}
          <p className="text-xs text-slate-500">
            Viewers are unique accounts, so they can&apos;t be added up across days: Facebook shows its own daily, weekly or 28-day figure, whichever fits the period best. Today&apos;s figures fill in through the day.
          </p>
        </div>
      ) : null}
    </div>
  );
}
