"use client";

import { useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { formatDay } from "@/components/DateRangePicker";
import PeriodPicker, { lastDays } from "@/components/PeriodPicker";
import TrendChart, { type TrendLine } from "@/components/TrendChart";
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

/** Views over time, one line per platform plus the total. */
function ViewsChart({ data }: { data: Series }) {
  const platforms = Object.keys(data.series).filter(
    (p) => data.series[p]?.length,
  );
  if (!platforms.length) return null;
  const total = data.buckets.map((_, i) =>
    platforms.reduce((sum, p) => sum + (data.series[p]?.[i] ?? 0), 0),
  );
  const lines: TrendLine[] = [
    ...(platforms.length > 1
      ? [
          {
            key: "total",
            label: "Total",
            color: LINE.total,
            values: total,
            bold: true,
          },
        ]
      : []),
    ...platforms.map((p) => ({
      key: p,
      label: PLATFORM_NAMES[p] ?? p,
      color: LINE[p] ?? "#64748b",
      values: data.series[p]!,
    })),
  ];
  return (
    <TrendChart title="Views over time" buckets={data.buckets} lines={lines} />
  );
}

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

const DAY = 86_400_000;

/** Live figures from the connected accounts for any period, compared with the same number of days before it. */
export default function SocialAnalytics({ projectId }: { projectId: string }) {
  const [range, setRange] = useState(() => lastDays(7));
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
        <PeriodPicker value={range} onChange={setRange} />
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
