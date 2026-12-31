"use client";

import { useEffect, useMemo, useState } from "react";
import { GSC_METRICS, formatMetric, type GscDay, type GscMetric } from "@/components/seo/GscChart";
import LineChart from "../LineChart";
import { countryName } from "@/lib/countryNames";
import { BarRows, Card, Empty, Head, Kpi, PERIODS, PeriodPills, Placeholder, dayLabel, lastDaysDubai, type PeriodId } from "../ui";

type Clicks = { whatsapp?: number; email?: number; call?: number; address?: number; social?: number; unsorted?: number };
type SearchBrief = { totals: { clicks: number; impressions: number; ctr: number; position: number }; counts: { terms: number; top10: number; top3: number } } | null;
type Traffic = { totals: { sessions: number; engagementRate: number; avgSeconds: number }; leads: number; websiteClicks: Clicks; channels?: { channel: string; sessions: number }[] } | null;
type Term = { q: string; c: number; i: number; p: number };
type PageRow = { url: string; c: number; i: number; p?: number };
type Live = {
  connected: { gsc: boolean; ga4: boolean };
  from: string;
  to: string;
  /** Search Console's last day with figures and its comparison length (Google reports 2 to 3 days late). */
  searchTo?: string;
  searchDays?: number;
  current: {
    search: SearchBrief;
    ai: { clicks: number; impressions: number } | null;
    traffic: Traffic;
    aiReferrals: { total: number; sources: { source: string; sessions: number }[] } | null;
    terms: Term[];
    pages: PageRow[];
    aiPages: PageRow[];
    aiDevices?: { device: string; c: number; i: number }[];
    aiCountries?: { country: string; c: number; i: number }[];
    aiDaily?: GscDay[];
    aiStyle?: Term[];
    countries?: { country: string; c: number; i: number; p: number }[];
    devices?: { device: string; c: number; i: number; p: number }[];
    daily?: GscDay[];
  };
  previous: { search: SearchBrief; ai: { clicks: number; impressions: number } | null; traffic: Traffic; aiReferrals: { total: number } | null; terms?: Term[]; pages?: PageRow[] };
};

const CLICK_GROUPS: { key: keyof Clicks; label: string }[] = [
  { key: "whatsapp", label: "WhatsApp" },
  { key: "email", label: "Emails" },
  { key: "call", label: "Calls" },
  { key: "address", label: "Address" },
  { key: "social", label: "Socials" },
];
const totalClicks = (c?: Clicks | null) => (c ? CLICK_GROUPS.reduce((s, g) => s + (c[g.key] ?? 0), 0) + (c.unsorted ?? 0) : undefined);
const n = (v: number | undefined | null) => (v == null ? "–" : Math.round(v).toLocaleString("en-GB"));
const ctrOf = (c: number, i: number) => (i ? (c / i) * 100 : 0);
// The portal's colours for each figure: the tile when it's switched on, and its line on the chart.
const TONE: Record<GscMetric, { bg: string; text: "light" | "dark"; line: string }> = {
  c: { bg: "#141413", text: "light", line: "#141413" },
  i: { bg: "var(--g-d4f26a)", text: "dark", line: "var(--g-8db33a)" },
  ctr: { bg: "#6B6A65", text: "light", line: "#8F8D87" },
  p: { bg: "#D9D7D0", text: "dark", line: "#B8B5AD" },
};
const shortDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const DEVICE: Record<string, string> = { DESKTOP: "Desktop", MOBILE: "Mobile", TABLET: "Tablet" };
const path = (url: string) => {
  try {
    return decodeURIComponent(new URL(url).pathname) || "/";
  } catch {
    return url;
  }
};

function useLive(shareToken: string, period: PeriodId) {
  const days = PERIODS.find((p) => p.id === period)!.days;
  const key = `${shareToken}:${period}`;
  const [cache, setCache] = useState<Record<string, { data: Live | null; error: string | null }>>({});
  useEffect(() => {
    if (cache[key]) return;
    let alive = true;
    const { from, to } = lastDaysDubai(days);
    fetch(`/api/share/calendar/${encodeURIComponent(shareToken)}/analytics?from=${from}&to=${to}`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .then(({ ok, body }) => alive && setCache((c) => ({ ...c, [key]: { data: ok ? (body as Live) : null, error: ok ? null : ((body as { error?: string }).error ?? "Couldn't load the figures.") } })))
      .catch(() => alive && setCache((c) => ({ ...c, [key]: { data: null, error: "Couldn't load the figures." } })));
    return () => {
      alive = false;
    };
    // The cache is read, not watched: a new period is what triggers a load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, shareToken, days]);
  return cache[key] ?? null;
}

/** SEO & GEO Analytics, live from Search Console and Google Analytics for the chosen period. */
export default function LiveAnalytics({ shareToken }: { shareToken: string }) {
  const [period, setPeriod] = useState<PeriodId>("30");
  const state = useLive(shareToken, period);
  const [aiActive, setAiActive] = useState<GscMetric[]>(["c", "i"]);
  const [active, setActive] = useState<GscMetric[]>(["c", "i"]);
  const days = PERIODS.find((p) => p.id === period)!.days;
  const prev = days === 1 ? "the day before" : `previous ${PERIODS.find((p) => p.id === period)!.label}`;
  const toggle = (set: React.Dispatch<React.SetStateAction<GscMetric[]>>) => (k: GscMetric) => set((list) => (list.includes(k) ? (list.length > 1 ? list.filter((x) => x !== k) : list) : [...list, k]));

  const data = state?.data;
  const cur = data?.current;
  const old = data?.previous;
  // Search Console compares like for like: only the days Google has reported so far, against as many days before.
  const searchDays = data?.searchDays && data.searchDays < days ? data.searchDays : days;
  const searchPrev = searchDays === days ? prev : searchDays === 1 ? "the day before" : `previous ${searchDays} days`;

  return (
    <div className="space-y-4 md:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PeriodPills value={period} onChange={setPeriod} />
        {data && <p className="text-[13px] text-[#8F8D87]">{data.from === data.to ? dayLabel(data.from) : `${dayLabel(data.from)} to ${dayLabel(data.to)}`}, compared with the {prev}</p>}
      </div>
      {!state ? (
        <Placeholder cards={4} />
      ) : state.error || !data || !cur ? (
        <Empty text={state.error ?? "Couldn't load the figures."} />
      ) : !data.connected.gsc && !data.connected.ga4 ? (
        <Empty text="Your figures will appear here once Search Console and Google Analytics are connected." />
      ) : (
        <>
          {data.connected.gsc && (
            <>
              <Section title="Google AI Overviews and AI Mode" sub="How often Google's AI answers showed and linked to the site" />
              <ToggleTiles
                tiles={[
                  { key: "c", label: "AI clicks", now: cur.ai?.clicks, was: old?.ai?.clicks },
                  { key: "i", label: "AI impressions", now: cur.ai?.impressions, was: old?.ai?.impressions },
                  { key: "ctr", label: "AI CTR", now: cur.ai?.impressions ? ctrOf(cur.ai.clicks, cur.ai.impressions) : undefined, was: old?.ai?.impressions ? ctrOf(old.ai.clicks, old.ai.impressions) : undefined },
                ]}
                extra={{ label: "AI assistant visits", now: cur.aiReferrals?.total, was: old?.aiReferrals?.total, note: "ChatGPT, Perplexity, Gemini, Copilot, Claude" }}
                active={aiActive}
                onToggle={toggle(setAiActive)}
                days={cur.aiDaily ?? []}
                prev={searchPrev}
              />
              <DataTable cur={cur} active={aiActive} source="ai" />
              {(cur.aiReferrals?.sources.length ?? 0) > 0 && (
                <div className="grid gap-4 lg:grid-cols-2 lg:gap-5">
                  <BarList title="Visits from AI assistants" head={["Assistant", "Sessions"]} rows={cur.aiReferrals!.sources.map((s) => ({ label: s.source, value: s.sessions }))} />
                </div>
              )}

              <Section title="Search results" sub="How the site showed and was clicked in Google Search" />
              <ToggleTiles
                tiles={[
                  { key: "c", now: cur.search?.totals.clicks, was: old?.search?.totals.clicks },
                  { key: "i", now: cur.search?.totals.impressions, was: old?.search?.totals.impressions },
                  { key: "ctr", now: cur.search?.totals.ctr, was: old?.search?.totals.ctr },
                  { key: "p", now: cur.search?.totals.position, was: old?.search?.totals.position },
                ]}
                active={active}
                onToggle={toggle(setActive)}
                days={cur.daily ?? []}
                prev={searchPrev}
              />
              <DataTable cur={cur} active={active} source="search" />
              <div className="grid grid-cols-2 gap-4 xl:grid-cols-3">
                <Kpi compact label="Different searches showing the site" tone="blue" now={cur.search?.counts.terms} before={old?.search?.counts.terms} prev={searchPrev} />
                <Kpi compact label="Searches in the top 10" tone="purple" now={cur.search?.counts.top10} before={old?.search?.counts.top10} prev={searchPrev} />
                <Kpi compact label="Searches in the top 3" tone="teal" now={cur.search?.counts.top3} before={undefined} note={`Of ${n(cur.search?.counts.top10)} in the top 10`} />
              </div>
              <Movers cur={cur} old={old} prev={searchPrev} />
            </>
          )}

          {cur.traffic && (
            <>
              <Section title="Website" sub="What visitors did on the site (Google Analytics)" />
              <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                <Kpi compact label="Website sessions" tone="blue" now={cur.traffic.totals.sessions} before={old?.traffic?.totals.sessions} prev={prev} />
                <Kpi
                  compact
                  label="Engagement rate"
                  tone="purple"
                  now={cur.traffic.totals.engagementRate}
                  before={old?.traffic?.totals.engagementRate}
                  shown={`${cur.traffic.totals.engagementRate.toFixed(1)}%`}
                  prev={prev}
                />
                <Kpi compact label="Leads" tone="teal" now={cur.traffic.leads} before={old?.traffic?.leads} prev={prev} />
                <Kpi compact label="Website clicks" tone="amber" now={totalClicks(cur.traffic.websiteClicks)} before={totalClicks(old?.traffic?.websiteClicks)} prev={prev} />
              </div>
              <div className="grid gap-4 lg:grid-cols-2 lg:gap-5">
                {(cur.traffic.channels?.length ?? 0) > 0 && <BarList title="Sessions by channel" head={["Channel", "Sessions"]} rows={cur.traffic.channels!.map((c) => ({ label: c.channel, value: c.sessions }))} />}
                <BarList
                  title="Leads and website clicks"
                  head={["Action", "Count"]}
                  rows={[{ label: "Leads", value: cur.traffic.leads }, ...CLICK_GROUPS.map((g) => ({ label: g.label, value: cur.traffic?.websiteClicks[g.key] ?? 0 }))]}
                />
              </div>
            </>
          )}
          <p className="text-[12px] text-[#8F8D87]">Search Console figures run about two days behind, so the last couple of days fill in later.</p>
        </>
      )}
    </div>
  );
}

function Section({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="pt-2">
      <h2 className="text-[22px] font-semibold tracking-[-0.03em] md:text-[26px]">{title}</h2>
      <p className="text-[14px] text-[#6B6A65]">{sub}</p>
    </div>
  );
}

type Tile = { key: GscMetric; label?: string; now?: number; was?: number };

/** The headline figures as tiles that switch their line on the chart, with the chart below. */
function ToggleTiles({ tiles, extra, active, onToggle, days, prev }: { tiles: Tile[]; extra?: { label: string; now?: number; was?: number; note: string }; active: GscMetric[]; onToggle: (k: GscMetric) => void; days: GscDay[]; prev: string }) {
  return (
    <section className="min-w-0 rounded-[24px] border border-[#ECEAE4] bg-white p-3 md:p-4">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {tiles.map((t, idx) => {
          const m = GSC_METRICS.find((x) => x.key === t.key)!;
          // The last box is always a plain white figure, not a chart line (unless a separate white box follows).
          const fixed = !extra && idx === tiles.length - 1;
          const on = !fixed && active.includes(t.key);
          const tone = TONE[t.key];
          const light = on && tone.text === "light";
          const diff = t.now != null && t.was != null ? t.now - t.was : null;
          const good = diff !== null && (t.key === "p" ? diff < 0 : diff > 0);
          return (
            <button
              key={t.key}
              type="button"
              onClick={fixed ? undefined : () => onToggle(t.key)}
              disabled={fixed}
              aria-pressed={fixed ? undefined : on}
              className={`rounded-[18px] px-4 py-3.5 text-left transition-colors ${light ? "text-white" : "text-[#111111]"} ${fixed ? "cursor-default border border-[#ECEAE4] bg-white" : on ? "" : "bg-[#F7F6F3] hover:bg-[#F1F0EC]"}`}
              style={on ? { background: tone.bg } : undefined}
            >
              <span className="flex items-center gap-2 text-[13px] font-medium">
                {!fixed && (
                <span className={`flex h-4 w-4 items-center justify-center rounded-[5px] border-2 text-[10px] leading-none ${on ? (light ? "border-white bg-white" : "border-[#111111] bg-[#111111]") : "border-[#B8B5AD]"}`} style={on ? { color: light ? tone.bg : "#FFFFFF" } : undefined}>
                    {on ? "✓" : ""}
                  </span>
                )}
                {t.label ?? m.total}
              </span>
              <span className="mt-2 block text-[28px] font-semibold leading-none tracking-[-0.035em]">
                {t.now == null ? "–" : t.key === "ctr" ? `${t.now.toFixed(1)}%` : t.key === "p" ? t.now.toFixed(1) : formatMetric(t.key, t.now)}
              </span>
              <span className={`mt-2 block text-[12px] ${light ? "text-white/75" : on ? "text-[#3A3A36]" : "text-[#8F8D87]"}`}>
                {diff === null
                  ? " "
                  : Math.abs(diff) < 0.05
                    ? `Same as ${prev}`
                    : `${good ? "▲" : "▼"} ${t.key === "ctr" ? `${Math.abs(diff).toFixed(1)} pt` : t.key === "p" ? Math.abs(diff).toFixed(1) : n(Math.abs(diff))} vs ${prev}`}
              </span>
            </button>
          );
        })}
        {extra && (
          <div className="rounded-[18px] border border-[#ECEAE4] px-4 py-3.5" title={extra.note}>
            <span className="text-[13px] font-medium">{extra.label}</span>
            <span className="mt-2 block text-[28px] font-semibold leading-none tracking-[-0.035em]">{n(extra.now)}</span>
            <span className="mt-2 block text-[12px] text-[#8F8D87]">
              {extra.now == null || extra.was == null ? extra.note : Math.abs(extra.now - extra.was) < 0.5 ? `Same as ${prev}` : `${extra.now > extra.was ? "▲" : "▼"} ${n(Math.abs(extra.now - extra.was))} vs ${prev}`}
            </span>
          </div>
        )}
      </div>
      <div className="mt-4 px-1">
        {days.length ? (
          <LineChart
            labels={[...days].sort((a, b) => a.d.localeCompare(b.d)).map((d) => shortDay(d.d))}
            tips={[...days].sort((a, b) => a.d.localeCompare(b.d)).map((d) => dayLabel(d.d))}
            ownScale
            series={GSC_METRICS.filter((m) => active.includes(m.key)).map((m) => ({
              key: m.key,
              label: m.label,
              color: TONE[m.key].line,
              invert: m.key === "p",
              format: (v: number) => formatMetric(m.key, v),
              values: [...days].sort((a, b) => a.d.localeCompare(b.d)).map((d) => (m.key === "p" && !d.p ? null : d[m.key])),
            }))}
          />
        ) : (
          <p className="rounded-2xl bg-[#F7F6F3] px-4 py-12 text-center text-[13px] text-[#8F8D87]">No Search Console figures for this period yet.</p>
        )}
      </div>
    </section>
  );
}

type Row = { key: string; label: string; href?: string; sort?: string; c: number; i: number; ctr: number; p: number };
type TableTab = "prompts" | "queries" | "pages" | "countries" | "devices" | "dates";
const TABLE_TABS: { key: TableTab; label: string; column: string }[] = [
  { key: "prompts", label: "AI-style searches", column: "Search" },
  { key: "queries", label: "Queries", column: "Search" },
  { key: "pages", label: "Pages", column: "Page" },
  { key: "countries", label: "Countries", column: "Country" },
  { key: "devices", label: "Devices", column: "Device" },
  { key: "dates", label: "Dates", column: "Date" },
];

/** Search Console's table: searches, pages, countries, devices and dates, with a filter, sorting and pages. */
function DataTable({ cur, active, source }: { cur: Live["current"]; active: GscMetric[]; source: "search" | "ai" }) {
  const [tab, setTab] = useState<TableTab>(source === "ai" ? "prompts" : "queries");
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<{ key: GscMetric | "label"; desc: boolean }>({ key: source === "ai" ? "i" : "c", desc: true });
  const [page, setPage] = useState(0);
  const perPage = 10;

  const rows = useMemo<Row[]>(() => {
    if (source === "ai") {
      if (tab === "prompts") return (cur.aiStyle ?? []).map((t) => ({ key: t.q, label: t.q, c: t.c, i: t.i, ctr: ctrOf(t.c, t.i), p: t.p }));
      if (tab === "devices") return (cur.aiDevices ?? []).map((r) => ({ key: r.device, label: DEVICE[r.device] ?? r.device, c: r.c, i: r.i, ctr: ctrOf(r.c, r.i), p: 0 }));
      if (tab === "pages") return cur.aiPages.map((p) => ({ key: p.url, label: path(p.url), href: p.url, c: p.c, i: p.i, ctr: ctrOf(p.c, p.i), p: p.p ?? 0 }));
      if (tab === "countries") return (cur.aiCountries ?? []).map((r) => ({ key: r.country, label: countryName(r.country), c: r.c, i: r.i, ctr: ctrOf(r.c, r.i), p: 0 }));
      return (cur.aiDaily ?? []).map((r) => ({ key: r.d, label: dayLabel(r.d), sort: r.d, c: r.c, i: r.i, ctr: r.ctr, p: r.p }));
    }
    if (tab === "queries") return cur.terms.map((t) => ({ key: t.q, label: t.q, c: t.c, i: t.i, ctr: ctrOf(t.c, t.i), p: t.p }));
    if (tab === "pages") return cur.pages.map((p) => ({ key: p.url, label: path(p.url), href: p.url, c: p.c, i: p.i, ctr: ctrOf(p.c, p.i), p: p.p ?? 0 }));
    if (tab === "countries") return (cur.countries ?? []).map((r) => ({ key: r.country, label: countryName(r.country), c: r.c, i: r.i, ctr: ctrOf(r.c, r.i), p: r.p }));
    if (tab === "devices") return (cur.devices ?? []).map((r) => ({ key: r.device, label: DEVICE[r.device] ?? r.device, c: r.c, i: r.i, ctr: ctrOf(r.c, r.i), p: r.p }));
    return (cur.daily ?? []).map((r) => ({ key: r.d, label: dayLabel(r.d), sort: r.d, c: r.c, i: r.i, ctr: r.ctr, p: r.p }));
  }, [cur, tab, source]);

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = q ? rows.filter((r) => r.label.toLowerCase().includes(q) || r.key.toLowerCase().includes(q)) : rows;
    return [...list].sort((a, b) => {
      const diff = sort.key === "label" ? (a.sort ?? a.label).localeCompare(b.sort ?? b.label) : a[sort.key] - b[sort.key];
      return sort.desc ? -diff : diff;
    });
  }, [rows, filter, sort]);

  const pages = Math.max(1, Math.ceil(shown.length / perPage));
  const at = Math.min(page, pages - 1);
  const slice = shown.slice(at * perPage, at * perPage + perPage);
  const columns = GSC_METRICS.filter((m) => (active.includes(m.key) || (tab === "prompts" && m.key === "i")) && !(source === "ai" && tab !== "prompts" && m.key === "p"));
  const promptTotals = tab === "prompts" ? { count: rows.length, i: rows.reduce((s, r) => s + r.i, 0), c: rows.reduce((s, r) => s + r.c, 0) } : null;

  function pick(next: TableTab) {
    setTab(next);
    setFilter("");
    setPage(0);
    setSort(next === "dates" ? { key: "label", desc: true } : { key: next === "prompts" ? "i" : "c", desc: true });
  }
  function sortBy(key: GscMetric | "label") {
    setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== "p" && key !== "label" }));
    setPage(0);
  }
  const arrow = (key: GscMetric | "label") => (sort.key === key ? (sort.desc ? " ↓" : " ↑") : "");

  return (
    <section className="min-w-0 rounded-[24px] border border-[#ECEAE4] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 md:px-6 md:pt-5">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
          {TABLE_TABS.filter((t) => (source === "search" ? t.key !== "prompts" : t.key !== "queries")).map((t) => (
            <button key={t.key} type="button" onClick={() => pick(t.key)} className={`h-9 shrink-0 rounded-full px-4 text-[13px] font-medium ${tab === t.key ? "bg-[color:var(--g-d4f26a)]" : "bg-[#F4F3EF] text-[#3A3A36] hover:bg-[#ECEAE4]"}`}>
              {t.label}
            </button>
          ))}
        </div>
        {(tab === "queries" || tab === "pages" || tab === "prompts") && (
          <input
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setPage(0);
            }}
            placeholder={tab === "pages" ? "Filter pages" : "Filter searches"}
            className="h-9 w-full rounded-full border border-[#ECEAE4] bg-white px-4 text-[13px] outline-none focus:border-[#111111] md:w-56"
          />
        )}
      </div>
      {promptTotals && (
        <p className="mx-4 mt-4 rounded-2xl bg-[#F7F6F3] px-4 py-3 text-[12px] leading-relaxed text-[#55544F] md:mx-6">
          <b className="font-semibold text-[#111111]">{promptTotals.count.toLocaleString("en-GB")} searches</b> · {n(promptTotals.i)} impressions · {n(promptTotals.c)} clicks. Long or question-style searches
          from Google Search, where AI Mode prompts are counted. Figures are Google&apos;s own; Google doesn&apos;t mark which ones were typed into AI Mode.
        </p>
      )}
      <div className="mt-2 overflow-x-auto px-4 md:px-6">
        <table className="w-full min-w-[480px] text-[14px]">
          <thead>
            <tr className="text-[11px] uppercase tracking-[0.12em] text-[#8F8D87]">
              <th className="py-3 text-left font-semibold">
                <button type="button" onClick={() => sortBy("label")} className="uppercase hover:text-[#111111]">
                  {TABLE_TABS.find((t) => t.key === tab)!.column}
                  {arrow("label")}
                </button>
              </th>
              {columns.map((m) => (
                <th key={m.key} className="py-3 pl-3 text-right font-semibold">
                  <button type="button" onClick={() => sortBy(m.key)} className="uppercase hover:text-[#111111]">
                    {m.label}
                    {arrow(m.key)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F0EC]">
            {slice.map((r) => (
              <tr key={r.key}>
                <td className="max-w-[28rem] truncate py-2.5 pr-4" dir="auto" title={r.href ?? r.label}>
                  {r.href ? (
                    <a href={r.href} target="_blank" rel="noreferrer" className="hover:underline">
                      {r.label}
                    </a>
                  ) : (
                    r.label
                  )}
                </td>
                {columns.map((m) => (
                  <td key={m.key} className="py-2.5 pl-3 text-right tabular-nums">
                    {m.key === "ctr" ? `${r.ctr.toFixed(1)}%` : m.key === "p" ? (r.p ? r.p.toFixed(1) : "–") : n(r[m.key])}
                  </td>
                ))}
              </tr>
            ))}
            {!slice.length && (
              <tr>
                <td colSpan={columns.length + 1} className="py-10 text-center text-[13px] text-[#8F8D87]">
                  {filter ? "Nothing matches that filter." : "No data for this period."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-end gap-3 px-4 py-3 text-[12px] text-[#6B6A65] md:px-6">
        <span className="tabular-nums">{shown.length ? `${at * perPage + 1}–${Math.min(shown.length, at * perPage + perPage)} of ${shown.length.toLocaleString("en-GB")}` : "0 of 0"}</span>
        <button type="button" disabled={at === 0} onClick={() => setPage(at - 1)} className="flex h-8 w-8 items-center justify-center rounded-full border border-[#ECEAE4] hover:bg-[#F7F6F3] disabled:opacity-30" aria-label="Previous page">
          ‹
        </button>
        <button type="button" disabled={at >= pages - 1} onClick={() => setPage(at + 1)} className="flex h-8 w-8 items-center justify-center rounded-full border border-[#ECEAE4] hover:bg-[#F7F6F3] disabled:opacity-30" aria-label="Next page">
          ›
        </button>
      </div>
    </section>
  );
}

function BarList({ title, head, rows }: { title: string; head: [string, string]; rows: { label: string; value: number }[] }) {
  return (
    <Card>
      <Head title={title} />
      <BarRows head={head} rows={rows.slice(0, 8)} />
    </Card>
  );
}

function MoverList({ title, rows, tone, prev }: { title: string; rows: { label: string; href?: string; now: number; was: number }[]; tone: "up" | "down"; prev: string }) {
  return (
    <Card>
      <Head title={title} sub={`Clicks, compared with the ${prev}`} />
      {!rows.length ? (
        <p className="rounded-2xl bg-[#F7F6F3] px-4 py-6 text-center text-[13px] text-[#8F8D87]">Nothing moved this way.</p>
      ) : (
        <ul className="divide-y divide-[#F1F0EC]">
          {rows.map((r) => (
            <li key={r.label} className="flex items-center justify-between gap-3 py-2.5 text-[14px]">
              {r.href ? (
                <a href={r.href} target="_blank" rel="noreferrer" className="truncate hover:underline" dir="auto">
                  {r.label}
                </a>
              ) : (
                <span className="truncate" dir="auto">
                  {r.label}
                </span>
              )}
              <span className={`shrink-0 font-semibold tabular-nums ${tone === "up" ? "text-[color:var(--g-8db33a)]" : "text-[#B3261E]"}`}>
                {tone === "up" ? "▲" : "▼"} {n(Math.abs(r.now - r.was))}{" "}
                <span className="font-normal text-[#8F8D87]">
                  ({n(r.was)} → {n(r.now)})
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** What moved: searches and pages trending up and down, and searches that are new this period. */
function Movers({ cur, old, prev }: { cur: Live["current"]; old?: Live["previous"]; prev: string }) {
  const before = new Map((old?.terms ?? []).map((t) => [t.q, t]));
  const pagesBefore = new Map((old?.pages ?? []).map((p) => [p.url, p]));
  const queries = cur.terms.map((t) => ({ label: t.q, now: t.c, was: before.get(t.q)?.c ?? 0 })).filter((t) => t.now !== t.was);
  const pages = cur.pages.map((p) => ({ label: path(p.url), href: p.url, now: p.c, was: pagesBefore.get(p.url)?.c ?? 0 })).filter((p) => p.now !== p.was);
  const up = <T extends { now: number; was: number }>(list: T[]) => [...list].sort((a, b) => b.now - b.was - (a.now - a.was)).filter((x) => x.now > x.was).slice(0, 8);
  const down = <T extends { now: number; was: number }>(list: T[]) => [...list].sort((a, b) => a.now - a.was - (b.now - b.was)).filter((x) => x.now < x.was).slice(0, 8);
  const fresh = old?.terms?.length ? cur.terms.filter((t) => !before.has(t.q)).sort((a, b) => b.i - a.i).slice(0, 8) : [];
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-5">
        <MoverList title="Searches trending up" rows={up(queries)} tone="up" prev={prev} />
        <MoverList title="Searches trending down" rows={down(queries)} tone="down" prev={prev} />
        <MoverList title="Pages trending up" rows={up(pages)} tone="up" prev={prev} />
        <MoverList title="Pages trending down" rows={down(pages)} tone="down" prev={prev} />
      </div>
      {fresh.length > 0 && (
        <Card>
          <Head title="New searches" sub={`Searches that showed the site this period but not in the ${prev}`} />
          <ul className="divide-y divide-[#F1F0EC]">
            {fresh.map((t) => (
              <li key={t.q} className="flex justify-between gap-3 py-2.5 text-[14px]">
                <span className="truncate" dir="auto">
                  {t.q}
                </span>
                <span className="shrink-0 tabular-nums text-[#6B6A65]">
                  {n(t.i)} impressions · {n(t.c)} clicks
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
