"use client";

import { useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import DateRangePicker, { formatDay } from "@/components/DateRangePicker";
import { PLATFORM_NAMES, totalFigures } from "@/lib/socialStrategy";
import { PLATFORM_ICONS } from "./socialMediaUtils";
import { Kpi, OVERVIEW, TONES } from "./report/[month]/SocialReportView";

type Metrics = Partial<Record<string, number | null>>;
type Post = {
  id: string;
  url: string | null;
  caption: string;
  image: string | null;
  date: string;
  views: number | null;
  engagement: number | null;
};
type Row = {
  platform: string;
  metrics: Metrics;
  top_posts: Post[];
  error: string | null;
};
type Series = {
  buckets: { from: string; to: string }[];
  series: Partial<Record<string, number[]>>;
};
type Result = {
  platforms: string[];
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  current: Row[];
  previous: Row[];
  series?: Series;
};

const LINE: Record<string, string> = {
  instagram: "#c13584",
  facebook: "#1877f2",
  youtube: "#ff0000",
  tiktok: "#111827",
  total: "#66683f",
};
const shortDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

/** Views over time, one line per platform plus the total, in the style of Google and Meta analytics. */
function ViewsChart({ data }: { data: Series }) {
  const [hover, setHover] = useState<number | null>(null);
  const platforms = Object.keys(data.series).filter(
    (p) => data.series[p]?.length,
  );
  if (!platforms.length || data.buckets.length < 2) return null;
  const n = data.buckets.length;
  const total = data.buckets.map((_, i) =>
    platforms.reduce((sum, p) => sum + (data.series[p]?.[i] ?? 0), 0),
  );
  const lines = [
    ...(platforms.length > 1
      ? [{ key: "total", label: "Total", values: total }]
      : []),
    ...platforms.map((p) => ({
      key: p,
      label: PLATFORM_NAMES[p] ?? p,
      values: data.series[p]!,
    })),
  ];
  const top = Math.max(1, ...total);
  const step = 10 ** Math.floor(Math.log10(top));
  const yMax = Math.ceil(top / step) * step;
  const W = 800;
  const H = 240;
  const L = 48;
  const B = 28;
  const x = (i: number) => L + (i / (n - 1)) * (W - L - 12);
  const y = (v: number) => 12 + (1 - v / yMax) * (H - B - 12);
  const bucket = (i: number) => {
    const b = data.buckets[i];
    return b.from === b.to
      ? shortDay(b.from)
      : `${shortDay(b.from)} – ${shortDay(b.to)}`;
  };
  const per = data.buckets[0].from === data.buckets[0].to ? "day" : "week";
  const ticks = [0, Math.floor((n - 1) / 2), n - 1];
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-slate-900">
          Views over time{" "}
          <span className="font-normal text-slate-500">
            · per{" "}
            {per === "day"
              ? "day"
              : `${Math.round((Date.parse(data.buckets[0].to) - Date.parse(data.buckets[0].from)) / 86_400_000) + 1} days`}
          </span>
        </p>
        <div className="flex flex-wrap gap-3 text-xs text-slate-600">
          {lines.map((l) => (
            <span key={l.key} className="flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full"
                style={{ background: LINE[l.key] ?? "#64748b" }}
              />
              {l.label}
            </span>
          ))}
        </div>
      </div>
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full"
          onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const px = ((e.clientX - box.left) / box.width) * W;
            setHover(
              Math.max(
                0,
                Math.min(
                  n - 1,
                  Math.round(((px - L) / (W - L - 12)) * (n - 1)),
                ),
              ),
            );
          }}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <g key={f}>
              <line
                x1={L}
                x2={W - 12}
                y1={y(yMax * f)}
                y2={y(yMax * f)}
                stroke="#e2e8f0"
                strokeDasharray={f ? "3 4" : undefined}
              />
              <text
                x={L - 8}
                y={y(yMax * f) + 4}
                textAnchor="end"
                className="fill-slate-400 text-[11px]"
              >
                {Math.round(yMax * f).toLocaleString("en-GB", {
                  notation: "compact",
                })}
              </text>
            </g>
          ))}
          {ticks.map((i) => (
            <text
              key={i}
              x={x(i)}
              y={H - 8}
              textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}
              className="fill-slate-400 text-[11px]"
            >
              {shortDay(data.buckets[i].from)}
            </text>
          ))}
          {lines.map((l) => (
            <polyline
              key={l.key}
              fill="none"
              stroke={LINE[l.key] ?? "#64748b"}
              strokeWidth={l.key === "total" ? 2.5 : 1.75}
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity={l.key === "total" ? 1 : 0.85}
              points={l.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
            />
          ))}
          {hover !== null && (
            <g>
              <line
                x1={x(hover)}
                x2={x(hover)}
                y1={12}
                y2={H - B}
                stroke="#94a3b8"
              />
              {lines.map((l) => (
                <circle
                  key={l.key}
                  cx={x(hover)}
                  cy={y(l.values[hover] ?? 0)}
                  r={3.5}
                  fill="#fff"
                  stroke={LINE[l.key] ?? "#64748b"}
                  strokeWidth={2}
                />
              ))}
            </g>
          )}
        </svg>
        {hover !== null && (
          <div
            className="pointer-events-none absolute top-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
            style={{
              left: `${(x(hover) / W) * 100}%`,
              transform:
                hover > n / 2
                  ? "translateX(calc(-100% - 12px))"
                  : "translateX(12px)",
            }}
          >
            <p className="mb-1 font-semibold text-slate-900">{bucket(hover)}</p>
            {lines.map((l) => (
              <p
                key={l.key}
                className="flex items-center justify-between gap-4 text-slate-600"
              >
                <span className="flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ background: LINE[l.key] ?? "#64748b" }}
                  />
                  {l.label}
                </span>
                <span className="font-semibold tabular-nums text-slate-900">
                  {(l.values[hover] ?? 0).toLocaleString("en-GB")}
                </span>
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const PRESETS = [
  { id: "today", label: "Today", days: 1 },
  { id: "7", label: "7 days", days: 7 },
  { id: "14", label: "14 days", days: 14 },
  { id: "28", label: "28 days", days: 28 },
  { id: "3m", label: "3 months", days: 90 },
  { id: "6m", label: "6 months", days: 180 },
  { id: "12m", label: "12 months", days: 365 },
  { id: "custom", label: "Custom", days: 0 },
] as const;
type PresetId = (typeof PRESETS)[number]["id"];

const DAY = 86_400_000;
/** Today in Dubai as YYYY-MM-DD. */
const today = () =>
  new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10);
const daysBack = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) - n * DAY).toISOString().slice(0, 10);

const COLUMNS: {
  key: string;
  label: string;
  percent?: boolean;
  signed?: boolean;
}[] = [
  { key: "views", label: "Views" },
  { key: "reach", label: "Reach" },
  { key: "engagement", label: "Engagements" },
  { key: "engagement_rate", label: "Eng. rate", percent: true },
  { key: "net_followers", label: "Net followers", signed: true },
  { key: "followers_total", label: "Followers" },
  { key: "posts", label: "Posts" },
];
const show = (
  v: number | null | undefined,
  percent?: boolean,
  signed?: boolean,
) =>
  v == null
    ? "–"
    : percent
      ? `${v.toFixed(2)}%`
      : `${signed && v > 0 ? "+" : ""}${Math.round(v).toLocaleString("en-GB")}`;

const sumOf = (rows: Row[], key: string) => {
  const values = rows
    .map((r) => r.metrics?.[key])
    .filter((v): v is number => typeof v === "number");
  return values.length ? values.reduce((a, b) => a + b, 0) : undefined;
};

/** Live figures from the connected accounts for any period, compared with the same number of days before it. */
export default function SocialAnalytics({ projectId }: { projectId: string }) {
  const max = today();
  const [preset, setPreset] = useState<PresetId>("7");
  const [range, setRange] = useState(() => ({
    from: daysBack(max, 6),
    to: max,
  }));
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
        const res = await fetch(
          `/api/social-media/${projectId}/analytics?from=${range.from}&to=${range.to}`,
          {
            headers: {
              Authorization: `Bearer ${session.session?.access_token ?? ""}`,
            },
          },
        );
        const body = (await res.json().catch(() => ({}))) as Result & {
          error?: string;
        };
        if (!res.ok)
          throw new Error(body.error ?? "Couldn't read the figures.");
        if (cancelled) return;
        setData(body);
        setCache((c) => ({ ...c, [cacheKey]: body }));
      } catch (e) {
        if (!cancelled)
          setError(
            e instanceof Error ? e.message : "Couldn't read the figures.",
          );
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

  const choose = (id: PresetId) => {
    setPreset(id);
    const p = PRESETS.find((x) => x.id === id)!;
    if (p.days) setRange({ from: daysBack(max, p.days - 1), to: max });
  };

  const current = data?.current ?? [];
  const previous = data?.previous ?? [];
  const now = totalFigures(current);
  const before = totalFigures(previous);
  const days = data
    ? Math.round(
        (Date.parse(`${data.to}T00:00:00Z`) -
          Date.parse(`${data.from}T00:00:00Z`)) /
          DAY,
      ) + 1
    : 0;
  const prevLabel = days === 1 ? "the day before" : `previous ${days} days`;
  const errors = current.filter((r) => r.error);
  const top = current
    .flatMap((r) => r.top_posts.map((p) => ({ ...p, platform: r.platform })))
    .sort(
      (a, b) =>
        (b.views ?? -1) - (a.views ?? -1) ||
        (b.engagement ?? 0) - (a.engagement ?? 0),
    )
    .slice(0, 6);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Analytics</h2>
          <p className="text-sm text-slate-500">
            Live from the connected accounts
            {data
              ? ` · ${data.from === data.to ? formatDay(data.from) : `${formatDay(data.from)} to ${formatDay(data.to)}`}, compared with the ${prevLabel}`
              : ""}
            .
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 rounded-full border border-slate-200 bg-white p-1">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => choose(p.id)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${preset === p.id ? "bg-brand-olive text-white" : "text-slate-600 hover:bg-slate-100"}`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {preset === "custom" && (
            <DateRangePicker
              className="w-72"
              from={range.from}
              to={range.to}
              max={max}
              onChange={(from, to) => setRange({ from, to })}
            />
          )}
        </div>
      </div>

      {error && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </p>
      )}

      {loading && !data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-32 animate-pulse rounded-2xl bg-slate-100"
            />
          ))}
        </div>
      ) : data && !data.platforms.length ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No accounts are connected yet. Connect them in the Settings tab to see
          figures here.
        </div>
      ) : data ? (
        <div
          className={`space-y-5 transition-opacity ${loading ? "opacity-50" : ""}`}
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {OVERVIEW.map((k, i) => {
              const tone = TONES[i % TONES.length];
              const value =
                k.key === "engagement_rate"
                  ? now.engagement_rate
                  : k.key === "profile_taps"
                    ? sumOf(current, "profile_taps")
                    : now[k.key];
              const prev =
                k.key === "engagement_rate"
                  ? before.engagement_rate
                  : k.key === "profile_taps"
                    ? sumOf(previous, "profile_taps")
                    : before[k.key];
              return (
                <Kpi
                  key={k.key}
                  icon={k.icon}
                  tile={tone.tile}
                  circle={tone.circle}
                  label={k.label}
                  now={value}
                  before={k.key === "followers_total" ? undefined : prev}
                  percent={k.key === "engagement_rate"}
                  signed={k.key === "net_followers"}
                  prev={prevLabel}
                  note={
                    k.key === "followers_total"
                      ? "Across the connected accounts today"
                      : undefined
                  }
                />
              );
            })}
          </div>

          {data.series && <ViewsChart data={data.series} />}

          {errors.length > 0 && (
            <ul className="space-y-1 text-sm text-amber-700">
              {errors.map((r) => (
                <li key={r.platform}>
                  {PLATFORM_NAMES[r.platform] ?? r.platform}: {r.error}
                </li>
              ))}
            </ul>
          )}

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-5 py-3">Platform</th>
                  {COLUMNS.map((c) => (
                    <th key={c.key} className="px-3 py-3 text-right">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {current.map((r) => {
                  const prev = previous.find((p) => p.platform === r.platform);
                  return (
                    <tr
                      key={r.platform}
                      className="border-b border-slate-100 last:border-0"
                    >
                      <td className="px-5 py-3">
                        <span className="flex items-center gap-2 font-medium text-slate-900">
                          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200">
                            {PLATFORM_ICONS[r.platform]}
                          </span>
                          {PLATFORM_NAMES[r.platform] ?? r.platform}
                        </span>
                      </td>
                      {COLUMNS.map((c) => {
                        const v = r.metrics?.[c.key];
                        const p = prev?.metrics?.[c.key];
                        const diff =
                          c.key !== "followers_total" &&
                          typeof v === "number" &&
                          typeof p === "number"
                            ? v - p
                            : null;
                        return (
                          <td
                            key={c.key}
                            className="px-3 py-3 text-right tabular-nums text-slate-900"
                          >
                            {show(v, c.percent, c.signed)}
                            {diff !== null && Math.abs(diff) > 0.004 && (
                              <span
                                className={`block text-[11px] font-semibold ${diff > 0 ? "text-green-600" : "text-rose-600"}`}
                              >
                                {diff > 0 ? "▲" : "▼"}{" "}
                                {c.percent
                                  ? `${Math.abs(diff).toFixed(2)} pt`
                                  : Math.abs(Math.round(diff)).toLocaleString(
                                      "en-GB",
                                    )}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {top.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="mb-4 text-sm font-semibold text-slate-900">
                Top posts in this period
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {top.map((p) => (
                  <a
                    key={`${p.platform}-${p.id}`}
                    href={p.url ?? undefined}
                    target="_blank"
                    rel="noreferrer"
                    className="flex gap-3 rounded-xl border border-slate-200 p-3 hover:border-slate-300 hover:bg-slate-50"
                  >
                    {p.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={p.image}
                        alt=""
                        className="h-16 w-16 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-slate-100">
                        {PLATFORM_ICONS[p.platform]}
                      </span>
                    )}
                    <span className="min-w-0 text-xs">
                      <span className="flex items-center gap-1.5 text-slate-500">
                        {PLATFORM_ICONS[p.platform]}
                        {p.date ? formatDay(p.date.slice(0, 10)) : ""}
                      </span>
                      <span className="mt-1 line-clamp-2 text-slate-700">
                        {p.caption || "No caption"}
                      </span>
                      <span className="mt-1 block font-semibold text-slate-900">
                        {p.views != null
                          ? `${p.views.toLocaleString("en-GB")} views`
                          : ""}
                        {p.engagement != null
                          ? `${p.views != null ? " · " : ""}${p.engagement.toLocaleString("en-GB")} engagements`
                          : ""}
                      </span>
                    </span>
                  </a>
                ))}
              </div>
            </div>
          )}
          <p className="text-xs text-slate-500">
            Reach is unique accounts, so it can&apos;t be added up across days:
            Facebook shows its own daily, weekly or 28-day figure, whichever
            fits the period best. Today&apos;s figures fill in through the day.
          </p>
        </div>
      ) : null}
    </div>
  );
}
