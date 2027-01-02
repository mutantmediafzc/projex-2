"use client";

import { shareFetch } from "@/lib/shareFetch";

import { useEffect, useState } from "react";
import type { ReportModel } from "@/lib/seoReportModel";
import type { Narrative } from "@/lib/seoReportServer";
import Odometer from "../Odometer";

export type SeoReportPayload = { model: ReportModel; clientName: string; domain: string; narrative: Narrative | null; title: string | null };
type Pair = readonly (number | null | undefined)[];

// ---------- formatting ----------
const exact = (n: number | null | undefined, digits = 0) => (n == null || Number.isNaN(n) ? "–" : n.toLocaleString("en-GB", { maximumFractionDigits: digits }));
const monthName = (m: string, short = false) => new Date(`${m.slice(0, 7)}-01T00:00:00`).toLocaleDateString("en-GB", short ? { month: "short" } : { month: "long", year: "numeric" });
const shift = (m: string, by: number) => {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(y, mo - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const pct = (now?: number | null, before?: number | null) => (now == null || before == null || before === 0 ? null : Math.round(((now - before) / Math.abs(before)) * 100));
const path = (u: string) => {
  try {
    return decodeURI(new URL(u).pathname);
  } catch {
    return u;
  }
};
const popularity = (p?: { ae: number | null; global: number | null } | null) => {
  if (!p) return "–";
  const k = (n: number) => (n >= 1_000_000 ? `${n / 1_000_000}M` : n >= 1000 ? `${n / 1000}K` : String(n));
  if (p.ae) return `Top ${k(p.ae)} in the UAE`;
  if (p.global) return `Top ${k(p.global)} worldwide`;
  return "Below the top lists";
};

/** Loads one generated report for the client's link (only reports the team has generated are shared). */
export function useSeoReport(shareToken: string, month: string | null) {
  const [state, setState] = useState<{ key: string; data: SeoReportPayload | null; error: string | null }>({ key: "", data: null, error: null });
  const key = `${shareToken}:${month}`;
  useEffect(() => {
    if (!month) return;
    let alive = true;
    shareFetch(`/api/share/calendar/${encodeURIComponent(shareToken)}/report?month=${month}`)
      .then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .then(({ ok, body }) => alive && setState({ key, data: ok ? (body as SeoReportPayload) : null, error: ok ? null : ((body as { error?: string }).error ?? "This report isn't available.") }))
      .catch(() => alive && setState({ key, data: null, error: "This report isn't available." }));
    return () => {
      alive = false;
    };
  }, [shareToken, month, key]);
  const current = state.key === key;
  return { data: current ? state.data : null, error: current ? state.error : null, loading: Boolean(month) && !current };
}

// ---------- building blocks ----------
export function Card({ id, children, className = "" }: { id?: string; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} className={`min-w-0 scroll-mt-28 rounded-[24px] border border-[#ECEAE4] p-4 break-inside-avoid md:p-6 ${/\bbg-/.test(className) ? "" : "bg-white"} ${className}`}>
      {children}
    </section>
  );
}

export function Head({ kicker, title, sub }: { kicker?: string; title: string; sub?: string }) {
  return (
    <div className="mb-4">
      {kicker && <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8F8D87]">{kicker}</p>}
      <h2 className="mt-1 text-lg font-semibold tracking-[-0.02em] md:text-xl">{title}</h2>
      {sub && <p className="text-[13px] text-[#6B6A65]">{sub}</p>}
    </div>
  );
}

export function Spark({ values, ink }: { values: (number | null | undefined)[]; ink: string }) {
  const pts = values.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] != null);
  if (pts.length < 2) return null;
  const w = 112;
  const h = 30;
  const lo = Math.min(...pts.map((p) => p[1]));
  const span = Math.max(...pts.map((p) => p[1])) - lo || 1;
  const xy = pts.map(([i, v]) => [(i / (values.length - 1)) * w, h - 3 - ((v - lo) / span) * (h - 8)] as const);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"} ${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  // A CSS variable ink (var(--g-…)) is not a valid id and does not work as a stopColor attribute, which drew
  // the Collected fill black; the id is cleaned and the colour goes through style instead.
  const id = `seo-${ink.replace(/[^a-z0-9]/gi, "")}`;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0 overflow-visible" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" style={{ stopColor: ink, stopOpacity: 0.18 }} />
          <stop offset="1" style={{ stopColor: ink, stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      <path d={`${line} L ${xy[xy.length - 1][0].toFixed(1)} ${h} L ${xy[0][0].toFixed(1)} ${h} Z`} fill={`url(#${id})`} className="portal-fade" />
      <path d={line} fill="none" stroke={ink} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" pathLength={100} className="portal-draw" />
      <circle cx={xy[xy.length - 1][0]} cy={xy[xy.length - 1][1]} r="2.6" fill={ink} className="portal-fade" />
    </svg>
  );
}

const INK = { blue: ["text-[#2F4AA8]", "#2F4AA8"], purple: ["text-[#6B3FB8]", "#6B3FB8"], teal: ["text-[#1F6B6B]", "#1F6B6B"], amber: ["text-[#8A5A00]", "#8A5A00"] } as const;

/** A headline figure: label, exact value with its change beside it, the move since last month and a sparkline. */
export function Kpi({ label, tone, now, before, shown, prev, note, spark, lowerIsBetter, compact = false }: { label: string; tone: keyof typeof INK; now?: number | null; before?: number | null; shown?: string; prev?: string; note?: string; spark?: (number | null | undefined)[]; lowerIsBetter?: boolean; compact?: boolean }) {
  const d = pct(now, before);
  const diff = now != null && before != null ? now - before : null;
  const good = (x: number) => (lowerIsBetter ? x <= 0 : x >= 0);
  const value = shown ?? (compact ? compactNum(now) : exact(now));
  return (
    <div className={`flex min-w-0 flex-col rounded-[22px] border border-[#ECEAE4] bg-white break-inside-avoid ${compact ? "px-4 py-3.5" : "p-5"}`}>
      <p className={`truncate text-[11px] font-semibold uppercase tracking-[0.14em] ${INK[tone][0]}`}>{label}</p>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-2">
        <span className={`font-semibold leading-none tracking-[-0.035em] ${compact ? "text-[26px]" : "text-[28px] md:text-[32px]"}`}>{value === "–" ? "–" : <Odometer value={value} />}</span>
        {d != null && d !== 0 && <span className={`text-[12px] font-semibold ${good(d) ? "text-[color:var(--g-8db33a)]" : "text-[#B3261E]"}`}>{`${d > 0 ? "+" : ""}${d}%`}</span>}
      </div>
      <div className="mt-1.5 flex items-end justify-between gap-3">
        <p className="min-w-0 text-[12px] leading-snug text-[#8F8D87]">
          {note ??
            (compact
              ? d != null
                ? `vs ${prev}`
                : prev
                  ? `No ${prev} figure yet`
                  : ""
              : diff == null
              ? prev
                ? `No ${prev} figure yet`
                : ""
              : diff === 0
                ? `Same as ${prev ?? "before"}`
                : `${diff > 0 ? "▲" : "▼"} ${compact ? compactNum(Math.abs(diff)) : exact(Math.abs(diff), 1)} vs ${prev ?? "before"}`)}
        </p>
        {spark && <Spark values={spark} ink={INK[tone][1]} />}
      </div>
    </div>
  );
}

export const compactNum = (v: number | null | undefined) =>
  v == null ? "–" : Math.abs(v) >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : Math.abs(v) >= 10_000 ? `${Math.round(v / 1000)}K` : Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}K` : Math.round(v).toLocaleString("en-GB");

/** A light table in the portal design. */
export function Table({ head, rows, align = [] }: { head: string[]; rows: React.ReactNode[][]; align?: ("l" | "r")[] }) {
  if (!rows.length) return <p className="rounded-2xl bg-[#F7F6F3] px-4 py-6 text-center text-[13px] text-[#8F8D87]">Nothing to show for this month.</p>;
  return (
    <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <table className="w-full min-w-[480px] text-[14px]">
        <thead>
          <tr className="text-[11px] uppercase tracking-[0.12em] text-[#8F8D87]">
            {head.map((h, i) => (
              <th key={h} className={`py-2 font-semibold ${align[i] === "r" ? "text-right" : "text-left"}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#F1F0EC]">
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className={`py-2.5 align-top ${align[j] === "r" ? "text-right" : "text-left"} ${j === 0 ? "pr-4" : "pl-3"}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Stat({ value, label, dark = false }: { value: string; label: string; dark?: boolean }) {
  return (
    <div className={`rounded-[18px] p-4 break-inside-avoid ${dark ? "bg-[#141413] text-white" : "bg-[#F7F6F3]"}`}>
      <p className="text-[24px] font-semibold leading-none tracking-[-0.03em]">{value}</p>
      <p className={`mt-1.5 text-[12px] leading-snug ${dark ? "text-white/70" : "text-[#6B6A65]"}`}>{label}</p>
    </div>
  );
}

export function Note({ text }: { text?: string }) {
  if (!text) return null;
  return <p className="mt-3 rounded-2xl bg-[color:var(--g-f2f9dc)] px-4 py-3 text-[13px] leading-relaxed text-[#3A3A36]">{text}</p>;
}

export function Trend({ now, before, lowerIsBetter, children }: { now?: number | null; before?: number | null; lowerIsBetter?: boolean; children: React.ReactNode }) {
  if (now == null || before == null || now === before) return <>{children}</>;
  const better = lowerIsBetter ? now < before : now > before;
  return (
    <span className={`font-semibold ${better ? "text-[color:var(--g-8db33a)]" : "text-[#B3261E]"}`}>
      {children}
      <span className="ml-0.5 text-[10px]">{better ? "▲" : "▼"}</span>
    </span>
  );
}

function Change({ now, before, lowerIsBetter, text }: { now?: number | null; before?: number | null; lowerIsBetter?: boolean; text?: string }) {
  if (now == null || before == null) return <span className="text-[#9A9893]">{text ?? "–"}</span>;
  if (now === before) return <span className="text-[#9A9893]">Same</span>;
  const better = lowerIsBetter ? now < before : now > before;
  const label = text ?? (before === 0 ? "New" : `${now > before ? "+" : ""}${(((now - before) / Math.abs(before)) * 100).toFixed(0)}%`);
  return <span className={`text-[12px] font-semibold ${better ? "text-[color:var(--g-8db33a)]" : "text-[#B3261E]"}`}>{label}</span>;
}

const DIR: Record<string, { label: string; cls: string }> = {
  UP: { label: "Up", cls: "bg-[color:var(--g-e6f4df)] text-[#2F7D32]" },
  DOWN: { label: "Down", cls: "bg-[#FDE8E4] text-[#B3261E]" },
  NEW: { label: "New", cls: "bg-[#E8EDFD] text-[#2F5BD3]" },
  BASELINE: { label: "Baseline", cls: "bg-[#E8EDFD] text-[#2F5BD3]" },
  LEVEL: { label: "Steady", cls: "bg-[#F1F0EC] text-[#55544F]" },
  CHECK: { label: "Watch", cls: "bg-[#FDF0E3] text-[#B4600F]" },
};
const dirOf = (b?: number | null, n?: number | null) => (b == null || n == null ? "BASELINE" : n > b ? "UP" : n < b ? "DOWN" : "LEVEL");
function Pill({ d }: { d: string }) {
  const p = DIR[d] ?? DIR.LEVEL;
  return <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${p.cls}`}>{p.label}</span>;
}

/** Six months of one figure as columns, the report month in lime. */
export function Columns({ points, month, title, sub }: { points: { month: string; v: number | null | undefined }[]; month: string; title: string; sub: string }) {
  const max = Math.max(...points.map((p) => p.v ?? 0), 1);
  return (
    <Card>
      <Head title={title} sub={sub} />
      <div className="flex h-[200px] items-end gap-2 md:gap-4">
        {points.map((p, i) => {
          const on = p.month === month;
          return (
            <div key={p.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
              <span className={`mb-1.5 text-[11px] ${on ? "font-semibold text-[#111111]" : "text-[#8F8D87]"}`}>{p.v == null ? "–" : compactNum(p.v)}</span>
              <div
                className={`portal-bar w-full max-w-[64px] rounded-t-[12px] rounded-b-md ${on ? "bg-gradient-to-b from-[color:var(--g-d4f26a)] to-[color:var(--g-b5d86a)]" : "bg-gradient-to-b from-[#DCDAD3] to-[#CFCCC5]"}`}
                style={{ height: p.v == null ? 0 : `${Math.max(3, (p.v / max) * 100)}%`, animationDelay: `${i * 60}ms` }}
                title={`${monthName(p.month)}: ${exact(p.v)}`}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-2 md:gap-4">
        {points.map((p) => (
          <span key={p.month} className={`flex-1 text-center text-[12px] ${p.month === month ? "font-semibold" : "text-[#8F8D87]"}`}>
            {monthName(p.month, true)}
          </span>
        ))}
      </div>
    </Card>
  );
}

const cmp = (t: { c: number; i: number; p?: number } | null | undefined) => (t ? `${exact(t.c)} · ${exact(t.i)} · ${t.p ?? "–"}` : "Not shown");
const cmpNow = (t: { c: number; i: number; p?: number } | null | undefined, b: { c: number; i: number; p?: number } | null | undefined) =>
  !t ? (
    "Not shown"
  ) : (
    <span className="whitespace-nowrap">
      <Trend now={t.c} before={b?.c}>{exact(t.c)}</Trend> · <Trend now={t.i} before={b?.i}>{exact(t.i)}</Trend> ·{" "}
      <Trend now={t.p} before={b?.p} lowerIsBetter>
        {t.p ?? "–"}
      </Trend>
      {!b && <span className="ml-1.5 rounded-md bg-[#E8EDFD] px-1.5 py-0.5 text-[10px] font-semibold text-[#2F5BD3]">New</span>}
    </span>
  );

type Crawl = {
  site?: Record<string, number>;
  ai?: { crawlers: { bot: string; owner: string; allowed: boolean }[]; llmsTxt: { found: boolean; links: number } };
  scores?: { websiteHealth: number; aiReadiness: number };
} | null;

// ---------- sections, shared by Analytics and the full report ----------
export function OverviewKpis({ m, compactCards = false }: { m: ReportModel; compactCards?: boolean }) {
  const g = m.glance;
  const prev = monthName(m.prev, true);
  const six = m.six;
  const sum = (a: Pair) => (a[0] != null || a[1] != null ? [(g.leads[0] ?? 0) + (g.websiteClicks[0] ?? 0), (g.leads[1] ?? 0) + (g.websiteClicks[1] ?? 0)] : [null, null]);
  const lw = sum(g.leads);
  const cards: { label: string; tone: keyof typeof INK; now?: number | null; before?: number | null; shown?: string; note?: string; spark?: (number | null)[]; lowerIsBetter?: boolean }[] = [
    { label: "Times AI answers cited the site", tone: "purple", now: g.citations[1], before: g.citations[0] },
    { label: "Impressions in Google AI features", tone: "purple", now: g.aiImpressions[1], before: g.aiImpressions[0], spark: six.map((s) => s.ai) },
    { label: "Pages shown in AI answers", tone: "purple", now: g.aiPages[1], before: g.aiPages[0] },
    { label: "Questions that showed the site", tone: "purple", now: m.askedCount[1], before: m.askedCount[0] },
    { label: "Google clicks", tone: "blue", now: g.clicks[1], before: g.clicks[0], spark: six.map((s) => s.clicks) },
    { label: "Google impressions", tone: "blue", now: g.impressions[1], before: g.impressions[0], spark: six.map((s) => s.impressions), note: g.position[1] != null ? `Average position ${g.position[1]}` : undefined },
    { label: "Keywords showing the site", tone: "blue", now: g.terms[1], before: g.terms[0], note: m.newTermCount !== undefined ? `${exact(m.newTermCount)} new keywords` : undefined },
    { label: "Tracked keywords in the top 10", tone: "blue", now: g.trackedTop10[1], before: g.trackedTop10[0], shown: m.tracked.length && g.trackedTop10[1] != null ? `${g.trackedTop10[1]}/${m.tracked.length}` : undefined },
    { label: "Website visits", tone: "teal", now: g.sessions[1], before: g.sessions[0], note: m.traffic ? `${m.traffic.totals.engagementRate}% engaged` : undefined },
    { label: "Leads and website clicks", tone: "teal", now: lw[1], before: lw[0], note: g.leads[1] != null ? `${exact(g.leads[1])} leads, ${exact(g.websiteClicks[1])} clicks` : undefined },
    { label: "Backlinks", tone: "amber", now: g.backlinks[1], before: g.backlinks[0], note: m.links ? `${exact(m.links.cleanLinkingDomains)} referring domains` : undefined },
    { label: "Authority Index (0 to 100)", tone: "amber", now: g.authority[1], before: g.authority[0], shown: g.authority[1] == null && m.authority?.release ? "Under 5" : undefined },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
      {cards.map((c) => (
        <Kpi key={c.label} {...c} prev={prev} compact={compactCards} />
      ))}
    </div>
  );
}

export function SixMonths({ m }: { m: ReportModel }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:gap-5">
      <Columns points={m.six.map((s) => ({ month: s.month, v: s.impressions }))} month={m.month} title="Google impressions by month" sub="Times the site appeared in Google, last 6 months" />
      <Columns points={m.six.map((s) => ({ month: s.month, v: s.clicks }))} month={m.month} title="Google clicks by month" sub="Visits from Google search, last 6 months" />
    </div>
  );
}

export function TrackedSection({ m, id }: { m: ReportModel; id?: string }) {
  const g = m.glance;
  const prev = monthName(m.prev, true);
  const now = monthName(m.month, true);
  if (!m.tracked.length) return null;
  return (
    <Card id={id}>
      <Head kicker="Google Search" title={`Tracked keywords: ${m.tracked.length} money keywords`} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat value={`${exact(g.trackedTop10[0])} → ${exact(g.trackedTop10[1])}`} label={`In Google's top 10 (${prev} to ${now})`} dark />
        <Stat value={`${exact(g.trackedTop3[0])} → ${exact(g.trackedTop3[1])}`} label="In Google's top 3" />
        <Stat value={exact(m.tracked.filter((t) => t.now != null && t.before != null && t.now < t.before).length)} label="Moved up this month" />
        <Stat value={exact(m.tracked.filter((t) => t.now == null).length)} label="Not showing yet" />
      </div>
      <Table
        head={["Tracked keyword", "Page that should rank", `Position ${prev}`, `Position ${now}`, `Impr. ${now}`]}
        align={["l", "l", "r", "r", "r"]}
        rows={m.tracked.map((t) => [
          t.q,
          <span key="p" className="text-[#6B6A65]">{t.page ? path(t.page) : "–"}</span>,
          t.before ?? "–",
          t.now == null ? (
            <span key="n" className="text-[#9A9893]">Not showing</span>
          ) : (
            <Trend key="t" now={t.now} before={t.before} lowerIsBetter>
              {t.now}
            </Trend>
          ),
          exact(t.i),
        ])}
      />
    </Card>
  );
}

export function GoogleSection({ m, notes, id }: { m: ReportModel; notes?: Record<string, string>; id?: string }) {
  const g = m.glance;
  const prev = monthName(m.prev, true);
  const now = monthName(m.month, true);
  return (
    <Card id={id}>
      <Head kicker="Google Search" title={`Google search: ${prev} vs ${now}`} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat value={`${exact(g.clicks[0])} → ${exact(g.clicks[1])}`} label="Clicks" />
        <Stat value={`${exact(g.impressions[0])} → ${exact(g.impressions[1])}`} label="Impressions" />
        <Stat value={`${g.ctr[0] ?? "–"}% → ${g.ctr[1] ?? "–"}%`} label="Average click-through rate" />
        <Stat value={`${g.position[0] ?? "–"} → ${g.position[1] ?? "–"}`} label="Average position" />
      </div>
      <Table
        head={["Keyword", "Type", `${prev} (clicks · impr. · position)`, `${now} (clicks · impr. · position)`]}
        align={["l", "l", "r", "r"]}
        rows={m.topTerms.slice(0, 11).map((t) => [t.q, <span key="k" className="text-[#6B6A65]">{t.brand ? "Brand" : t.arabic ? "Topic, Arabic" : "Topic"}</span>, cmp(t.before), cmpNow(t, t.before)])}
      />
      <Note text={notes?.search} />
    </Card>
  );
}

export function PagesSection({ m, notes }: { m: ReportModel; notes?: Record<string, string> }) {
  const prev = monthName(m.prev, true);
  const now = monthName(m.month, true);
  return (
    <Card>
      <Head kicker="Google Search" title="Top pages in Google" />
      <Table head={["Page", `${prev} (clicks · impr. · position)`, `${now} (clicks · impr. · position)`]} align={["l", "r", "r"]} rows={m.topPages.slice(0, 13).map((p) => [path(p.url), cmp(p.before), cmpNow(p, p.before)])} />
      <Note text={notes?.pages} />
    </Card>
  );
}

export function TrafficSection({ m, notes, id }: { m: ReportModel; notes?: Record<string, string>; id?: string }) {
  const g = m.glance;
  const prev = monthName(m.prev, true);
  const now = monthName(m.month, true);
  const wc = m.traffic?.websiteClicks;
  const wb = m.trafficBefore?.websiteClicks;
  const time = (s: number) => `${Math.floor(s / 60)}m ${s % 60}s`;
  return (
    <Card id={id}>
      <Head kicker="Website Traffic" title="Where visitors came from" />
      <div className="grid gap-5 lg:grid-cols-[3fr_2fr]">
        <Table
          head={["Channel", "Visits", "Engaged", "Average time"]}
          align={["l", "r", "r", "r"]}
          rows={[
            [<b key="t" className="font-semibold">Total</b>, exact(m.traffic?.totals.sessions), `${m.traffic?.totals.engagementRate ?? "–"}%`, time(m.traffic?.totals.avgSeconds ?? 0)],
            ...(m.traffic?.channels ?? []).slice(0, 9).map((c) => [c.channel, exact(c.sessions), `${c.engagementRate}%`, time(c.avgSeconds)]),
          ]}
        />
        <Table
          head={["Leads and website clicks", prev, now]}
          align={["l", "r", "r"]}
          rows={[
            ["Leads: forms and purchases", exact(m.trafficBefore?.leads), exact(m.traffic?.leads)],
            ["WhatsApp clicks", exact(wb?.whatsapp), exact(wc?.whatsapp)],
            ["Email clicks", exact(wb?.email), exact(wc?.email)],
            ["Call clicks", exact(wb?.call), exact(wc?.call)],
            ["Address (directions) clicks", exact(wb?.address), exact(wc?.address)],
            ["Social profile clicks", exact(wb?.social), exact(wc?.social)],
            ...(wc?.unsorted || wb?.unsorted ? [["Contact clicks, type not recorded", exact(wb?.unsorted), exact(wc?.unsorted)]] : []),
            [<b key="w" className="font-semibold">Website clicks in total</b>, exact(g.websiteClicks[0]), exact(g.websiteClicks[1])],
          ]}
        />
      </div>
      <Note text={notes?.traffic} />
    </Card>
  );
}

export function AiSections({ m, notes, client, domain, id }: { m: ReportModel; notes?: Record<string, string>; client: string; domain: string; id?: string }) {
  const g = m.glance;
  const prev = monthName(m.prev, true);
  const now = monthName(m.month, true);
  const rows = m.month >= "2026-12" ? 10 : 8;
  const crawl = m.crawl as Crawl;
  const sc = crawl?.site;
  const merged = (() => {
    const by = new Map<string, number>();
    for (const p of m.ai?.pages ?? []) by.set(path(p.url), (by.get(path(p.url)) ?? 0) + p.i);
    return [...by.entries()].map(([p, i]) => ({ p, i })).sort((a, b) => b.i - a.i);
  })();
  const brandWords = [client, domain, domain.split(".")[0]].filter((w) => w && w.length > 2).map((w) => w.toLowerCase());
  void brandWords;
  return (
    <>
      {m.citations && (
        <Card id={id}>
          <Head kicker="AI Search" title="Cited in AI answers" />
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat value={`${exact(g.citations[0])} → ${exact(g.citations[1])}`} label={`Times AI answers cited the site (${prev} to ${now})`} dark />
            <Stat value={exact(m.citations.daily.filter((d) => d.citations > 0).length)} label={`Days in ${now} with at least one citation`} />
            <Stat value={exact(m.citations.pages?.length)} label="Pages cited as a source" />
            <Stat value={exact(m.citations.queries?.length)} label="Searches that led AI to the site" />
          </div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">Citations per day</p>
          <div className="mb-4 flex h-28 items-end gap-[3px]">
            {(() => {
              const max = Math.max(...m.citations.daily.map((d) => d.citations), 1);
              return m.citations.daily.map((d, i) => (
                <div
                  key={d.date}
                  title={`${d.date}: ${d.citations} citations`}
                  className="portal-bar flex-1 rounded-t bg-gradient-to-b from-[color:var(--g-d4f26a)] to-[color:var(--g-9bbf5a)]"
                  style={{ height: `${Math.max((d.citations / max) * 100, d.citations ? 4 : 1)}%`, opacity: d.citations ? 1 : 0.25, animationDelay: `${i * 12}ms` }}
                />
              ));
            })()}
          </div>
          <div className={`grid gap-4 ${m.citations.queries?.length ? "lg:grid-cols-2" : ""}`}>
            <Table head={["Most cited pages", "Citations"]} align={["l", "r"]} rows={(m.citations.pages ?? []).slice(0, rows).map((p) => [path(p.url), exact(p.citations)])} />
            {!!m.citations.queries?.length && <Table head={["Search that led AI to the site", "Citations", "Share"]} align={["l", "r", "r"]} rows={m.citations.queries.slice(0, rows).map((q) => [q.q, exact(q.citations), q.share ?? "–"])} />}
          </div>
          <Note text={notes?.citations} />
        </Card>
      )}

      <Card id={m.citations ? undefined : id}>
        <Head kicker="AI Search" title="AI search visibility" />
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat value={`${exact(g.aiImpressions[0])} → ${exact(g.aiImpressions[1])}`} label="Impressions in Google AI features (AI Overviews and AI Mode)" />
          <Stat value={exact(m.ai?.pageCount)} label="Pages shown in AI features" />
          <Stat value={exact(m.ai?.arabicPageCount)} label={`Arabic pages shown (${exact(m.ai?.arabicImpressions)} impr.)`} />
          <Stat value={exact(m.askedCount[1])} label="Questions people asked that showed the site" dark />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Table head={["Top pages in Google AI features", "Impr."]} align={["l", "r"]} rows={merged.slice(0, rows).map((p) => [p.p, exact(p.i)])} />
          {m.aiQueries.length ? (
            <Table head={["Searches that showed the site in AI answers", "Impr."]} align={["l", "r"]} rows={m.aiQueries.slice(0, rows).map((t) => [t.q, exact(t.i)])} />
          ) : (
            <Table head={["Questions people asked Google that showed the site", "Impr.", "Position"]} align={["l", "r", "r"]} rows={m.askedSearches.slice(0, rows).map((t) => [t.q, exact(t.i), t.p])} />
          )}
        </div>
        {!!m.aiAnswers?.answers.length && (
          <div className="mt-5">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">Questions asked to AI assistants</p>
            <div className="divide-y divide-[#F1F0EC]">
              {m.aiAnswers.answers.slice(0, 10).map((a, i) => (
                <div key={i} className="flex items-start justify-between gap-4 py-3">
                  <p className="text-[14px] leading-snug">{a.prompt}</p>
                  <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${a.named ? "bg-[color:var(--g-e6f4df)] text-[#2F7D32]" : a.named === null ? "bg-[#F1F0EC] text-[#55544F]" : "bg-[#FDF0E3] text-[#B4600F]"}`}>
                    {a.named === null ? "Not checked" : a.named ? "Named" : `Not yet${a.competitorsNamed.length ? `; names ${a.competitorsNamed.join(", ")}` : ""}`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
        <Note text={notes?.ai} />
      </Card>

      {crawl && (
        <Card>
          <Head kicker="AI Search" title="AI search health" />
          <div className="grid gap-5 lg:grid-cols-[minmax(200px,1fr)_2fr_2fr]">
            <Gauge label="AI readiness score" value={crawl.scores?.aiReadiness} note="How easily AI can read and cite the site" />
            <Table
              head={["Check", "Result", ""]}
              rows={[
                ["llms.txt summary for AI", crawl.ai?.llmsTxt.found ? `Live, ${crawl.ai.llmsTxt.links} links` : "Missing", tick(!!crawl.ai?.llmsTxt.found)],
                ["Pages with structured data", `${exact(sc?.structuredData)} of ${exact(sc?.pagesLoad)}`, tick(!!sc && sc.structuredData === sc.pagesLoad, true)],
                ["Business details marked up", `${exact(sc?.businessMarkup)} pages`, tick(!!sc?.businessMarkup)],
                ["FAQ answers marked up", `${exact(sc?.faqMarkup)} pages`, tick(!!sc?.faqMarkup, true)],
                ["Articles marked up as articles", `${exact(sc?.articleMarkup)} pages`, tick(!!sc?.articleMarkup, true)],
                ["Arabic pages", exact(sc?.arabicPages), tick(!!sc?.arabicPages, true)],
              ]}
            />
            <Table head={["AI crawler", "Owner", ""]} rows={(crawl.ai?.crawlers ?? []).map((c) => [c.bot, c.owner, <span key="s" className={c.allowed ? "text-[color:var(--g-8db33a)]" : "text-[#B3261E]"}>{c.allowed ? "Allowed" : "Blocked"}</span>])} />
          </div>
          <Note text={notes?.aiHealth} />
        </Card>
      )}
    </>
  );
}

function tick(ok: boolean, partial = false) {
  return <span className={ok ? "text-[color:var(--g-8db33a)]" : partial ? "text-[#B4600F]" : "text-[#B3261E]"}>{ok ? "✓" : partial ? "◐" : "✗"}</span>;
}

function Gauge({ label, value, note }: { label: string; value?: number | null; note: string }) {
  const v = value ?? 0;
  const R = 52;
  return (
    <div className="flex flex-col items-center justify-center self-start rounded-[20px] bg-[#F7F6F3] p-5 text-center">
      <div className="relative h-[130px] w-[130px]">
        <svg viewBox="0 0 130 130" className="h-full w-full -rotate-90" aria-hidden>
          <circle cx="65" cy="65" r={R} fill="none" stroke="#E8E6E0" strokeWidth="14" />
          {value != null && <circle cx="65" cy="65" r={R} fill="none" stroke="var(--g-9bbf5a)" strokeWidth="14" strokeLinecap="round" pathLength={100} className="portal-arc" style={{ strokeDasharray: `${v} 100` }} />}
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-[28px] font-semibold tracking-[-0.03em]">{value == null ? "–" : <Odometer value={`${v}%`} />}</span>
      </div>
      <p className="mt-3 text-[14px] font-semibold">{label}</p>
      <p className="text-[12px] text-[#8F8D87]">{note}</p>
    </div>
  );
}

// ---------- the full report ----------
export default function SeoReport({ shareToken, month, onBack }: { shareToken: string; month: string; onBack: () => void }) {
  const { data, error } = useSeoReport(shareToken, month);
  const [showAll, setShowAll] = useState(false);

  const toolbar = (
    <div className="flex flex-wrap items-center gap-3 print:hidden">
      <button type="button" onClick={onBack} className="flex h-10 items-center gap-2 rounded-full border border-[#ECEAE4] bg-white pl-3 pr-4 text-sm font-medium hover:bg-[#F7F6F3]">
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m15 5-7 7 7 7" />
        </svg>
        All reports
      </button>
      <div className="flex-1" />
      {data && (
        <button type="button" onClick={() => window.print()} className="flex h-10 items-center gap-2 rounded-full bg-[#111111] px-5 text-sm font-medium text-white hover:opacity-90">
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" />
          </svg>
          Download PDF
        </button>
      )}
    </div>
  );
  if (error)
    return (
      <div className="space-y-4">
        {toolbar}
        <Card className="py-12 text-center text-[14px] text-[#6B6A65]">{error}</Card>
      </div>
    );
  if (!data)
    return (
      <div className="space-y-4">
        {toolbar}
        <div className="h-[220px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[140px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />
          ))}
        </div>
      </div>
    );

  const m = data.model;
  const g = m.glance;
  const nar = data.narrative;
  const notes = nar?.notes ?? {};
  const client = data.clientName;
  const prev = monthName(m.prev, true);
  const now = monthName(m.month, true);
  const range = m.range ? `${new Date(m.range.startDate).getDate()}-${new Date(m.range.endDate).getDate()} ${monthName(m.month)}` : monthName(m.month);
  const title = data.title || `${client} ${monthName(m.month)} SEO & GEO Report`;
  const crawl = m.crawl as Crawl;
  const sc = crawl?.site;
  const sections = [
    ["overview", "Overview"],
    ["glance", "At a glance"],
    ["delivered", "Delivered"],
    ["ai", "AI search"],
    ["google", "Google search"],
    ...(m.tracked.length ? [["tracked", "Tracked keywords"]] : []),
    ["traffic", "Traffic"],
    ...(m.links ? [["links", "Links"]] : []),
    ["health", "Website health"],
    ...(nar ? [["next", "Findings and priorities"]] : []),
  ];
  const glanceRows: [string, number | null | undefined, number | null | undefined, boolean?][] = [
    ["Clicks", g.clicks[0], g.clicks[1]],
    ["Impressions", g.impressions[0], g.impressions[1]],
    ["Click-through rate (%)", g.ctr[0], g.ctr[1]],
    ["Average position (lower ranks higher)", g.position[0], g.position[1], true],
    ["Keywords showing the site", g.terms[0], g.terms[1]],
    ["Tracked keywords in the top 10", g.trackedTop10[0], g.trackedTop10[1]],
    ["Tracked keywords in the top 3", g.trackedTop3[0], g.trackedTop3[1]],
    ["Keywords in the top 10", g.top10[0], g.top10[1]],
    ["Keywords in the top 3", g.top3[0], g.top3[1]],
    ["Arabic keywords", g.arabic[0], g.arabic[1]],
    ["Times AI answers cited the site", g.citations[0], g.citations[1]],
    ["Impressions in Google AI features", g.aiImpressions[0], g.aiImpressions[1]],
    ["Pages shown in Google AI features", g.aiPages[0], g.aiPages[1]],
    ["Website visits", g.sessions[0], g.sessions[1]],
    ["Leads (forms and purchases)", g.leads[0], g.leads[1]],
    ["Website clicks (WhatsApp, email, call, address, socials)", g.websiteClicks[0], g.websiteClicks[1]],
    ["Authority Index (0 to 100)", g.authority[0], g.authority[1]],
    ["Websites linking to the site (excluding spam)", g.linking[0], g.linking[1]],
  ];

  return (
    <div className="space-y-4 md:space-y-5">
      {toolbar}

      <Card id="overview" className="bg-[color:var(--g-f2f9dc)] [border-color:var(--g-e3f0b8)]">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--g-3b6212)]">
          {range} · compared with {monthName(m.prev)}
        </p>
        <h1 className="mt-2 text-[24px] font-semibold leading-tight tracking-[-0.03em] md:text-[32px]">{title}</h1>
        {nar && (
          <div className="mt-5 grid gap-5 lg:grid-cols-[3fr_2fr]">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#55544F]">Where things stand</p>
              <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-[#3A3A36]">{nar.summary}</p>
            </div>
            <div className="rounded-[20px] bg-white p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--g-3b6212)]">The bottom line</p>
              <p className="mt-2 whitespace-pre-wrap text-[16px] font-medium leading-relaxed">{nar.bottomLine}</p>
            </div>
          </div>
        )}
      </Card>

      <nav className="sticky top-0 z-10 -mx-1 hidden gap-2 overflow-x-auto bg-[#F4F3EF]/90 px-1 py-2 backdrop-blur print:hidden md:flex">
        {sections.map(([anchor, label]) => (
          <a
            key={anchor}
            href={`#${anchor}`}
            onClick={(e) => {
              e.preventDefault();
              document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            className="whitespace-nowrap rounded-full border border-[#ECEAE4] bg-white px-4 py-2 text-[13px] font-medium hover:bg-[#F7F6F3]"
          >
            {label}
          </a>
        ))}
      </nav>

      <OverviewKpis m={m} />

      <Card id="glance">
        <Head kicker={`${prev} vs ${now}`} title="The month at a glance" />
        <Table
          head={["Metric", prev, now, "Change", ""]}
          align={["l", "r", "r", "r", "l"]}
          rows={glanceRows.map(([label, b, n, lower]) => [
            label,
            exact(b, 1),
            <b key="n" className="font-semibold">
              {exact(n, 1)}
            </b>,
            <Change key="c" now={n} before={b} lowerIsBetter={lower} />,
            <Pill key="p" d={lower ? dirOf(n, b) : dirOf(b, n)} />,
          ])}
        />
      </Card>

      <Card id="delivered">
        <Head kicker="Deliverables" title={`What we delivered in ${monthName(m.month).split(" ")[0]}`} />
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat value={`${m.deliverables.filter((d) => d.content_type !== "press_release").length}${m.target ? ` of ${m.target}` : ""}`} label={`Articles published in ${now}`} />
          <Stat value={String(m.deliverables.filter((d) => d.content_type === "press_release").length)} label="News releases published" />
          <Stat value={exact(sc?.sitemapPages)} label="Pages live, all in the sitemap" />
          <Stat value={exact(g.terms[1])} label="Keywords showing the site" dark />
        </div>
        <Table
          head={["Published", "Article or news release", "Type", "Google (clicks · impressions · position)"]}
          align={["l", "l", "l", "r"]}
          rows={m.deliverables.slice(0, 12).map((d) => [
            new Date(d.scheduled_date).toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
            d.title,
            <span key="t" className="text-[#6B6A65]">{d.content_type === "press_release" ? "News release" : "Article"}</span>,
            d.gsc ? cmp(d.gsc) : <span key="x" className="text-[#9A9893]">Not in the data yet</span>,
          ])}
        />
        <Note text={notes.deliverables} />
      </Card>

      <AiSections m={m} notes={notes} client={client} domain={data.domain} id="ai" />
      <GoogleSection m={m} notes={notes} id="google" />
      <TrackedSection m={m} id="tracked" />

      <SixMonths m={m} />
      <Card>
        <Head kicker="Six-month traffic" title="Six months of search traffic" />
        <Table
          head={["Month", "Google clicks", "Google impressions", "Average position", "AI feature impressions"]}
          align={["l", "r", "r", "r", "r"]}
          rows={m.six.map((s) => [monthName(s.month), exact(s.clicks), exact(s.impressions), s.position ?? "–", exact(s.ai)])}
        />
        <Note text={notes.sixMonths} />
      </Card>

      <Card>
        <Head kicker="New keywords" title={`New keywords in ${monthName(m.month).split(" ")[0]}`} />
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat value={exact(m.newTermCount)} label={`Keywords with impressions in ${now} and none in ${prev}`} />
          <Stat value={exact(m.newTermsTop10)} label="Of the new keywords already in Google's top 10" />
          <Stat value={exact(m.newTermsArabic)} label="Of the new keywords are Arabic" />
          <Stat value={`${exact(g.top10[0])} → ${exact(g.top10[1])}`} label="Keywords in the top 10" />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Table head={["New keyword", "Impr.", "Position"]} align={["l", "r", "r"]} rows={m.newTerms.slice(0, 11).map((t) => [t.q, exact(t.i), t.p])} />
          <Table
            head={["Keywords that moved up", prev, now]}
            align={["l", "r", "r"]}
            rows={m.climbers.slice(0, 11).map((t) => [
              t.q,
              t.before,
              <Trend key="t" now={t.now} before={t.before} lowerIsBetter>
                {t.now}
              </Trend>,
            ])}
          />
        </div>
        <Note text={notes.keywords} />
      </Card>

      <PagesSection m={m} notes={notes} />
      <TrafficSection m={m} notes={notes} id="traffic" />

      {m.links && (
        <Card id="links">
          <Head kicker="Links" title="Websites linking to the site" />
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Stat value={exact(g.backlinks[1])} label={`Backlinks, excluding spam${g.backlinks[0] != null ? ` (from ${exact(g.backlinks[0])})` : ""}`} />
            <Stat value={exact(m.links.cleanLinkingDomains)} label={`Referring domains${m.linksBefore ? ` (from ${exact(m.linksBefore.cleanLinkingDomains)})` : ""}`} />
            <Stat value={m.linksFromGraph ? "–" : exact(m.links.newDomains.length)} label="New linking websites" />
            <Stat value={m.linksFromGraph ? "–" : exact(m.links.lostDomains.length)} label="Linking websites lost" />
            <Stat value={exact(m.links.spamDomains)} label="Spam domains found, disavowed" dark />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Table
              head={["Top linking websites", "Links", "Status"]}
              align={["l", "r", "l"]}
              rows={m.links.domains
                .filter((d) => d.verdict !== "spam")
                .slice(0, 10)
                .map((d) => [d.domain, exact(d.links), <span key="s" className="text-[#6B6A65]">{d.verdict === "check" ? "To check" : m.links!.newDomains.includes(d.domain) ? "New" : "OK"}</span>])}
            />
            <Table head={["Spam domains", "Why"]} rows={m.links.domains.filter((d) => d.verdict === "spam").slice(0, 10).map((d) => [d.domain, <span key="r" className="text-[#6B6A65]">{d.reason}</span>])} />
          </div>
          <Note text={notes.links} />
        </Card>
      )}

      {m.authority && m.authority.domains.length > 1 && (
        <Card>
          <Head kicker="Competitors" title={`${client} vs competitors`} />
          <Table
            head={["Website", "Authority Index (0 to 100)", "Change", "Website ranking"]}
            align={["l", "r", "r", "r"]}
            rows={m.authority.domains.map((d, i) => [
              <span key="d" className="inline-flex items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(d.domain)}&sz=64`} alt="" className="h-5 w-5 shrink-0 rounded" />
                {i === 0 ? <b className="font-semibold">{`${client} (${d.domain})`}</b> : d.domain}
              </span>,
              d.score ?? (d.pending ? "Updating" : "Under 5"),
              d.change == null ? "–" : `${d.change > 0 ? "+" : ""}${d.change}`,
              popularity(d.popularity),
            ])}
          />
          <p className="mt-3 text-[12px] leading-relaxed text-[#8F8D87]">
            The Authority Index compares link strength on the same basis for every website, from the public web link graph. Change is since the previous release, about every three months.
          </p>
          <Note text={notes.competitors} />
        </Card>
      )}

      {crawl && (
        <Card id="health">
          <Head kicker="Website health" title="Website health" />
          <div className="grid gap-5 lg:grid-cols-[minmax(200px,1fr)_3fr]">
            <Gauge label="Website health score" value={crawl.scores?.websiteHealth} note="Technical and on-page checks" />
            <Table
              head={["Site check", "Result", ""]}
              rows={[
                ["Sitemap pages that load", `${exact(sc?.pagesLoad)} of ${exact(sc?.sitemapPages)}`, tick(!!sc && sc.pagesLoad === sc.sitemapPages, true)],
                ["One main heading (H1) per page", `${exact(sc?.oneH1)} of ${exact(sc?.pagesLoad)}`, tick(!!sc && sc.oneH1 === sc.pagesLoad, true)],
                ["Pages naming their own address (canonical)", `${exact(sc?.canonicalSelf)} of ${exact(sc?.pagesLoad)}`, tick(!!sc && sc.canonicalSelf === sc.pagesLoad, true)],
                ["English and Arabic versions linked", `${exact(sc?.languagesLinked)} of ${exact(sc?.pagesLoad)}`, tick(!!sc && sc.languagesLinked === sc.pagesLoad, true)],
                ["Meta descriptions", `${exact(sc?.descriptions)} of ${exact(sc?.pagesLoad)}`, tick(!!sc && sc.descriptions === sc.pagesLoad, true)],
                ["Unique page titles", `${exact(sc?.uniqueTitles)} of ${exact(sc?.pagesLoad)}`, tick(!!sc && sc.uniqueTitles === sc.pagesLoad, true)],
                ["Pages blocked from Google (noindex)", exact(sc?.noindex), tick(!sc?.noindex, true)],
                ["Images with descriptions (alt text)", sc ? `${exact((sc.images ?? 0) - (sc.imagesMissingAlt ?? 0))} of ${exact(sc.images)}` : "–", tick(!!sc && !sc.imagesMissingAlt, true)],
              ]}
            />
          </div>
          <Note text={notes.health} />
        </Card>
      )}

      {nar && (
        <div id="next" className="grid scroll-mt-28 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-5">
          {nar.findings.length > 0 && (
            <Card>
              <Head kicker="Findings" title={`What moved in ${monthName(m.month).split(" ")[0]}`} />
              <div className="divide-y divide-[#F1F0EC]">
                {nar.findings.map((f, i) => (
                  <div key={i} className="grid gap-2 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1.3fr)] md:gap-5">
                    <div>
                      <Pill d={f.direction} />
                      <p className="mt-2 text-[15px] font-semibold leading-snug">{f.movement}</p>
                    </div>
                    <p className="text-[14px] leading-relaxed text-[#3A3A36]">{f.found}</p>
                    <p className="text-[14px] leading-relaxed text-[#55544F]">{f.impact}</p>
                  </div>
                ))}
              </div>
            </Card>
          )}
          <Card className="bg-[#141413] text-white [border-color:#141413]">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--g-d4f26a)]">Next steps</p>
            <h2 className="mt-1 text-lg font-semibold tracking-[-0.02em] md:text-xl">Priorities for {monthName(shift(m.month, 1)).split(" ")[0]}</h2>
            <ol className="mt-4 space-y-4">
              {nar.priorities.map((p, i) => (
                <li key={i} className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[color:var(--g-d4f26a)] text-[12px] font-semibold text-[#111111]">{i + 1}</span>
                  <div>
                    <p className="text-[14px] font-semibold leading-snug">{p.title}</p>
                    <p className="mt-0.5 text-[13px] leading-relaxed text-white/70">{p.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
            {nar.focus && (
              <p className="mt-5 rounded-2xl bg-white/10 px-4 py-3 text-[14px] leading-relaxed">
                <b className="font-semibold">Our focus: </b>
                {nar.focus}
              </p>
            )}
          </Card>
        </div>
      )}

      {m.allTerms.length > 0 && (
        <Card className="print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Head kicker="Appendix" title={`Every keyword ${client} ranks for (${exact(m.allTerms.length)})`} />
            <button type="button" onClick={() => setShowAll((v) => !v)} className="h-10 rounded-full border border-[#ECEAE4] bg-white px-4 text-sm font-medium hover:bg-[#F7F6F3]">
              {showAll ? "Hide" : "Show all keywords"}
            </button>
          </div>
          {showAll && (
            <Table
              head={["Keyword", "Language", `Clicks ${now}`, `Impr. ${now}`, `Position ${prev}`, `Position ${now}`]}
              align={["l", "l", "r", "r", "r", "r"]}
              rows={m.allTerms.map((t) => [
                t.q,
                <span key="l" className="text-[#6B6A65]">{/[\u0600-\u06ff]/.test(t.q) ? "Arabic" : "English"}</span>,
                exact(t.c),
                exact(t.i),
                t.before ?? "–",
                <Trend key="p" now={t.p} before={t.before} lowerIsBetter>
                  {t.p}
                </Trend>,
              ])}
            />
          )}
        </Card>
      )}
    </div>
  );
}
