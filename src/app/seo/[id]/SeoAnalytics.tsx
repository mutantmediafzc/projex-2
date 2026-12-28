"use client";

import { useEffect, useMemo, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { formatDay } from "@/components/DateRangePicker";
import PeriodPicker, { lastDays } from "@/components/PeriodPicker";
import GscChart, { formatMetric, GSC_METRICS, type GscDay, type GscMetric } from "@/components/seo/GscChart";
import { countryName } from "@/lib/countryNames";
import { Kpi, TONES } from "@/app/social-media/[id]/report/[month]/SocialReportView";

type SearchBrief = {
  totals: { clicks: number; impressions: number; ctr: number; position: number };
  counts: { terms: number; top10: number; top3: number };
} | null;
type Clicks = { whatsapp?: number; email?: number; call?: number; address?: number; social?: number; unsorted?: number };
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
    aiReferrals: { total: number; sources: { source: string; sessions: number }[] } | null;
    terms: Term[];
    pages: PageRow[];
    aiPages: PageRow[];
    countries?: { country: string; c: number; i: number; p: number }[];
    devices?: { device: string; c: number; i: number; p: number }[];
    daily?: GscDay[];
  };
  previous: {
    search: SearchBrief;
    ai: { clicks: number; impressions: number } | null;
    traffic: Traffic;
    aiReferrals: { total: number } | null;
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
const totalClicks = (c?: Clicks | null) => (c ? CLICK_GROUPS.reduce((s, g) => s + (c[g.key] ?? 0), 0) + (c.unsorted ?? 0) : undefined);
const n = (v: number | undefined | null) => (v == null ? "–" : Math.round(v).toLocaleString("en-GB"));
const path = (url: string) => {
  try {
    return decodeURIComponent(new URL(url).pathname) || "/";
  } catch {
    return url;
  }
};

function Card({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      {note && <p className="mt-0.5 text-xs text-slate-500">{note}</p>}
      <div className="mt-4">{children}</div>
    </div>
  );
}

// ── Search Console table ────────────────────────────────────────────────────

type TableRow = { key: string; label: string; href?: string; sort?: string; c: number; i: number; ctr: number; p: number };
type Tab = "queries" | "pages" | "countries" | "devices" | "dates";
const TABS: { key: Tab; label: string; column: string }[] = [
  { key: "queries", label: "Queries", column: "Top queries" },
  { key: "pages", label: "Pages", column: "Top pages" },
  { key: "countries", label: "Countries", column: "Country" },
  { key: "devices", label: "Devices", column: "Device" },
  { key: "dates", label: "Dates", column: "Date" },
];
const ctrOf = (c: number, i: number) => (i ? (c / i) * 100 : 0);
const DEVICE: Record<string, string> = { DESKTOP: "Desktop", MOBILE: "Mobile", TABLET: "Tablet" };

function GscTable({ cur, active }: { cur: Result["current"]; active: GscMetric[] }) {
  const [tab, setTab] = useState<Tab>("queries");
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<{ key: GscMetric | "label"; desc: boolean }>({ key: "c", desc: true });
  const [perPage, setPerPage] = useState(10);
  const [page, setPage] = useState(0);

  const rows = useMemo<TableRow[]>(() => {
    if (tab === "queries") return cur.terms.map((t) => ({ key: t.q, label: t.q, c: t.c, i: t.i, ctr: ctrOf(t.c, t.i), p: t.p }));
    if (tab === "pages") return cur.pages.map((p) => ({ key: p.url, label: path(p.url), href: p.url, c: p.c, i: p.i, ctr: ctrOf(p.c, p.i), p: p.p ?? 0 }));
    if (tab === "countries") return (cur.countries ?? []).map((r) => ({ key: r.country, label: countryName(r.country), c: r.c, i: r.i, ctr: ctrOf(r.c, r.i), p: r.p }));
    if (tab === "devices") return (cur.devices ?? []).map((r) => ({ key: r.device, label: DEVICE[r.device] ?? r.device, c: r.c, i: r.i, ctr: ctrOf(r.c, r.i), p: r.p }));
    return (cur.daily ?? []).map((r) => ({ key: r.d, label: formatDay(r.d), sort: r.d, c: r.c, i: r.i, ctr: r.ctr, p: r.p }));
  }, [cur, tab]);

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = q ? rows.filter((r) => r.label.toLowerCase().includes(q) || r.key.toLowerCase().includes(q)) : rows;
    const key = sort.key;
    return [...list].sort((a, b) => {
      const diff = key === "label" ? (a.sort ?? a.label).localeCompare(b.sort ?? b.label) : a[key] - b[key];
      return sort.desc ? -diff : diff;
    });
  }, [rows, filter, sort]);

  const pages = Math.max(1, Math.ceil(shown.length / perPage));
  const at = Math.min(page, pages - 1);
  const slice = shown.slice(at * perPage, at * perPage + perPage);
  const columns = GSC_METRICS.filter((m) => active.includes(m.key));
  const tabInfo = TABS.find((t) => t.key === tab)!;

  function pick(next: Tab) {
    setTab(next);
    setFilter("");
    setPage(0);
    setSort(next === "dates" ? { key: "label", desc: true } : { key: "c", desc: true });
  }
  function sortBy(key: GscMetric | "label") {
    setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== "p" && key !== "label" }));
    setPage(0);
  }
  const arrow = (key: GscMetric | "label") => (sort.key === key ? (sort.desc ? " ↓" : " ↑") : "");

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-2">
        <div className="flex overflow-x-auto">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => pick(t.key)}
              className={`border-b-2 px-4 py-3 text-xs font-semibold uppercase tracking-wide transition-colors ${tab === t.key ? "border-[#4285F4] text-[#1a73e8]" : "border-transparent text-slate-500 hover:text-slate-800"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {(tab === "queries" || tab === "pages") && (
          <input
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setPage(0);
            }}
            placeholder={tab === "queries" ? "Filter queries" : "Filter pages"}
            className="mr-2 w-48 rounded-full border border-slate-200 px-3 py-1.5 text-xs text-slate-800 outline-none focus:border-[#4285F4]"
          />
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
              <th className="px-5 py-3">
                <button type="button" onClick={() => sortBy("label")} className="hover:text-slate-900">
                  {tabInfo.column}
                  {arrow("label")}
                </button>
              </th>
              {columns.map((m) => (
                <th key={m.key} className="px-5 py-3 text-right">
                  <button type="button" onClick={() => sortBy(m.key)} className="hover:text-slate-900">
                    {m.label}
                    {arrow(m.key)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slice.map((r) => (
              <tr key={r.key} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                <td className="max-w-[28rem] truncate px-5 py-2.5 text-slate-800" dir="auto" title={r.href ?? r.label}>
                  {r.href ? (
                    <a href={r.href} target="_blank" rel="noreferrer" className="hover:text-[#1a73e8] hover:underline">
                      {r.label}
                    </a>
                  ) : (
                    r.label
                  )}
                </td>
                {columns.map((m) => (
                  <td key={m.key} className="px-5 py-2.5 text-right tabular-nums text-slate-700">
                    {m.key === "ctr" ? `${r.ctr.toFixed(1)}%` : m.key === "p" ? r.p.toFixed(1) : n(r[m.key])}
                  </td>
                ))}
              </tr>
            ))}
            {!slice.length && (
              <tr>
                <td colSpan={columns.length + 1} className="px-5 py-10 text-center text-sm text-slate-500">
                  {filter ? "Nothing matches that filter." : "No data for this period."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-4 border-t border-slate-200 px-5 py-2.5 text-xs text-slate-600">
        <label className="flex items-center gap-2">
          Rows per page
          <select
            value={perPage}
            onChange={(e) => {
              setPerPage(Number(e.target.value));
              setPage(0);
            }}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1"
          >
            {[10, 25, 50, 100].map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <span className="tabular-nums">
          {shown.length ? `${at * perPage + 1}–${Math.min(shown.length, at * perPage + perPage)} of ${shown.length.toLocaleString("en-GB")}` : "0 of 0"}
        </span>
        <div className="flex gap-1">
          <button type="button" disabled={at === 0} onClick={() => setPage(at - 1)} className="rounded-full px-2 py-1 hover:bg-slate-100 disabled:opacity-30" aria-label="Previous page">
            ‹
          </button>
          <button type="button" disabled={at >= pages - 1} onClick={() => setPage(at + 1)} className="rounded-full px-2 py-1 hover:bg-slate-100 disabled:opacity-30" aria-label="Next page">
            ›
          </button>
        </div>
      </div>
    </div>
  );
}

/** Search Console's Performance report, live for any period, then the GA4 and AI figures Cream adds. */
export default function SeoAnalytics({ projectId }: { projectId: string }) {
  const [range, setRange] = useState(() => lastDays(28));
  const [data, setData] = useState<Result | null>(null);
  const [cache, setCache] = useState<Record<string, Result>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<GscMetric[]>(["c", "i"]);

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
        const res = await fetch(`/api/seo/${projectId}/analytics?from=${range.from}&to=${range.to}`, {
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
  const prev = days === 1 ? "the day before" : `previous ${days} days`;
  const cur = data?.current;
  const old = data?.previous;
  const totals = cur?.search?.totals;
  const before = old?.search?.totals;
  const tiles: { key: GscMetric; now?: number; was?: number }[] = [
    { key: "c", now: totals?.clicks, was: before?.clicks },
    { key: "i", now: totals?.impressions, was: before?.impressions },
    { key: "ctr", now: totals?.ctr, was: before?.ctr },
    { key: "p", now: totals?.position, was: before?.position },
  ];
  const toggle = (key: GscMetric) => setActive((list) => (list.includes(key) ? (list.length > 1 ? list.filter((k) => k !== key) : list) : [...list, key]));

  const extra =
    cur && old
      ? [
          { icon: "pages", label: "Different searches showing the site", now: cur.search?.counts.terms, before: old.search?.counts.terms },
          { icon: "visits", label: "Searches in the top 10", now: cur.search?.counts.top10, before: old.search?.counts.top10, note: cur.search ? `${n(cur.search.counts.top3)} in the top 3` : undefined },
          { icon: "eye", label: "Google AI Overviews impressions", now: cur.ai?.impressions, before: old.ai?.impressions },
          { icon: "users", label: "AI assistant visits", now: cur.aiReferrals?.total, before: old.aiReferrals?.total, note: "ChatGPT, Perplexity, Gemini, Copilot, Claude" },
          { icon: "users", label: "Website sessions", now: cur.traffic?.totals.sessions, before: old.traffic?.totals.sessions },
          { icon: "heart", label: "Engagement rate", now: cur.traffic?.totals.engagementRate, before: old.traffic?.totals.engagementRate, percent: true },
          { icon: "lead", label: "Leads", now: cur.traffic?.leads, before: old.traffic?.leads, note: "Form submissions and purchases" },
          { icon: "click", label: "Website clicks", now: totalClicks(cur.traffic?.websiteClicks), before: totalClicks(old.traffic?.websiteClicks), note: "WhatsApp, Emails, Calls, Address, Socials" },
        ]
      : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Performance on Search results</h2>
          <p className="text-sm text-slate-500">
            Live from Search Console · Search type: Web
            {data ? ` · ${data.from === data.to ? formatDay(data.from) : `${formatDay(data.from)} to ${formatDay(data.to)}`}` : ""}
          </p>
        </div>
        <PeriodPicker value={range} onChange={setRange} initial="28" />
      </div>

      {error && <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}

      {loading && !data ? (
        <div className="space-y-4">
          <div className="h-[380px] animate-pulse rounded-2xl bg-slate-100" />
          <div className="h-64 animate-pulse rounded-2xl bg-slate-100" />
        </div>
      ) : data && !data.connected.gsc && !data.connected.ga4 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Add this client&apos;s Search Console property and GA4 property in the Settings tab to see figures here.
        </div>
      ) : data && cur ? (
        <div className={`space-y-5 transition-opacity ${loading ? "opacity-50" : ""}`}>
          {(data.errors.length > 0 || !data.connected.gsc || !data.connected.ga4) && (
            <ul className="space-y-1 text-sm text-amber-700">
              {!data.connected.gsc && <li>Search Console isn&apos;t set for this client in Settings, so search figures are missing.</li>}
              {!data.connected.ga4 && <li>GA4 isn&apos;t set for this client in Settings, so website figures are missing.</li>}
              {data.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}

          {data.connected.gsc && (
            <>
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="grid grid-cols-2 lg:grid-cols-4">
                  {tiles.map((t) => {
                    const m = GSC_METRICS.find((x) => x.key === t.key)!;
                    const on = active.includes(t.key);
                    const diff = t.now != null && t.was != null ? t.now - t.was : null;
                    const good = diff !== null && (t.key === "p" ? diff < 0 : diff > 0);
                    return (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => toggle(t.key)}
                        aria-pressed={on}
                        className={`px-5 py-4 text-left transition-colors ${on ? "text-white" : "text-slate-700 hover:bg-slate-50"}`}
                        style={on ? { background: m.color } : undefined}
                      >
                        <span className="flex items-center gap-2 text-sm font-medium">
                          <span
                            className={`flex h-4 w-4 items-center justify-center rounded-[3px] border-2 text-[10px] leading-none ${on ? "border-white bg-white" : "border-slate-400"}`}
                            style={on ? { color: m.color } : undefined}
                          >
                            {on ? "✓" : ""}
                          </span>
                          {m.total}
                        </span>
                        <span className="mt-2 block text-3xl font-semibold tabular-nums">
                          {t.now == null ? "–" : t.key === "ctr" ? `${t.now.toFixed(1)}%` : t.key === "p" ? t.now.toFixed(1) : formatMetric(t.key, t.now)}
                        </span>
                        <span className={`mt-1 block text-xs ${on ? "text-white/85" : "text-slate-500"}`}>
                          {diff === null
                            ? " "
                            : Math.abs(diff) < 0.05
                              ? `Same as ${prev}`
                              : `${good ? "▲" : "▼"} ${t.key === "ctr" ? `${Math.abs(diff).toFixed(1)} pt` : t.key === "p" ? Math.abs(diff).toFixed(1) : n(Math.abs(diff))} vs ${prev}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="border-t border-slate-200 px-2 py-3 sm:px-4">
                  <GscChart days={cur.daily ?? []} active={active} />
                </div>
              </div>

              <GscTable cur={cur} active={active} />
            </>
          )}

          {extra.length > 0 && (
            <>
              <div className="pt-2">
                <h3 className="text-base font-semibold text-slate-900">Beyond Search Console</h3>
                <p className="text-sm text-slate-500">Rankings, AI visibility and what visitors did on the website, compared with the {prev}.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {extra.map((k, i) => {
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
                      prev={prev}
                      note={k.note}
                    />
                  );
                })}
              </div>
            </>
          )}

          <div className="grid gap-5 lg:grid-cols-2">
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
          <p className="text-xs text-slate-500">Search Console figures run about two days behind, so Today and the last couple of days fill in later.</p>
        </div>
      ) : null}
    </div>
  );
}
