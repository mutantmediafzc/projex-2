"use client";

import { useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { formatDay } from "@/components/DateRangePicker";
import PeriodPicker, { lastDays } from "@/components/PeriodPicker";
import TrendChart from "@/components/TrendChart";
import {
  Kpi,
  TONES,
} from "@/app/social-media/[id]/report/[month]/SocialReportView";

type SearchBrief = {
  totals: {
    clicks: number;
    impressions: number;
    ctr: number;
    position: number;
  };
  counts: { terms: number; top10: number; top3: number };
} | null;
type Clicks = {
  whatsapp?: number;
  email?: number;
  call?: number;
  address?: number;
  social?: number;
  unsorted?: number;
};
type Traffic = {
  totals: { sessions: number; engagementRate: number; avgSeconds: number };
  leads: number;
  websiteClicks: Clicks;
  channels?: { channel: string; sessions: number; engagementRate: number }[];
} | null;
type Term = { q: string; c: number; i: number; p: number };
type PageRow = { url: string; c: number; i: number; p?: number };
type Result = {
  connected: { gsc: boolean; ga4: boolean };
  from: string;
  to: string;
  errors: string[];
  current: {
    search: SearchBrief;
    ai: { clicks: number; impressions: number } | null;
    traffic: Traffic;
    aiReferrals: {
      total: number;
      sources: { source: string; sessions: number }[];
    } | null;
    terms: Term[];
    pages: PageRow[];
    aiPages: PageRow[];
  };
  previous: {
    search: SearchBrief;
    ai: { clicks: number; impressions: number } | null;
    traffic: Traffic;
    aiReferrals: { total: number } | null;
  };
  series: {
    buckets: { from: string; to: string }[];
    clicks: number[] | null;
    impressions: number[] | null;
    sessions: number[] | null;
  };
};

const DAY = 86_400_000;
const CLICK_GROUPS: { key: keyof Clicks; label: string }[] = [
  { key: "whatsapp", label: "WhatsApp" },
  { key: "email", label: "Emails" },
  { key: "call", label: "Calls" },
  { key: "address", label: "Address" },
  { key: "social", label: "Socials" },
];
const totalClicks = (c?: Clicks | null) =>
  c
    ? CLICK_GROUPS.reduce((s, g) => s + (c[g.key] ?? 0), 0) + (c.unsorted ?? 0)
    : undefined;
const n = (v: number | undefined | null) =>
  v == null ? "–" : Math.round(v).toLocaleString("en-GB");
const path = (url: string) => {
  try {
    const u = new URL(url);
    return decodeURIComponent(u.pathname) || "/";
  } catch {
    return url;
  }
};
const CHART = [
  { key: "clicks", label: "Clicks", color: "#66683f" },
  { key: "impressions", label: "Impressions", color: "#3b82f6" },
  { key: "sessions", label: "Sessions", color: "#f59e0b" },
] as const;

function Card({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      {note && <p className="mt-0.5 text-xs text-slate-500">{note}</p>}
      <div className="mt-4">{children}</div>
    </div>
  );
}

/** Live Search Console and GA4 figures for any period, compared with the same number of days before it. */
export default function SeoAnalytics({ projectId }: { projectId: string }) {
  const [range, setRange] = useState(() => lastDays(28));
  const [data, setData] = useState<Result | null>(null);
  const [cache, setCache] = useState<Record<string, Result>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [metric, setMetric] = useState<(typeof CHART)[number]["key"]>("clicks");

  useEffect(() => {
    const cacheKey = `${range.from}_${range.to}`;
    let cancelled = false;
    void (async () => {
      if (cache[cacheKey]) {
        setData(cache[cacheKey]);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const { data: session } = await supabaseClient.auth.getSession();
        const res = await fetch(
          `/api/seo/${projectId}/analytics?from=${range.from}&to=${range.to}`,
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

  const days = data
    ? Math.round(
        (Date.parse(`${data.to}T00:00:00Z`) -
          Date.parse(`${data.from}T00:00:00Z`)) /
          DAY,
      ) + 1
    : 0;
  const prev = days === 1 ? "the day before" : `previous ${days} days`;
  const cur = data?.current;
  const old = data?.previous;
  const cards =
    cur && old
      ? [
          {
            icon: "click",
            label: "Clicks from Google",
            now: cur.search?.totals.clicks,
            before: old.search?.totals.clicks,
          },
          {
            icon: "eye",
            label: "Impressions",
            now: cur.search?.totals.impressions,
            before: old.search?.totals.impressions,
          },
          {
            icon: "pulse",
            label: "Click-through rate",
            now: cur.search?.totals.ctr,
            before: old.search?.totals.ctr,
            percent: true,
          },
          {
            icon: "visits",
            label: "Average position",
            now: cur.search?.totals.position,
            before: old.search?.totals.position,
            decimals: 1,
            lowerIsBetter: true,
          },
          {
            icon: "pages",
            label: "Different searches showing the site",
            now: cur.search?.counts.terms,
            before: old.search?.counts.terms,
          },
          {
            icon: "visits",
            label: "Searches in the top 10",
            now: cur.search?.counts.top10,
            before: old.search?.counts.top10,
            note: cur.search
              ? `${n(cur.search.counts.top3)} in the top 3`
              : undefined,
          },
          {
            icon: "eye",
            label: "Google AI Overviews impressions",
            now: cur.ai?.impressions,
            before: old.ai?.impressions,
          },
          {
            icon: "users",
            label: "AI assistant visits",
            now: cur.aiReferrals?.total,
            before: old.aiReferrals?.total,
            note: "ChatGPT, Perplexity, Gemini, Copilot, Claude",
          },
          {
            icon: "users",
            label: "Website sessions",
            now: cur.traffic?.totals.sessions,
            before: old.traffic?.totals.sessions,
          },
          {
            icon: "heart",
            label: "Engagement rate",
            now: cur.traffic?.totals.engagementRate,
            before: old.traffic?.totals.engagementRate,
            percent: true,
          },
          {
            icon: "lead",
            label: "Leads",
            now: cur.traffic?.leads,
            before: old.traffic?.leads,
            note: "Form submissions and purchases",
          },
          {
            icon: "click",
            label: "Website clicks",
            now: totalClicks(cur.traffic?.websiteClicks),
            before: totalClicks(old.traffic?.websiteClicks),
            note: "WhatsApp, Emails, Calls, Address, Socials",
          },
        ]
      : [];
  // Without Search Console the chart falls back to GA4 sessions.
  const shownMetric =
    data && !data.series[metric]
      ? (CHART.find((c) => data.series[c.key])?.key ?? metric)
      : metric;
  const chartValues = data?.series[shownMetric] ?? null;
  const chartLine = CHART.find((c) => c.key === shownMetric)!;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Analytics</h2>
          <p className="text-sm text-slate-500">
            Live from Search Console and Google Analytics
            {data
              ? ` · ${data.from === data.to ? formatDay(data.from) : `${formatDay(data.from)} to ${formatDay(data.to)}`}, compared with the ${prev}`
              : ""}
            .
          </p>
        </div>
        <PeriodPicker value={range} onChange={setRange} initial="28" />
      </div>

      {error && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </p>
      )}

      {loading && !data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 12 }).map((_, i) => (
            <div
              key={i}
              className="h-32 animate-pulse rounded-2xl bg-slate-100"
            />
          ))}
        </div>
      ) : data && !data.connected.gsc && !data.connected.ga4 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Add this client&apos;s Search Console property and GA4 property in the
          Settings tab to see figures here.
        </div>
      ) : data && cur ? (
        <div
          className={`space-y-5 transition-opacity ${loading ? "opacity-50" : ""}`}
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {cards.map((k, i) => {
              const tone = TONES[i % TONES.length];
              return (
                <Kpi
                  key={k.label}
                  icon={k.icon}
                  tile={tone.tile}
                  circle={tone.circle}
                  label={k.label}
                  now={k.now}
                  before={k.before}
                  percent={k.percent}
                  decimals={k.decimals}
                  lowerIsBetter={k.lowerIsBetter}
                  prev={prev}
                  note={k.note}
                />
              );
            })}
          </div>

          {(data.errors.length > 0 ||
            !data.connected.gsc ||
            !data.connected.ga4) && (
            <ul className="space-y-1 text-sm text-amber-700">
              {!data.connected.gsc && (
                <li>
                  Search Console isn&apos;t set for this client in Settings, so
                  search figures are missing.
                </li>
              )}
              {!data.connected.ga4 && (
                <li>
                  GA4 isn&apos;t set for this client in Settings, so website
                  figures are missing.
                </li>
              )}
              {data.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}

          {chartValues && (
            <TrendChart
              title={`${chartLine.label} over time`}
              buckets={data.series.buckets}
              lines={[
                {
                  key: shownMetric,
                  label: chartLine.label,
                  color: chartLine.color,
                  values: chartValues,
                  bold: true,
                },
              ]}
              actions={
                <div className="flex gap-1 rounded-full border border-slate-200 p-0.5">
                  {CHART.filter((c) => data.series[c.key]).map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => setMetric(c.key)}
                      className={`rounded-full px-2.5 py-1 font-semibold ${shownMetric === c.key ? "bg-brand-olive text-white" : "text-slate-600 hover:bg-slate-100"}`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              }
            />
          )}

          <div className="grid gap-5 lg:grid-cols-2">
            {cur.terms.length > 0 && (
              <Card
                title="Top searches"
                note="The Google searches that brought the most clicks"
              >
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <th className="pb-2">Search</th>
                      <th className="pb-2 text-right">Clicks</th>
                      <th className="pb-2 text-right">Impr.</th>
                      <th className="pb-2 text-right">Pos.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cur.terms.map((t) => (
                      <tr key={t.q} className="border-t border-slate-100">
                        <td
                          className="max-w-[16rem] truncate py-2 pr-3 text-slate-800"
                          dir="auto"
                          title={t.q}
                        >
                          {t.q}
                        </td>
                        <td className="py-2 text-right tabular-nums text-slate-900">
                          {n(t.c)}
                        </td>
                        <td className="py-2 text-right tabular-nums text-slate-600">
                          {n(t.i)}
                        </td>
                        <td className="py-2 text-right tabular-nums text-slate-600">
                          {t.p.toFixed(1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
            {cur.pages.length > 0 && (
              <Card
                title="Top pages on Google"
                note="The pages that brought the most clicks from search"
              >
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <th className="pb-2">Page</th>
                      <th className="pb-2 text-right">Clicks</th>
                      <th className="pb-2 text-right">Impr.</th>
                      <th className="pb-2 text-right">Pos.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cur.pages.map((p) => (
                      <tr key={p.url} className="border-t border-slate-100">
                        <td className="max-w-[16rem] truncate py-2 pr-3">
                          <a
                            href={p.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-slate-800 hover:text-brand-olive hover:underline"
                            title={p.url}
                          >
                            {path(p.url)}
                          </a>
                        </td>
                        <td className="py-2 text-right tabular-nums text-slate-900">
                          {n(p.c)}
                        </td>
                        <td className="py-2 text-right tabular-nums text-slate-600">
                          {n(p.i)}
                        </td>
                        <td className="py-2 text-right tabular-nums text-slate-600">
                          {p.p != null ? p.p.toFixed(1) : "–"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
            {cur.traffic && (
              <Card
                title="Leads and website clicks"
                note={`Compared with the ${prev}`}
              >
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {[
                    {
                      key: "leads",
                      label: "Leads",
                      now: cur.traffic.leads,
                      before: old?.traffic?.leads,
                    },
                    ...CLICK_GROUPS.map((g) => ({
                      key: g.key,
                      label: g.label,
                      now: cur.traffic?.websiteClicks[g.key] ?? 0,
                      before: old?.traffic?.websiteClicks[g.key],
                    })),
                  ].map((x) => {
                    const diff = x.before != null ? x.now - x.before : null;
                    return (
                      <div
                        key={x.key}
                        className="rounded-xl border border-slate-200 p-3"
                      >
                        <p className="text-xs font-medium text-slate-500">
                          {x.label}
                        </p>
                        <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
                          {n(x.now)}
                        </p>
                        {diff !== null && diff !== 0 && (
                          <p
                            className={`text-[11px] font-semibold ${diff > 0 ? "text-green-600" : "text-rose-600"}`}
                          >
                            {diff > 0 ? "▲" : "▼"} {n(Math.abs(diff))}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}
            {cur.traffic?.channels && cur.traffic.channels.length > 0 && (
              <Card
                title="Where visitors came from"
                note="Website sessions by channel"
              >
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <th className="pb-2">Channel</th>
                      <th className="pb-2 text-right">Sessions</th>
                      <th className="pb-2 text-right">Engaged</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cur.traffic.channels.map((c) => (
                      <tr key={c.channel} className="border-t border-slate-100">
                        <td className="py-2 text-slate-800">{c.channel}</td>
                        <td className="py-2 text-right tabular-nums text-slate-900">
                          {n(c.sessions)}
                        </td>
                        <td className="py-2 text-right tabular-nums text-slate-600">
                          {c.engagementRate.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
            {(cur.aiPages.length > 0 ||
              (cur.aiReferrals?.sources.length ?? 0) > 0) && (
              <Card
                title="AI visibility"
                note="Pages shown in Google AI Overviews and AI Mode, and visits from AI assistants"
              >
                {cur.aiPages.length > 0 && (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <th className="pb-2">Page in Google AI</th>
                        <th className="pb-2 text-right">Impr.</th>
                        <th className="pb-2 text-right">Clicks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cur.aiPages.map((p) => (
                        <tr key={p.url} className="border-t border-slate-100">
                          <td className="max-w-[16rem] truncate py-2 pr-3">
                            <a
                              href={p.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-slate-800 hover:text-brand-olive hover:underline"
                              title={p.url}
                            >
                              {path(p.url)}
                            </a>
                          </td>
                          <td className="py-2 text-right tabular-nums text-slate-900">
                            {n(p.i)}
                          </td>
                          <td className="py-2 text-right tabular-nums text-slate-600">
                            {n(p.c)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {(cur.aiReferrals?.sources.length ?? 0) > 0 && (
                  <div className={cur.aiPages.length ? "mt-4" : ""}>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Visits from AI assistants
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {cur.aiReferrals!.sources.map((s) => (
                        <span
                          key={s.source}
                          className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-700"
                        >
                          {s.source}{" "}
                          <span className="font-semibold text-slate-900">
                            {n(s.sessions)}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </Card>
            )}
          </div>
          <p className="text-xs text-slate-500">
            Search Console figures run about two days behind, so Today and the
            last couple of days fill in later.
          </p>
        </div>
      ) : null}
    </div>
  );
}
