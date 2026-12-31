"use client";

import { useEffect, useMemo, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { formatDay } from "@/components/DateRangePicker";
import { lastDays } from "@/components/PeriodPicker";
import GscPeriodPicker from "@/components/GscPeriodPicker";
import GscChart, { formatMetric, GSC_METRICS, type GscDay, type GscMetric } from "@/components/seo/GscChart";
import { countryName } from "@/lib/countryNames";
import { HttpsReport, Panel, VitalsReport } from "./SearchConsoleReports";
import LoadingBlock from "@/components/LoadingBlock";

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
  /** Search Console's last day with figures and its comparison length (Google reports 2 to 3 days late). */
  searchTo?: string;
  searchDays?: number;
  errors: string[];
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
    <div className="rounded-[24px] border border-[#ECEAE4] bg-white p-5 md:p-6">
      <p className="text-[17px] font-semibold tracking-[-0.015em] text-[#111111]">{title}</p>
      <div className="mt-4 grid grid-cols-2 gap-y-5 sm:grid-cols-4 sm:divide-x sm:divide-[#F1F0EC]">
        {items.map((m) => {
          const diff = m.now != null && m.before != null ? m.now - m.before : null;
          const pct = diff !== null && m.before ? (diff / Math.abs(m.before)) * 100 : null;
          return (
            <div key={m.label} className="pr-3 sm:px-4 sm:first:pl-0" title={m.note}>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">{m.label}</p>
              <p className="mt-2 text-[28px] font-semibold leading-none tracking-[-0.035em] tabular-nums text-[#111111]">{m.now == null ? "–" : m.percent ? `${m.now.toFixed(1)}%` : n(m.now)}</p>
              {diff !== null && Math.abs(diff) >= 0.05 ? (
                <p className={`mt-1.5 text-xs font-semibold ${diff > 0 ? "text-[color:var(--g-8db33a)]" : "text-[#B3261E]"}`} title={`vs ${prev}`}>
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
    <div className="rounded-[24px] border border-[#ECEAE4] bg-white p-5 md:p-6">
      <p className="text-[17px] font-semibold tracking-[-0.015em] text-[#111111]">{title}</p>
      <div className="mt-4 flex justify-between pb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">
        <span>{head[0]}</span>
        <span>{head[1]}</span>
      </div>
      <ul>
        {rows.slice(0, 8).map((r) => (
          <li key={r.label} className="py-2">
            <div className="flex items-center justify-between gap-3 text-sm">
              {r.href ? (
                <a href={r.href} target="_blank" rel="noreferrer" className="truncate text-slate-800 hover:text-[color:var(--g-3b6e1f)] hover:underline" title={r.href}>
                  {r.label}
                </a>
              ) : (
                <span className="truncate text-slate-800">{r.label}</span>
              )}
              <span className="shrink-0 tabular-nums text-slate-900">{n(r.value)}</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#EFEDE8]">
              <div className="h-full rounded-full bg-gradient-to-r from-[color:var(--g-c9e66b)] to-[color:var(--g-8db33a)]" style={{ width: `${Math.max(3, (r.value / max) * 100)}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── Search Console table ────────────────────────────────────────────────────

type TableRow = { key: string; label: string; href?: string; sort?: string; c: number; i: number; ctr: number; p: number };
type Tab = "prompts" | "queries" | "pages" | "countries" | "devices" | "dates";
const TABS: { key: Tab; label: string; column: string }[] = [
  { key: "prompts", label: "AI-style searches", column: "Search" },
  { key: "queries", label: "Queries", column: "Top queries" },
  { key: "pages", label: "Pages", column: "Top pages" },
  { key: "countries", label: "Countries", column: "Country" },
  { key: "devices", label: "Devices", column: "Device" },
  { key: "dates", label: "Dates", column: "Date" },
];
const ctrOf = (c: number, i: number) => (i ? (c / i) * 100 : 0);
const DEVICE: Record<string, string> = { DESKTOP: "Desktop", MOBILE: "Mobile", TABLET: "Tablet" };

function GscTable({ cur, active, source = "search" }: { cur: Result["current"]; active: GscMetric[]; source?: "search" | "ai" }) {
  // Google gives no searches for AI features, so the AI table starts on the AI-style searches.
  const [tab, setTab] = useState<Tab>(source === "ai" ? "prompts" : "queries");
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<{ key: GscMetric | "label"; desc: boolean }>({ key: source === "ai" ? "i" : "c", desc: true });
  const [perPage, setPerPage] = useState(10);
  const [page, setPage] = useState(0);

  const rows = useMemo<TableRow[]>(() => {
    if (source === "ai") {
      if (tab === "prompts") return (cur.aiStyle ?? []).map((t) => ({ key: t.q, label: t.q, c: t.c, i: t.i, ctr: ctrOf(t.c, t.i), p: t.p }));
      if (tab === "devices") return (cur.aiDevices ?? []).map((r) => ({ key: r.device, label: DEVICE[r.device] ?? r.device, c: r.c, i: r.i, ctr: ctrOf(r.c, r.i), p: 0 }));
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
  // AI features have no position; the AI-style searches come from Search results, which do.
  const columns = GSC_METRICS.filter((m) => (active.includes(m.key) || (tab === "prompts" && m.key === "i")) && !(source === "ai" && tab !== "prompts" && m.key === "p"));
  const promptTotals = tab === "prompts" ? { count: rows.length, i: rows.reduce((s, r) => s + r.i, 0), c: rows.reduce((s, r) => s + r.c, 0) } : null;
  const tabInfo = TABS.find((t) => t.key === tab)!;

  function pick(next: Tab) {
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
    <div className="overflow-hidden rounded-[24px] border border-[#ECEAE4] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F1F0EC] px-3 py-3">
        <div className="flex gap-2 overflow-x-auto">
          {TABS.filter((t) => (source === "search" ? t.key !== "prompts" : t.key !== "queries")).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => pick(t.key)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-[13px] font-medium transition-all ${tab === t.key ? "bg-[color:var(--g-7cb342)] text-white shadow-lg shadow-[color:var(--g-7cb342)]/25" : "bg-white text-[#55544F] shadow-sm hover:bg-[#F7F6F3] hover:text-[#111111]"}`}
            >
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
            className="mr-2 w-48 rounded-full border border-slate-200 px-3 py-1.5 text-xs text-slate-800 outline-none focus:border-[#111111]"
          />
        )}
      </div>
      {promptTotals && (
        <p className="border-b border-slate-200 bg-slate-50 px-5 py-2.5 text-xs text-slate-600">
          <span className="font-semibold text-slate-900">{promptTotals.count.toLocaleString("en-GB")} searches</span> · {n(promptTotals.i)} impressions · {n(promptTotals.c)} clicks. Long or
          question-style searches from Google Search, where AI Mode prompts are counted. Figures are Google&apos;s own; Google doesn&apos;t mark which ones were typed into AI Mode.
        </p>
      )}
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
                    <a href={r.href} target="_blank" rel="noreferrer" className="hover:text-[color:var(--g-3b6e1f)] hover:underline">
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

// The portal's tile colours: clicks black, impressions lime, CTR grey, position light grey.
const TILE_TONE: Record<GscMetric, { bg: string; light: boolean }> = {
  c: { bg: "#141413", light: true },
  i: { bg: "var(--g-d4f26a)", light: false },
  ctr: { bg: "#6B6A65", light: true },
  p: { bg: "#D9D7D0", light: false },
};

function MetricTiles({ tiles, active, onToggle, days, prev, extra }: { tiles: Tile[]; active: GscMetric[]; onToggle: (k: GscMetric) => void; days: GscDay[]; prev: string; extra?: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-[24px] border border-[#ECEAE4] bg-white p-3 md:p-4">
      <div className={`grid grid-cols-2 gap-2 ${tiles.length + (extra ? 1 : 0) > 4 ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
        {tiles.map((t, idx) => {
          const m = GSC_METRICS.find((x) => x.key === t.key)!;
          // The last box is always a plain white figure, not a chart line (unless a separate white box follows).
          const fixed = !extra && idx === tiles.length - 1;
          const on = !fixed && active.includes(t.key);
          const tone = TILE_TONE[t.key];
          const light = on && tone.light;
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
                <span
                    className={`flex h-4 w-4 items-center justify-center rounded-[5px] border-2 text-[10px] leading-none ${on ? (light ? "border-white bg-white" : "border-[#111111] bg-[#111111]") : "border-[#B8B5AD]"}`}
                    style={on ? { color: light ? tone.bg : "#FFFFFF" } : undefined}
                  >
                    {on ? "✓" : ""}
                  </span>
                )}
                {t.label ?? m.total}
              </span>
              <span className="mt-2 block text-[28px] font-semibold leading-none tracking-[-0.035em] tabular-nums">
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
        {extra}
      </div>
      <div className="px-1 pb-1 pt-4 sm:px-2">
        <GscChart days={days} active={active} />
      </div>
    </div>
  );
}

/** A tile that isn't a chart line (from GA4), styled like the others. */
function StaticTile({ label, now, was, prev, note }: { label: string; now?: number; was?: number; prev: string; note?: string }) {
  const diff = now != null && was != null ? now - was : null;
  return (
    <div className="rounded-[18px] border border-[#ECEAE4] px-4 py-3.5 text-[#111111]" title={note}>
      <span className="text-[13px] font-medium">{label}</span>
      <span className="mt-2 block text-[28px] font-semibold leading-none tracking-[-0.035em] tabular-nums">{n(now)}</span>
      <span className="mt-2 block text-[12px] text-[#8F8D87]">
        {diff === null ? note ?? " " : Math.abs(diff) < 0.5 ? `Same as ${prev}` : `${diff > 0 ? "▲" : "▼"} ${n(Math.abs(diff))} vs ${prev}`}
      </span>
    </div>
  );
}

const SectionHeading = ({ title, note }: { title: string; note: string }) => (
  <div className="pt-2">
    <h3 className="text-[20px] font-semibold tracking-[-0.02em] text-[#111111]">{title}</h3>
    <p className="text-sm text-[#6B6A65]">{note}</p>
  </div>
);

// ── Sections (Search Console's own menu) ───────────────────────────────────

type Section = "performance" | "vitals" | "https";
const SECTIONS: { key: Section; label: string; title: string; note: string }[] = [
  { key: "performance", label: "Performance", title: "Performance", note: "Google AI Overviews, Search results and the website, live" },
  { key: "vitals", label: "Core Web Vitals", title: "Core Web Vitals", note: "Loading, responsiveness and stability for real Chrome users" },
  { key: "https", label: "HTTPS", title: "HTTPS", note: "Whether every page is served securely" },
];

function SectionNav({ value, onChange }: { value: Section; onChange: (s: Section) => void }) {
  return (
    <nav className="flex gap-2 overflow-x-auto">
      {SECTIONS.map((s) => (
        <button
          key={s.key}
          type="button"
          onClick={() => onChange(s.key)}
          className={`shrink-0 rounded-lg px-4 py-2 text-sm font-medium transition-all ${value === s.key ? "bg-[color:var(--g-7cb342)] text-white shadow-lg shadow-[color:var(--g-7cb342)]/25" : "bg-white text-[#55544F] shadow-sm hover:bg-[#F7F6F3] hover:text-[#111111]"}`}
        >
          {s.label}
        </button>
      ))}
    </nav>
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
                <a href={r.href} target="_blank" rel="noreferrer" className="truncate text-slate-800 hover:text-[color:var(--g-3b6e1f)] hover:underline" dir="auto">
                  {r.label}
                </a>
              ) : (
                <span className="truncate text-slate-800" dir="auto">
                  {r.label}
                </span>
              )}
              <span className={`shrink-0 tabular-nums font-semibold ${tone === "up" ? "text-[color:var(--g-8db33a)]" : "text-[#B3261E]"}`}>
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
  const [section, setSection] = useState<Section>("performance");
  const [range, setRange] = useState(() => lastDays(30));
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
  // Search Console figures compare like for like: only the days Google has reported so far, against as many before.
  const searchDays = data?.searchDays && data.searchDays < days ? data.searchDays : days;
  const searchPrev = searchDays === 1 ? "the day before" : `previous ${searchDays} days`;
  const searchLag = data?.searchTo && data.searchTo < data.to ? `Search Console figures run to ${formatDay(data.searchTo)}: Google reports them 2 to 3 days late.` : "";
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

  const dated = section === "performance";
  const info = SECTIONS.find((x) => x.key === section)!;

  return (
    <div className="space-y-5">
      <SectionNav value={section} onChange={setSection} />
      <div className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-xl font-semibold text-slate-900">{info.title}</h2>
            <p className="text-sm text-slate-500">
              {info.note}
              {dated && data ? ` · ${data.from === data.to ? formatDay(data.from) : `${formatDay(data.from)} to ${formatDay(data.to)}`}` : ""}
            </p>
          </div>
          {dated && <GscPeriodPicker value={range} onChange={setRange} initial="30" />}
        </div>

        {section === "vitals" && <VitalsReport projectId={projectId} />}
        {section === "https" && <HttpsReport projectId={projectId} />}

        {dated && (
          <>
            {error && <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
            {loading && !data ? (
              <div className="space-y-4">
                <div className="h-6 w-72 animate-pulse rounded-lg bg-white/70" />
                <div className="rounded-[24px] border border-[#ECEAE4] bg-white/60 p-3 md:p-4">
                  <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                    {[0, 1, 2, 3].map((i) => (
                      <div key={i} className="h-[104px] animate-pulse rounded-[18px] bg-[#F1F0EC]" />
                    ))}
                  </div>
                  <div className="mt-4 h-[240px] animate-pulse rounded-[18px] bg-[#F7F6F3]" />
                </div>
                <LoadingBlock className="h-64" label="Loading Search Console and Analytics" />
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

                {section === "performance" && (
                  <>
                    {data.connected.gsc && (
                      <>
                        <SectionHeading title="Google AI Overviews and AI Mode" note={`How often Google's AI answers showed and linked to the site${searchLag ? `. ${searchLag}` : ""}`} />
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
                          prev={searchPrev}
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

                        <SectionHeading title="Search results and analytics" note="Google Search results, and what visitors did on the website (Google Analytics)" />
                        <MetricTiles tiles={tiles} active={active} onToggle={toggle} days={cur.daily ?? []} prev={searchPrev} />
                        <GscTable cur={cur} active={active} />
                        <MetricRow title="Search visibility" items={extra.slice(0, 2)} prev={searchPrev} />
                        <Movers cur={cur} old={old} prev={searchPrev} />
                      </>
                    )}

                    {cur.traffic && (
                      <>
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

                <p className="text-xs text-slate-500">Search Console figures run about two days behind, so Today and the last couple of days fill in later.</p>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
