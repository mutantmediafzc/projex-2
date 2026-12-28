"use client";

import { useEffect, useMemo, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { formatDay } from "@/components/DateRangePicker";
import PeriodPicker, { lastDays } from "@/components/PeriodPicker";
import GscChart, { formatMetric, GSC_METRICS, type GscDay, type GscMetric } from "@/components/seo/GscChart";
import { countryName } from "@/lib/countryNames";
import { HttpsReport, PagesReport, Panel, SitemapsReport, UrlInspection, useHttps, useSitemaps, useVitals, vitalsStatus, VitalsReport } from "./SearchConsoleReports";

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
    aiQueries?: Term[];
    aiCountries?: { country: string; c: number; i: number }[];
    aiDaily?: GscDay[];
    countries?: { country: string; c: number; i: number; p: number }[];
    devices?: { device: string; c: number; i: number; p: number }[];
    daily?: GscDay[];
  };
  previous: {
    search: SearchBrief;
    ai: { clicks: number; impressions: number } | null;
    traffic: Traffic;
    aiReferrals: { total: number } | null;
    terms?: Term[];
    pages?: PageRow[];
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

type Metric = { label: string; now?: number; before?: number; percent?: boolean; note?: string };

/** Google Analytics style: plain figures in a row, each with its change underneath. */
function MetricRow({ title, items, prev }: { title: string; items: Metric[]; prev: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      <div className="mt-4 grid grid-cols-2 gap-y-5 sm:grid-cols-4 sm:divide-x sm:divide-slate-100">
        {items.map((m) => {
          const diff = m.now != null && m.before != null ? m.now - m.before : null;
          const pct = diff !== null && m.before ? (diff / Math.abs(m.before)) * 100 : null;
          return (
            <div key={m.label} className="pr-3 sm:px-4 sm:first:pl-0" title={m.note}>
              <p className="text-xs text-slate-500">{m.label}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{m.now == null ? "–" : m.percent ? `${m.now.toFixed(1)}%` : n(m.now)}</p>
              {diff !== null && Math.abs(diff) >= 0.05 ? (
                <p className={`mt-0.5 text-xs font-medium ${diff > 0 ? "text-green-700" : "text-rose-600"}`} title={`vs ${prev}`}>
                  {diff > 0 ? "↑" : "↓"} {m.percent ? `${Math.abs(diff).toFixed(1)} pt` : pct !== null ? `${Math.abs(pct).toFixed(0)}%` : n(Math.abs(diff))}
                </p>
              ) : (
                <p className="mt-0.5 text-xs text-slate-400">{diff === null ? " " : "No change"}</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Google Analytics style list: label and value, with a thin bar under each row. */
function BarList({ title, head, rows }: { title: string; head: [string, string]; rows: { label: string; value: number; href?: string }[] }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      <div className="mt-3 flex justify-between border-b border-slate-200 pb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        <span>{head[0]}</span>
        <span>{head[1]}</span>
      </div>
      <ul>
        {rows.slice(0, 8).map((r) => (
          <li key={r.label} className="border-b border-slate-100 py-2 last:border-0">
            <div className="flex items-center justify-between gap-3 text-sm">
              {r.href ? (
                <a href={r.href} target="_blank" rel="noreferrer" className="truncate text-slate-800 hover:text-[#1a73e8] hover:underline" title={r.href}>
                  {r.label}
                </a>
              ) : (
                <span className="truncate text-slate-800">{r.label}</span>
              )}
              <span className="shrink-0 tabular-nums text-slate-900">{n(r.value)}</span>
            </div>
            <div className="mt-1.5 h-[3px] rounded-full bg-[#1a73e8]" style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} />
          </li>
        ))}
      </ul>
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

function GscTable({ cur, active, source = "search" }: { cur: Result["current"]; active: GscMetric[]; source?: "search" | "ai" }) {
  const [tab, setTab] = useState<Tab>("queries");
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<{ key: GscMetric | "label"; desc: boolean }>({ key: "c", desc: true });
  const [perPage, setPerPage] = useState(10);
  const [page, setPage] = useState(0);

  const rows = useMemo<TableRow[]>(() => {
    if (source === "ai") {
      if (tab === "queries") return (cur.aiQueries ?? []).map((t) => ({ key: t.q, label: t.q, c: t.c, i: t.i, ctr: ctrOf(t.c, t.i), p: t.p }));
      if (tab === "pages") return cur.aiPages.map((p) => ({ key: p.url, label: path(p.url), href: p.url, c: p.c, i: p.i, ctr: ctrOf(p.c, p.i), p: p.p ?? 0 }));
      if (tab === "countries") return (cur.aiCountries ?? []).map((r) => ({ key: r.country, label: countryName(r.country), c: r.c, i: r.i, ctr: ctrOf(r.c, r.i), p: 0 }));
      return (cur.aiDaily ?? []).map((r) => ({ key: r.d, label: formatDay(r.d), sort: r.d, c: r.c, i: r.i, ctr: r.ctr, p: r.p }));
    }
    if (tab === "queries") return cur.terms.map((t) => ({ key: t.q, label: t.q, c: t.c, i: t.i, ctr: ctrOf(t.c, t.i), p: t.p }));
    if (tab === "pages") return cur.pages.map((p) => ({ key: p.url, label: path(p.url), href: p.url, c: p.c, i: p.i, ctr: ctrOf(p.c, p.i), p: p.p ?? 0 }));
    if (tab === "countries") return (cur.countries ?? []).map((r) => ({ key: r.country, label: countryName(r.country), c: r.c, i: r.i, ctr: ctrOf(r.c, r.i), p: r.p }));
    if (tab === "devices") return (cur.devices ?? []).map((r) => ({ key: r.device, label: DEVICE[r.device] ?? r.device, c: r.c, i: r.i, ctr: ctrOf(r.c, r.i), p: r.p }));
    return (cur.daily ?? []).map((r) => ({ key: r.d, label: formatDay(r.d), sort: r.d, c: r.c, i: r.i, ctr: r.ctr, p: r.p }));
  }, [cur, tab, source]);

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
          {TABS.filter((t) => source === "search" || t.key !== "devices").map((t) => (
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
                    {m.key === "ctr" ? `${r.ctr.toFixed(1)}%` : m.key === "p" ? (r.p ? r.p.toFixed(1) : "–") : n(r[m.key])}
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

// ── Search Console style block: metric tiles that toggle the chart lines ─────

type Tile = { key: GscMetric; label?: string; now?: number; was?: number };

function MetricTiles({ tiles, active, onToggle, days, prev, extra }: { tiles: Tile[]; active: GscMetric[]; onToggle: (k: GscMetric) => void; days: GscDay[]; prev: string; extra?: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className={`grid grid-cols-2 ${extra ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
        {tiles.map((t) => {
          const m = GSC_METRICS.find((x) => x.key === t.key)!;
          const on = active.includes(t.key);
          const diff = t.now != null && t.was != null ? t.now - t.was : null;
          const good = diff !== null && (t.key === "p" ? diff < 0 : diff > 0);
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => onToggle(t.key)}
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
                {t.label ?? m.total}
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
        {extra}
      </div>
      <div className="border-t border-slate-200 px-2 py-3 sm:px-4">
        <GscChart days={days} active={active} />
      </div>
    </div>
  );
}

/** A tile that isn't a chart line (from GA4), styled like the others. */
function StaticTile({ label, now, was, prev, note }: { label: string; now?: number; was?: number; prev: string; note?: string }) {
  const diff = now != null && was != null ? now - was : null;
  return (
    <div className="border-l border-slate-100 px-5 py-4 text-slate-700" title={note}>
      <span className="text-sm font-medium">{label}</span>
      <span className="mt-2 block text-3xl font-semibold tabular-nums">{n(now)}</span>
      <span className="mt-1 block text-xs text-slate-500">
        {diff === null ? note ?? " " : Math.abs(diff) < 0.5 ? `Same as ${prev}` : `${diff > 0 ? "▲" : "▼"} ${n(Math.abs(diff))} vs ${prev}`}
      </span>
    </div>
  );
}

const SectionHeading = ({ title, note }: { title: string; note: string }) => (
  <div className="pt-2">
    <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
    <p className="text-sm text-slate-500">{note}</p>
  </div>
);

// ── Sections (Search Console's own menu) ───────────────────────────────────

type Section = "overview" | "insights" | "performance" | "inspection" | "pages" | "sitemaps" | "vitals" | "https";
const SECTIONS: { key: Section; label: string; group?: string; title: string; note: string; icon: string }[] = [
  { key: "overview", label: "Overview", title: "Overview", note: "Search performance, indexing and experience at a glance", icon: "M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z" },
  { key: "insights", label: "Insights", title: "Insights", note: "Searches and pages that moved between the two periods", icon: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.9V16h5v-.2c0-.8.4-1.5 1-1.9A6 6 0 0 0 12 3z" },
  { key: "performance", label: "Performance", title: "Performance", note: "Google AI Overviews, Search results and the website, live", icon: "M3 17l6-6 4 4 8-8M14 7h7v7" },
  { key: "inspection", label: "URL inspection", title: "URL inspection", note: "What Google's index knows about one page", icon: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5" },
  { key: "pages", label: "Pages", group: "Indexing", title: "Page indexing", note: "Which pages Google has indexed, and why the others aren't", icon: "M7 3h7l5 5v13H7zM14 3v5h5" },
  { key: "sitemaps", label: "Sitemaps", group: "Indexing", title: "Sitemaps", note: "Sitemaps submitted in Search Console", icon: "M4 4h6v6H4zM14 14h6v6h-6zM7 10v4h10" },
  { key: "vitals", label: "Core Web Vitals", group: "Experience", title: "Core Web Vitals", note: "Loading, responsiveness and stability for real Chrome users", icon: "M12 21a9 9 0 1 1 9-9M12 12l4-4" },
  { key: "https", label: "HTTPS", group: "Experience", title: "HTTPS", note: "Whether every page is served securely", icon: "M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4" },
];

function SectionNav({ value, onChange }: { value: Section; onChange: (s: Section) => void }) {
  return (
    <nav className="flex gap-1 overflow-x-auto lg:sticky lg:top-4 lg:flex-col lg:self-start lg:overflow-visible">
      {SECTIONS.map((s, index) => {
        const heading = s.group !== SECTIONS[index - 1]?.group ? s.group : undefined;
        return (
          <div key={s.key} className="contents lg:block">
            {heading && <p className="hidden px-3 pb-1 pt-4 text-xs font-semibold text-slate-500 lg:block">{heading}</p>}
            <button
              type="button"
              onClick={() => onChange(s.key)}
              className={`flex shrink-0 items-center gap-3 rounded-full px-3 py-2 text-sm transition-colors lg:w-full ${value === s.key ? "bg-[#c2e7ff] font-semibold text-slate-900" : "text-slate-700 hover:bg-slate-100"}`}
            >
              <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d={s.icon} />
              </svg>
              {s.label}
            </button>
          </div>
        );
      })}
    </nav>
  );
}

// ── Overview ─────────────────────────────────────────────────────────────────

function Overview({
  projectId,
  cur,
  totals,
  before,
  prev,
  go,
}: {
  projectId: string;
  cur: Result["current"];
  totals?: { clicks: number; impressions: number; ctr: number; position: number };
  before?: { clicks: number; impressions: number; ctr: number; position: number };
  prev: string;
  go: (s: Section) => void;
}) {
  const sitemaps = useSitemaps(projectId);
  const vitals = useVitals(projectId);
  const https = useHttps(projectId);
  const discovered = (sitemaps.data?.sitemaps ?? []).filter((s) => !s.isSitemapsIndex).reduce((sum, s) => sum + s.submitted, 0);
  const sitemapIssues = (sitemaps.data?.sitemaps ?? []).filter((s) => s.errors || s.warnings).length;
  const label = { good: "Good", warn: "Needs improvement", bad: "Poor", neutral: "No data" } as const;
  const tone = { good: "text-green-700", warn: "text-amber-600", bad: "text-rose-600", neutral: "text-slate-400" } as const;
  const change = (now?: number, was?: number) =>
    now != null && was != null && Math.abs(now - was) >= 0.5 ? `${now > was ? "▲" : "▼"} ${n(Math.abs(now - was))} vs ${prev}` : "";
  const link = (s: Section, text: string) => (
    <button type="button" onClick={() => go(s)} className="text-xs font-semibold text-[#1a73e8] hover:underline">
      {text}
    </button>
  );
  const vStatus = (key: "phone" | "desktop") => (vitals.data?.missingKey ? "neutral" : vitalsStatus(vitals.data?.[key] ?? undefined));

  return (
    <div className="space-y-5">
      <Panel title="Performance" note="Clicks from Google Search" action={link("performance", "Full report")}>
        <div className="mb-3 flex flex-wrap gap-8">
          <div>
            <p className="text-xs text-slate-500">Total clicks</p>
            <p className="text-2xl font-semibold tabular-nums text-[#1a73e8]">{n(totals?.clicks)}</p>
            <p className="text-xs text-slate-500">{change(totals?.clicks, before?.clicks)}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Total impressions</p>
            <p className="text-2xl font-semibold tabular-nums text-[#5E35B1]">{n(totals?.impressions)}</p>
            <p className="text-xs text-slate-500">{change(totals?.impressions, before?.impressions)}</p>
          </div>
        </div>
        <GscChart days={cur.daily ?? []} active={["c"]} />
      </Panel>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Indexing" note="Page indexing and sitemaps" action={link("pages", "Check page indexing")}>
          {sitemaps.error ? (
            <p className="text-sm text-rose-700">{sitemaps.error}</p>
          ) : !sitemaps.data ? (
            <p className="text-sm text-slate-500">Reading sitemaps…</p>
          ) : (
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-500">Pages in submitted sitemaps</dt>
                <dd className="font-semibold tabular-nums text-slate-900">{n(discovered)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Sitemaps</dt>
                <dd className="font-semibold tabular-nums text-slate-900">{n(sitemaps.data.sitemaps.length)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Sitemaps with errors or warnings</dt>
                <dd className={`font-semibold tabular-nums ${sitemapIssues ? "text-rose-600" : "text-green-700"}`}>{n(sitemapIssues)}</dd>
              </div>
              <div className="pt-1">{link("sitemaps", "Open Sitemaps")}</div>
            </dl>
          )}
        </Panel>
        <Panel title="Experience" note="Core Web Vitals and HTTPS" action={link("vitals", "Open Core Web Vitals")}>
          <dl className="space-y-3 text-sm">
            {(["phone", "desktop"] as const).map((k) => (
              <div key={k} className="flex justify-between">
                <dt className="text-slate-500">{k === "phone" ? "Mobile" : "Desktop"}</dt>
                <dd className={`font-semibold ${tone[vStatus(k)]}`}>
                  {vitals.data ? (vitals.data.missingKey ? "Needs a CrUX API key" : label[vStatus(k)]) : vitals.error ? "Unavailable" : "Reading…"}
                </dd>
              </div>
            ))}
            <div className="flex justify-between">
              <dt className="text-slate-500">HTTPS</dt>
              <dd className={`font-semibold ${https.data ? (https.data.httpUrls.length === 0 && https.data.httpRedirects ? "text-green-700" : "text-rose-600") : "text-slate-400"}`}>
                {https.data ? `${n(https.data.httpsUrls)} of ${n(https.data.inSitemaps)} pages on HTTPS` : https.error ? "Unavailable" : "Checking…"}
              </dd>
            </div>
            <div className="pt-1">{link("https", "Open HTTPS")}</div>
          </dl>
        </Panel>
      </div>
    </div>
  );
}

// ── Insights: what moved ─────────────────────────────────────────────────────

function MoverList({ title, rows, tone, prev }: { title: string; rows: { label: string; href?: string; now: number; was: number }[]; tone: "up" | "down"; prev: string }) {
  return (
    <Panel title={title} note={`Clicks, compared with the ${prev}`}>
      {!rows.length ? (
        <p className="text-sm text-slate-500">Nothing moved this way.</p>
      ) : (
        <ul className="divide-y divide-slate-100 text-sm">
          {rows.map((r) => (
            <li key={r.label} className="flex items-center justify-between gap-3 py-2">
              {r.href ? (
                <a href={r.href} target="_blank" rel="noreferrer" className="truncate text-slate-800 hover:text-[#1a73e8] hover:underline" dir="auto">
                  {r.label}
                </a>
              ) : (
                <span className="truncate text-slate-800" dir="auto">
                  {r.label}
                </span>
              )}
              <span className={`shrink-0 tabular-nums font-semibold ${tone === "up" ? "text-green-700" : "text-rose-600"}`}>
                {tone === "up" ? "↑" : "↓"} {n(Math.abs(r.now - r.was))} <span className="font-normal text-slate-400">({n(r.was)} → {n(r.now)})</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Movers({ cur, old, prev }: { cur: Result["current"]; old?: Result["previous"]; prev: string }) {
  const before = new Map((old?.terms ?? []).map((t) => [t.q, t]));
  const pagesBefore = new Map((old?.pages ?? []).map((p) => [p.url, p]));
  const queries = cur.terms
    .map((t) => ({ label: t.q, now: t.c, was: before.get(t.q)?.c ?? 0, isNew: !before.has(t.q), i: t.i }))
    .filter((t) => t.now !== t.was);
  const pages = cur.pages
    .map((p) => ({ label: path(p.url), href: p.url, now: p.c, was: pagesBefore.get(p.url)?.c ?? 0, isNew: !pagesBefore.has(p.url), i: p.i }))
    .filter((p) => p.now !== p.was);
  const up = (list: typeof queries) => [...list].sort((a, b) => b.now - b.was - (a.now - a.was)).filter((x) => x.now > x.was).slice(0, 8);
  const down = (list: typeof queries) => [...list].sort((a, b) => a.now - a.was - (b.now - b.was)).filter((x) => x.now < x.was).slice(0, 8);
  const fresh = cur.terms.filter((t) => !before.has(t.q) && old?.terms?.length).sort((a, b) => b.i - a.i).slice(0, 8);

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <MoverList title="Searches trending up" rows={up(queries)} tone="up" prev={prev} />
        <MoverList title="Searches trending down" rows={down(queries)} tone="down" prev={prev} />
        <MoverList title="Pages trending up" rows={up(pages)} tone="up" prev={prev} />
        <MoverList title="Pages trending down" rows={down(pages)} tone="down" prev={prev} />
      </div>
      {fresh.length > 0 && (
        <Panel title="New searches" note={`Searches that showed the site this period but not in the ${prev}`}>
          <ul className="divide-y divide-slate-100 text-sm">
            {fresh.map((t) => (
              <li key={t.q} className="flex justify-between gap-3 py-2">
                <span className="truncate text-slate-800" dir="auto">
                  {t.q}
                </span>
                <span className="shrink-0 tabular-nums text-slate-600">
                  {n(t.i)} impressions · {n(t.c)} clicks
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

/** Search Console's Performance report, live for any period, then the GA4 and AI figures Cream adds. */
export default function SeoAnalytics({ projectId }: { projectId: string }) {
  const [section, setSection] = useState<Section>("overview");
  const [range, setRange] = useState(() => lastDays(28));
  const [data, setData] = useState<Result | null>(null);
  const [cache, setCache] = useState<Record<string, Result>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<GscMetric[]>(["c", "i"]);
  const [aiActive, setAiActive] = useState<GscMetric[]>(["c", "i"]);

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

  const dated = section === "overview" || section === "insights" || section === "performance";
  const info = SECTIONS.find((x) => x.key === section)!;

  return (
    <div className="grid gap-6 lg:grid-cols-[13rem_minmax(0,1fr)]">
      <SectionNav value={section} onChange={setSection} />
      <div className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">{info.title}</h2>
            <p className="text-sm text-slate-500">
              {info.note}
              {dated && data ? ` · ${data.from === data.to ? formatDay(data.from) : `${formatDay(data.from)} to ${formatDay(data.to)}`}` : ""}
            </p>
          </div>
          {dated && <PeriodPicker value={range} onChange={setRange} initial="28" />}
        </div>

        {section === "inspection" && <UrlInspection projectId={projectId} />}
        {section === "pages" && <PagesReport projectId={projectId} />}
        {section === "sitemaps" && <SitemapsReport projectId={projectId} />}
        {section === "vitals" && <VitalsReport projectId={projectId} />}
        {section === "https" && <HttpsReport projectId={projectId} />}

        {dated && (
          <>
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
                {section === "overview" && <Overview projectId={projectId} cur={cur} totals={totals} before={before} prev={prev} go={setSection} />}

                {section === "performance" && (
                  <>
                    {data.connected.gsc && (
                      <>
                        <SectionHeading title="Google AI Overviews and AI Mode" note="How often Google's AI answers showed and linked to the site" />
                        <MetricTiles
                          tiles={[
                            { key: "c", label: "AI clicks", now: cur.ai?.clicks, was: old?.ai?.clicks },
                            { key: "i", label: "AI impressions", now: cur.ai?.impressions, was: old?.ai?.impressions },
                            {
                              key: "ctr",
                              label: "AI CTR",
                              now: cur.ai && cur.ai.impressions ? (cur.ai.clicks / cur.ai.impressions) * 100 : undefined,
                              was: old?.ai && old.ai.impressions ? (old.ai.clicks / old.ai.impressions) * 100 : undefined,
                            },
                          ]}
                          active={aiActive}
                          onToggle={(key) => setAiActive((list) => (list.includes(key) ? (list.length > 1 ? list.filter((k) => k !== key) : list) : [...list, key]))}
                          days={cur.aiDaily ?? []}
                          prev={prev}
                          extra={
                            <StaticTile
                              label="AI assistant visits"
                              now={cur.aiReferrals?.total}
                              was={old?.aiReferrals?.total}
                              prev={prev}
                              note="ChatGPT, Perplexity, Gemini, Copilot, Claude (Google Analytics)"
                            />
                          }
                        />
                        <GscTable cur={cur} active={aiActive} source="ai" />
                        {(cur.aiReferrals?.sources.length ?? 0) > 0 && (
                          <div className="grid gap-5 lg:grid-cols-2">
                            <BarList title="Visits from AI assistants" head={["Assistant", "Sessions"]} rows={cur.aiReferrals!.sources.map((s) => ({ label: s.source, value: s.sessions }))} />
                          </div>
                        )}

                        <SectionHeading title="Search results" note="Google Search, web results" />
                        <MetricTiles tiles={tiles} active={active} onToggle={toggle} days={cur.daily ?? []} prev={prev} />
                        <GscTable cur={cur} active={active} />
                      </>
                    )}

                    {cur.traffic && (
                      <>
                        <SectionHeading title="Website (Google Analytics)" note={`What visitors did on the site, compared with the ${prev}`} />
                        <MetricRow title="Website" items={extra.slice(4)} prev={prev} />
                        <div className="grid gap-5 lg:grid-cols-2">
                          {cur.traffic.channels && cur.traffic.channels.length > 0 && (
                            <BarList title="Sessions by channel" head={["Channel", "Sessions"]} rows={cur.traffic.channels.map((c) => ({ label: c.channel, value: c.sessions }))} />
                          )}
                          <BarList
                            title="Leads and website clicks"
                            head={["Action", "Count"]}
                            rows={[{ label: "Leads", value: cur.traffic.leads }, ...CLICK_GROUPS.map((g) => ({ label: g.label, value: cur.traffic?.websiteClicks[g.key] ?? 0 }))]}
                          />
                        </div>
                      </>
                    )}
                  </>
                )}

                {section === "insights" && (
                  <>
                    <MetricRow title="Search and AI visibility" items={extra.slice(0, 4)} prev={prev} />
                    <Movers cur={cur} old={old} prev={prev} />
                  </>
                )}
                <p className="text-xs text-slate-500">Search Console figures run about two days behind, so Today and the last couple of days fill in later.</p>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
