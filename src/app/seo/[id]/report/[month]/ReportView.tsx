"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import MonthPicker from "@/components/MonthPicker";
import { parseLinksCsv, readBingFile, type AiDaily, type AiPage, type AiQuery } from "@/lib/linksCsv";
import { defaultTitle, liveTitle, periodLabel } from "@/lib/seoReportTitle";
import { supabaseClient } from "@/lib/supabaseClient";
import { change, fmt, monthName, shiftMonth, type ReportModel } from "@/lib/seoReportModel";
import type { Narrative } from "@/lib/seoReportServer";
import LoadingBlock, { ShimmerBox } from "@/components/LoadingBlock";

type Payload = { model: ReportModel; clientName: string; website: string; domain: string; narrative: Narrative | null; title?: string | null };
type Status = "loading" | "empty" | "ready";
const GROUPS = ["search", "ai", "traffic", "health", "links", "answers"] as const;
/** The written notes each section button rewrites when it refreshes (only these, to save API credit). */
const GROUP_NOTES: Record<string, string[]> = { search: ["search", "sixMonths", "keywords", "pages", "tracked"], ai: ["ai"], traffic: ["traffic"], health: ["health", "aiHealth"], links: ["links", "competitors"], answers: ["ai"] };
const GROUP_LABEL: Record<string, string> = { search: "Search Console", ai: "Google AI features", traffic: "Google Analytics", health: "Site check", links: "Links and Authority Index", answers: "AI questions", narrative: "Claude's summary" };

/** True while Claude is writing the summary, so every note shows a loading line. */
const WritingContext = createContext(false);

function Skeleton({ animate }: { animate: boolean }) {
  return (
    <div className="no-print space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (animate ? <ShimmerBox key={i} className="h-16 rounded-xl" /> : <div key={i} className="h-16 rounded-xl bg-slate-100" />))}
      </div>
      <div className="space-y-2.5 rounded-xl border border-slate-100 p-4">
        {[0, 1, 2, 3, 4, 5].map((i) =>
          animate ? (
            <span key={i} className="block" style={{ width: `${92 - (i % 3) * 14}%` }}>
              <ShimmerBox className="h-3" />
            </span>
          ) : (
            <div key={i} className="h-3 rounded bg-slate-100" style={{ width: `${92 - (i % 3) * 14}%` }} />
          ),
        )}
      </div>
      {!animate && <p className="text-xs text-slate-400">Filled in when you generate the report.</p>}
    </div>
  );
}

function TextLines({ lines = 2 }: { lines?: number }) {
  return (
    <span className="mt-2 block space-y-2">
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className="block" style={{ width: i === lines - 1 ? "70%" : "100%" }}>
          <ShimmerBox className="h-3" />
        </span>
      ))}
    </span>
  );
}

/**
 * Scrolls to a report section and keeps it at the top for a moment while sections above it are still
 * loading and growing (a plain #anchor jump lands too high when the page grows after it). Stops as
 * soon as the reader scrolls themselves.
 */
function jumpTo(anchor: string) {
  const go = () => document.getElementById(anchor)?.scrollIntoView({ block: "start" });
  history.replaceState(null, "", `#${anchor}`);
  go();
  let left = 8;
  const timer = window.setInterval(() => {
    go();
    if (--left <= 0) stop();
  }, 250);
  const stop = () => {
    window.clearInterval(timer);
    window.removeEventListener("wheel", stop);
    window.removeEventListener("touchmove", stop);
    window.removeEventListener("keydown", stop);
  };
  window.addEventListener("wheel", stop, { passive: true });
  window.addEventListener("touchmove", stop, { passive: true });
  window.addEventListener("keydown", stop);
}

function Page({ id, kicker, title, section, n, client, children, status = "ready", className = "" }: { id?: string; kicker?: string; title?: string; section: string; n: number; client: string; children: React.ReactNode; status?: Status; className?: string }) {
  return (
    <section id={id} className={`report-page mb-5 scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-6 ${className}`}>
      <div className="rp-inner flex flex-col">
        {kicker && <p className="rp-kicker text-xs font-semibold uppercase tracking-wide text-slate-500">{kicker}</p>}
        {title && <h2 className="rp-title mb-5 mt-1 text-xl font-semibold text-slate-900">{title}</h2>}
        <div className="rp-body min-h-0 flex-1">{status === "ready" ? children : <Skeleton animate={status === "loading"} />}</div>
        <div className="rp-footer hidden justify-between">
          <span>Mutant Media × {client}</span>
          <span>
            {section} · {n}
          </span>
        </div>
      </div>
    </section>
  );
}

/** A score card in the overview tiles' style (icon, label, soft circle) with a half-circle gauge: olive from 80, amber from 50, red below. */
function Gauge({ icon, tile, circle, label, value, note }: { icon: string; tile: string; circle: string; label: string; value: number | null | undefined; note?: string }) {
  const v = typeof value === "number" ? Math.max(0, Math.min(100, value)) : null;
  const color = v === null ? "#D9CEBB" : v >= 80 ? "#6B6F3A" : v >= 50 ? "#C98A12" : "#B4443A";
  const arc = "M 20 100 A 80 80 0 0 1 180 100";
  return (
    <div className="rp-kpi relative flex aspect-square flex-col self-start overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 print:p-3">
      <span aria-hidden className={`pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full ${circle}`} />
      <div className="relative flex items-center gap-3">
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white print:h-7 print:w-7 ${tile}`}>
          <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            {(KPI_ICONS[icon] ?? []).map((d) => (
              <path key={d} d={d} />
            ))}
          </svg>
        </span>
        <p className="text-sm font-medium text-slate-700 print:text-[9px]">{label}</p>
      </div>
      <div className="relative flex flex-1 items-center justify-center">
        <div className="relative mt-4 w-full max-w-[200px] print:mt-2 print:max-w-[140px]">
          {/* The score is drawn inside the same SVG as the arc, so the two always scale and move together. */}
          <svg viewBox="0 0 200 110" className="block w-full" role="img" aria-label={`${label}: ${v ?? "–"}%`}>
            <path d={arc} fill="none" stroke="#EFE8DC" strokeWidth="16" />
            {v !== null && v > 0 && <path d={arc} fill="none" stroke={color} strokeWidth="16" pathLength={100} strokeDasharray={`${v} 100`} />}
            <text x="100" y="96" textAnchor="middle" fontSize="38" fontWeight="600" fill="#0f172a" style={{ fontVariantNumeric: "tabular-nums" }}>
              {v === null ? "–" : `${v}%`}
            </text>
          </svg>
        </div>
      </div>
      {note && <p className="relative mt-3 text-center text-xs text-slate-500 print:mt-1.5 print:text-[8px]">{note}</p>}
    </div>
  );
}

function Stat({ value, label, dark }: { value: string; label: string; dark?: boolean }) {
  return (
    <div className={`rp-stat rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 ${dark ? "rp-stat-dark" : ""}`}>
      <p className="rp-stat-value text-2xl font-bold leading-none text-slate-900">{value}</p>
      <p className="rp-stat-label mt-2 text-xs leading-snug text-slate-500">{label}</p>
    </div>
  );
}

function Table({ head, rows, align }: { head: string[]; rows: (string | number | null | React.ReactNode)[][]; align?: ("l" | "r")[] }) {
  return (
    <div className="rp-table-wrap overflow-x-auto rounded-xl border border-slate-200">
      <table className="rp-table w-full border-collapse text-sm">
        <thead>
          <tr className="bg-slate-50 text-slate-600">
            {head.map((h, i) => (
              <th key={i} className={`px-4 py-2.5 font-semibold ${align?.[i] === "r" ? "text-right" : "text-left"}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-slate-100">
              {r.map((c, j) => (
                <td key={j} className={`px-4 py-2 text-slate-800 ${align?.[j] === "r" ? "text-right tabular-nums" : ""}`} dir="auto">
                  {c ?? "–"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Note({ text }: { text?: string }) {
  const writing = useContext(WritingContext);
  if (writing) return <TextLines />;
  if (!text) return null;
  return (
    <p className="rp-note mt-3 text-sm leading-relaxed text-slate-600">
      <strong className="text-slate-900">What this means: </strong>
      {text}
    </p>
  );
}

function Pill({ d }: { d: string }) {
  const map: Record<string, string> = { UP: "bg-emerald-50 text-green-600", DOWN: "bg-rose-50 text-rose-700", NEW: "bg-sky-50 text-sky-700", BASELINE: "bg-sky-50 text-sky-700", CHECK: "bg-amber-50 text-amber-700" };
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide ${map[d] ?? "bg-slate-100 text-slate-600"}`}>{d}</span>;
}

const KPI_ICONS: Record<string, string[]> = {
  spark: ["M12 3l1.9 5.8L20 10.7l-5 3.8 1.8 6L12 17l-4.8 3.5 1.8-6-5-3.8 6.1-1.9Z"],
  ai: ["M4 5h16v11H8l-4 4Z", "M9 10h.01", "M12 10h.01", "M15 10h.01"],
  pages: ["M7 3h7l5 5v13H7Z", "M14 3v5h5", "M10 13h6", "M10 17h6"],
  chat: ["M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"],
  click: ["M9 9l10 4-4 2-2 4Z", "M4 4l2 2", "M9 3v3", "M3 9h3"],
  search: ["M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z", "M20 20l-4-4"],
  new: ["M12 5v14", "M5 12h14"],
  eye: ["M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"],
  target: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M12 12h.01"],
  visits: ["M3 3v18h18", "M7 15l4-4 3 3 5-6"],
  phone: ["M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2Z"],
  lead: ["M16 21v-2a4 4 0 0 0-8 0v2", "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M19 8v6", "M22 11h-6"],
  link: ["M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1", "M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"],
  pulse: ["M3 12h4l3-8 4 16 3-8h4"],
};

/** An Overview card in the style of the Cream dashboard: icon, figure, and the move since last month. */
// A site with too few links to appear in the public link graph scores roughly 0 to 3 on any scale.
const UNRANKED = "Under 5";
// Shown while the hourly score and link jobs haven't looked up a new client or competitor yet.
const UPDATING = "Updating";

/** Website ranking: "Top 50K in the UAE", "Top 1M worldwide" or "Below the top lists" from Chrome's popularity bands. */
function popularityBand(p?: { ae: number | null; global: number | null } | null) {
  if (!p) return "–";
  const k = (n: number) => (n >= 1_000_000 ? `${n / 1_000_000}M` : n >= 1000 ? `${n / 1000}K` : String(n));
  if (p.ae) return `Top ${k(p.ae)} in the UAE`;
  if (p.global) return `Top ${k(p.global)} worldwide`;
  return "Below the top lists";
}

function Kpi({ icon, tile, circle, label, now, before, shown, prev, note }: { icon: string; tile: string; circle: string; label: string; now?: number | null; before?: number | null; shown?: string; prev?: string; note?: string }) {
  const diff = now != null && before != null ? now - before : null;
  return (
    <div className="rp-kpi relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 print:p-3">
      <span aria-hidden className={`pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full ${circle}`} />
      <div className="relative flex items-center gap-3">
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white print:h-7 print:w-7 ${tile}`}>
          <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            {(KPI_ICONS[icon] ?? []).map((d) => (
              <path key={d} d={d} />
            ))}
          </svg>
        </span>
        <p className="text-sm font-medium text-slate-700 print:text-[9px]">{label}</p>
      </div>
      <p className="relative mt-3 text-3xl font-semibold text-slate-900 tabular-nums print:mt-1.5 print:text-xl">{shown ?? fmt(now)}</p>
      <p className="relative mt-1 text-xs print:text-[8px]">
        {diff !== null && diff !== 0 ? (
          <span className={`font-semibold ${diff > 0 ? "text-green-600" : "text-rose-600"}`}>
            {diff > 0 ? "▲" : "▼"} {Math.abs(diff).toLocaleString("en-GB")} {prev ? `vs ${prev}` : ""}
            {before ? ` (${change(now, before)})` : ""}
          </span>
        ) : diff === 0 ? (
          <span className="text-slate-500">Same as {prev}</span>
        ) : now != null && before == null && prev ? (
          <span className="block text-slate-400">No {prev} figure to compare yet</span>
        ) : null}
        {note && <span className={`text-slate-500 ${diff !== null ? "block" : ""}`}>{note}</span>}
      </p>
    </div>
  );
}

/** A figure with a green up arrow when it improved and a red down arrow when it got worse. */
function Trend({ now, before, lowerIsBetter, children }: { now?: number | null; before?: number | null; lowerIsBetter?: boolean; children: React.ReactNode }) {
  if (now == null || before == null || now === before) return <>{children}</>;
  const better = lowerIsBetter ? now < before : now > before;
  return (
    <span className={`font-semibold ${better ? "text-green-600" : "text-rose-600"}`}>
      {children}
      <span className="ml-0.5 text-[10px]">{better ? "▲" : "▼"}</span>
    </span>
  );
}

/** The change column: coloured, with an arrow, green for better and red for worse. */
function Chg({ now, before, lowerIsBetter, text }: { now?: number | null; before?: number | null; lowerIsBetter?: boolean; text?: string }) {
  if (now == null || before == null) return <>{text ?? "–"}</>;
  const label = text ?? change(now, before);
  if (now === before) return <span className="text-slate-500">{label || "–"}</span>;
  const better = lowerIsBetter ? now < before : now > before;
  return <span className={`font-semibold ${better ? "text-green-600" : "text-rose-600"}`}>{better ? "▲" : "▼"} {label}</span>;
}

/** This month's clicks · impressions · position, each coloured against last month. */
const cmpNow = (t: { c: number; i: number; p?: number } | null | undefined, b: { c: number; i: number; p?: number } | null | undefined) => {
  if (!t) return "Not shown";
  return (
    <span>
      <Trend now={t.c} before={b?.c}>{fmt(t.c)}</Trend> · <Trend now={t.i} before={b?.i}>{fmt(t.i)}</Trend> · <Trend now={t.p} before={b?.p} lowerIsBetter>{t.p ?? "–"}</Trend>
      {!b && <span className="ml-1.5 rounded-full bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700">NEW</span>}
    </span>
  );
};

/** The same page can appear as bidllc.ae and www.bidllc.ae: combine them by path. */
const mergePages = (pages: { url: string; i: number }[]) => {
  const by = new Map<string, number>();
  for (const p of pages) by.set(path(p.url), (by.get(path(p.url)) ?? 0) + p.i);
  return [...by.entries()].map(([pathName, i]) => ({ path: pathName, i })).sort((a, b) => b.i - a.i);
};

const cmp = (t: { c: number; i: number; p?: number } | null | undefined) => (t ? `${fmt(t.c)} · ${fmt(t.i)} · ${t.p ?? "–"}` : "Not shown");
const path = (u: string) => {
  try {
    return decodeURI(new URL(u).pathname);
  } catch {
    return u;
  }
};
const dirOf = (a?: number | null, b?: number | null, lowerIsBetter = false) => {
  if (a === undefined || a === null) return "BASELINE";
  if (b === undefined || b === null) return "–";
  if (Math.abs(b - a) < (lowerIsBetter ? 0.3 : Math.max(1, a * 0.02))) return "LEVEL";
  return (b > a) !== lowerIsBetter ? "UP" : "DOWN";
};

/**
 * The monthly SEO & GEO report. In Cream (id) the team generates and edits it; on the client's shared link (shareToken)
 * it is read-only: the report itself and Download PDF, nothing internal.
 */
/** The report's headline figures, as the Reports tab card shows them. */
function kpiNumbers(report: Payload) {
  const g = report.model.glance;
  const wc = report.model.traffic?.websiteClicks;
  return {
      search_queries: g.terms?.[1] ?? null,
      impressions: g.impressions?.[1] ?? null,
      clicks: g.clicks?.[1] ?? null,
      tracked_searches: report.model.tracked.length || null,
      top10: g.trackedTop10?.[1] ?? null,
      top3: g.trackedTop3?.[1] ?? null,
      leads: g.leads?.[1] ?? null,
      whatsapp_clicks: wc?.whatsapp ?? null,
      email_clicks: wc?.email ?? null,
      call_clicks: wc?.call ?? null,
      address_clicks: wc?.address ?? null,
      social_clicks: wc?.social ?? null,
  };
}

export default function ReportView({ id = "", month, shareToken }: { id?: string; month: string; shareToken?: string }) {
  const readOnly = Boolean(shareToken);
  const router = useRouter();
  const [data, setData] = useState<Payload | null>(null);
  // Opened with a section in the link (e.g. #authority): go there once the report has loaded.
  const jumped = useRef(false);
  useEffect(() => {
    if (!data || jumped.current) return;
    jumped.current = true;
    const anchor = window.location.hash.slice(1);
    if (anchor && document.getElementById(anchor)) jumpTo(anchor);
  }, [data]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string[]>([]);
  const [failures, setFailures] = useState<Record<string, string>>({});
  // Latest failures, readable inside long async runs (state in those closures goes stale).
  const failRef = useRef<Record<string, string>>({});
  const setFail = useCallback((next: Record<string, string>) => {
    failRef.current = next;
    setFailures(next);
  }, []);
  const [saved, setSaved] = useState<{ id: string; kpi: Record<string, unknown> } | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // Which upload button was used, so only that one says "Reading files…" (both share the file picker).
  const [uploadFrom, setUploadFrom] = useState<"citations" | "backlinks">("citations");
  const [allTermsOpen, setAllTermsOpen] = useState(false);
  const [started, setStarted] = useState(false);
  const competitorInput = useRef<HTMLInputElement>(null);
  const [competitorTarget, setCompetitorTarget] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const loadSeq = useRef(0);
  const shownSeq = useRef(0);

  useEffect(() => {
    if (readOnly) return;
    let alive = true;
    void supabaseClient
      .from("social_reports")
      .select("id, kpi_data")
      .eq("project_id", id)
      .eq("report_month", `${month}-01`)
      .maybeSingle()
      .then(({ data: row }) => {
        if (!alive || !row) return;
        const kpi = (row.kpi_data ?? {}) as Record<string, unknown>;
        setSaved({ id: row.id as string, kpi });
        if (kpi.failures && typeof kpi.failures === "object") setFail(kpi.failures as Record<string, string>);
        setTitle((kpi.title as string) || null);
      });
    return () => {
      alive = false;
    };
  }, [id, month, readOnly]);

  async function saveTitle(next: string) {
    const clean = next.trim();
    setEditingTitle(null);
    if (!clean) return;
    setTitle(clean);
    if (saved) {
      const kpi = { ...saved.kpi, title: clean };
      await supabaseClient.from("social_reports").update({ kpi_data: kpi }).eq("id", saved.id);
      setSaved({ ...saved, kpi });
    }
  }

  const call = useCallback(async (url: string, init?: RequestInit) => {
    const { data: s } = await supabaseClient.auth.getSession();
    const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.session?.access_token ?? ""}` } });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((payload as { error?: string }).error ?? "Request failed");
    return payload;
  }, []);

  /** Loads the report; a slower, older load never overwrites a newer one. */
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    try {
      const payload = (
        shareToken
          ? await fetch(`/api/share/calendar/${encodeURIComponent(shareToken)}/report?month=${month}`).then(async (res) => {
              const body = await res.json().catch(() => ({}));
              if (!res.ok) throw new Error((body as { error?: string }).error ?? "This report isn't available.");
              return body;
            })
          : await call(`/api/seo/${id}/report?month=${month}`)
      ) as Payload;
      if (shareToken && payload.title) setTitle(payload.title);
      if (seq >= shownSeq.current) {
        shownSeq.current = seq;
        setData(payload);
      }
      return payload;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the report");
      return null;
    }
  }, [call, id, month, shareToken]);

  useEffect(() => {
    // Fetches the report; state is only set after the request returns.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  // Keep the Reports tab card in step when figures change after generation (for example tracked keywords added later).
  const synced = useRef(false);
  useEffect(() => {
    if (readOnly || synced.current || !data || !saved || saved.kpi.generated !== true || saved.kpi.draft === true) return;
    synced.current = true;
    const fresh = kpiNumbers(data);
    const changed = Object.entries(fresh).some(([k, v]) => (saved.kpi[k] ?? null) !== v);
    if (!changed) return;
    const kpi = { ...saved.kpi, ...fresh };
    // Supabase queries only run when awaited or then-ed.
    void supabaseClient
      .from("social_reports")
      .update({ kpi_data: kpi })
      .eq("id", saved.id)
      .then(({ error }) => {
        if (error) console.warn("Could not update the Reports card:", error.message);
      });
  }, [data, saved, readOnly]);

  const done = (key: string) => setPending((items) => items.filter((item) => item !== key));

  async function writeSummary() {
    setPending((items) => [...items, "narrative"]);
    const failed = { ...failRef.current };
    try {
      await call(`/api/seo/${id}/report-narrative`, { method: "POST", body: JSON.stringify({ month }) });
      delete failed.narrative;
    } catch (e) {
      failed.narrative = e instanceof Error ? e.message : "Failed";
    }
    setFail(failed);
    done("narrative");
    const report = await load();
    if (report) await saveMetrics(report, failed);
    return report;
  }

  /** Rewrites only the given section notes, keeping the rest of the summary. Skipped when no summary exists yet. */
  async function writeNotes(keys: string[]) {
    if (!keys.length || !data?.narrative?.summary) return;
    try {
      await call(`/api/seo/${id}/report-narrative`, { method: "POST", body: JSON.stringify({ month, only: keys }) });
    } catch (e) {
      setError(`The ${keys.join(", ")} note could not be rewritten: ${e instanceof Error ? e.message : "failed"}`);
    }
  }

  /** Pulls every section at once; each one fills in as soon as its data arrives, then Claude writes the summary. */
  async function generate() {
    setError(null);
    setFail({});
    setStarted(true);
    setPending([...GROUPS, "narrative"]);
    const failed: Record<string, string> = {};
    await Promise.all(
      GROUPS.map(async (group) => {
        try {
          const pulled = (await call(`/api/seo/${id}/report-data`, { method: "POST", body: JSON.stringify({ month, only: [group] }) })) as { results?: Record<string, string> };
          for (const [source, result] of Object.entries(pulled.results ?? {})) if (result !== "ok") failed[source] = result;
        } catch (e) {
          failed[group] = e instanceof Error ? e.message : "Failed";
        }
        done(group);
        setFail({ ...failed });
        await load();
      }),
    );
    setPending(["narrative"]);
    try {
      await call(`/api/seo/${id}/report-narrative`, { method: "POST", body: JSON.stringify({ month }) });
    } catch (e) {
      failed.narrative = e instanceof Error ? e.message : "Failed";
      setFail({ ...failed });
    }
    setPending([]);
    const report = await load();
    // A full regeneration notifies the team again once everything has loaded.
    if (report) await saveMetrics(report, failed, { fresh: true });
  }

  /** Refreshes one section only (a chip under the buttons), leaving the rest of the report as it is. */
  async function refreshOne(group: string) {
    if (group === "narrative") return void writeSummary();
    setError(null);
    setPending((items) => [...items, group]);
    const failed: Record<string, string> = Object.fromEntries(Object.entries(failRef.current).filter(([k]) => k !== group));
    try {
      const pulled = (await call(`/api/seo/${id}/report-data`, { method: "POST", body: JSON.stringify({ month, only: [group] }) })) as { results?: Record<string, string> };
      for (const [source, result] of Object.entries(pulled.results ?? {})) {
        if (result !== "ok") failed[source] = result;
        else delete failed[source];
      }
    } catch (e) {
      failed[group] = e instanceof Error ? e.message : "Failed";
    }
    setFail(failed);
    await load();
    // Only this section's notes are rewritten, not the whole summary.
    if (!failed[group]) await writeNotes(GROUP_NOTES[group] ?? []);
    done(group);
    const report = await load();
    if (report) await saveMetrics(report, failed);
  }

  /** Keeps the Reports tab's figures in step with the report. */
  async function saveMetrics(report: Payload, failed: Record<string, string>, opts: { fresh?: boolean } = {}) {
    // Read the stored row, not component state, which can be stale inside a long run.
    const { data: current } = await supabaseClient.from("social_reports").select("id, kpi_data").eq("project_id", id).eq("report_month", `${month}-01`).maybeSingle();
    const stored = (current?.kpi_data ?? saved?.kpi ?? {}) as Record<string, unknown>;
    const issues = Object.entries(failed).filter(([k, v]) => !(k === "links" && report.model.links) && !(k === "ai_answers" && /No AI questions/.test(v)));
    // Everything loaded: no section failed and the summary is written.
    // ...and the hourly score and link jobs have looked up every client and competitor domain.
    const waiting = (report.model.authority?.domains ?? []).filter((d) => d.pending).map((d) => d.domain);
    const complete = issues.length === 0 && Boolean(report.narrative?.summary) && waiting.length === 0;
    const alreadyNotified = !opts.fresh && stored.notified === true;
    const notify = complete && !alreadyNotified;
    const kpi = {
      ...stored,
      failures: Object.fromEntries(issues),
      notified: notify || alreadyNotified,
      // The job import sends the notification later when only these domains were left.
      waiting: issues.length === 0 && report.narrative?.summary && waiting.length ? waiting : null,
      notify_title: title ?? defaultTitle(report.clientName, month),
      notify_issues: report.narrative?.problems?.length ?? 0,
      title: title ?? defaultTitle(report.clientName, month),
      generated: true,
      draft: false,
      report_url: null,
      ...kpiNumbers(report),
    };
    const notes = issues.length ? `Not pulled: ${issues.map(([k, v]) => `${GROUP_LABEL[k] ?? k} (${v})`).join("; ")}` : null;
    const rowId = (current?.id as string | undefined) ?? saved?.id;
    if (rowId) {
      await supabaseClient.from("social_reports").update({ kpi_data: kpi, notes }).eq("id", rowId);
      setSaved({ id: rowId, kpi });
    } else {
      const { data: auth } = await supabaseClient.auth.getUser();
      const { data: row } = await supabaseClient.from("social_reports").insert({ project_id: id, report_month: `${month}-01`, kpi_data: kpi, notes, created_by_user_id: auth.user?.id ?? null }).select("id").maybeSingle();
      if (row) setSaved({ id: row.id as string, kpi });
    }
    // Tell Project and Account Management only once every section has loaded (Notification settings: Monthly SEO & GEO report generated).
    // Next month's strategy is drafted once the summary (focus and priorities) exists; an existing strategy is never overwritten.
    if (report.narrative?.priorities?.length) void call(`/api/seo/${id}/strategy-draft`, { method: "POST", body: JSON.stringify({ reportMonth: month }) }).catch(() => null);
    if (notify) void call(`/api/seo/${id}/report-generated`, { method: "POST", body: JSON.stringify({ month, title: title ?? defaultTitle(report.clientName, month), issues: report.narrative?.problems?.length ?? 0 }) }).catch(() => null);
  }

  /** Reads each Bing or Search Console file, works out which export it is, and files it. */
  async function uploadFiles(files: File[]) {
    if (!files.length) return;
    setError(null);
    setNotice(null);
    setPending((items) => [...items, "uploads"]);
    const daily: AiDaily[] = [];
    let pages: AiPage[] = [];
    let queries: AiQuery[] = [];
    const filed: string[] = [];
    const notes = new Set<string>();
    try {
      for (const file of files) {
        const read = readBingFile(await file.text());
        if (read.kind === "links") {
          await call(`/api/seo/${id}/links-upload`, { method: "POST", body: JSON.stringify({ month, source: read.source, rows: read.rows }) });
          filed.push(`${file.name}: ${read.rows.length} linking websites`);
          notes.add("links").add("competitors");
        } else if (read.kind === "ai_daily") {
          daily.push(...read.rows);
          filed.push(`${file.name}: ${read.rows.length} days of AI citations`);
          notes.add("citations");
        } else if (read.kind === "ai_pages") {
          pages = read.rows;
          filed.push(`${file.name}: ${read.rows.length} cited pages`);
          notes.add("citations");
        } else if (read.kind === "ai_queries") {
          queries = read.rows;
          filed.push(`${file.name}: ${read.rows.length} grounding queries`);
          notes.add("citations");
        } else throw new Error(`${file.name} isn't a file Cream recognises. Use the CSV downloads from Bing Backlinks, Bing AI Performance or Search Console Links.`);
      }
      if (daily.length || pages.length || queries.length) await call(`/api/seo/${id}/ai-citations-upload`, { method: "POST", body: JSON.stringify({ month, daily, pages, queries }) });
      setFail(Object.fromEntries(Object.entries(failRef.current).filter(([k]) => k !== "links")));
      setNotice(`Added ${filed.join("; ")}. Updating that section's note.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
      done("uploads");
      await load();
      return;
    }
    await load();
    // The section shows the new figures straight away; only its note is rewritten, not the whole summary.
    await writeNotes([...notes]);
    done("uploads");
    const report = await load();
    if (report) await saveMetrics(report, failRef.current);
    setNotice(`Added ${filed.join("; ")}. Section updated.`);
  }

  async function uploadCompetitor(competitor: string, files: File[]) {
    if (!files.length) return;
    setError(null);
    setPending((items) => [...items, "uploads"]);
    try {
      const rows = files.length ? (await Promise.all(files.map(async (f) => parseLinksCsv(await f.text()).rows))).flat() : [];
      if (!rows.length) throw new Error("That file has no linking websites Cream can read. Use Bing's Backlinks To Any Site download for the competitor.");
      await call(`/api/seo/${id}/competitor-links-upload`, { method: "POST", body: JSON.stringify({ month, competitor, rows }) });
      setNotice(`Added ${rows.length} websites linking to ${competitor}. Click Rewrite summary to update the Authority plan.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    }
    done("uploads");
    setCompetitorTarget(null);
    await load();
  }

  async function changeMonth(next: string) {
    if (next === month || !data) return;
    const { data: other } = await supabaseClient.from("social_reports").select("id").eq("project_id", id).eq("report_month", `${next}-01`).maybeSingle();
    if (other && other.id !== saved?.id) return setError(`There's already a report for ${monthName(next)}. Open it from the Reports tab.`);
    if (saved) {
      const keepTitle = title && title !== defaultTitle(data.clientName, month);
      const kpi = { ...saved.kpi, title: keepTitle ? title : defaultTitle(data.clientName, next) };
      await supabaseClient.from("social_reports").update({ report_month: `${next}-01`, kpi_data: kpi }).eq("id", saved.id);
    }
    router.replace(`/seo/${id}/report/${next}`);
  }

  if (!data)
    return error ? (
      <p className="p-6 text-sm text-rose-700">{error}</p>
    ) : (
      <div className="space-y-4 px-4 pt-4 sm:px-6 lg:px-8">
        <LoadingBlock className="h-16" label="Loading report" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="rounded-2xl border border-slate-200 bg-white p-5">
            <Skeleton animate />
          </div>
        ))}
      </div>
    );
  const { model: m, clientName: client, domain, narrative: nar } = data;
  const g = m.glance;
  const now = monthName(m.month);
  const nowShort = monthName(m.month, true);
  const prevShort = monthName(m.prev, true);
  // AI Search tables list 10 rows from the December 2026 report on; reports already generated keep 8.
  const aiRows = month >= "2026-12" ? 10 : 8;
  // A question naming the client itself always "names" it, so only questions without the brand are counted.
  const brandWords = [client, domain, domain.split(".")[0]].filter((w) => w && w.length > 2).map((w) => w.toLowerCase());
  const unbranded = (m.aiAnswers?.answers ?? []).filter((a) => !brandWords.some((w) => a.prompt.toLowerCase().includes(w)));
  const notes = nar?.notes ?? {};
  let n = 1;
  const crawl = m.crawl as {
    site?: Record<string, number> & { broken?: unknown[]; duplicateTitles?: unknown[] };
    ai?: { crawlers: { bot: string; owner: string; allowed: boolean }[]; llmsTxt: { found: boolean; links: number } };
    scores?: { websiteHealth: number; aiReadiness: number };
  } | null;
  const sc = crawl?.site;
  const wc = m.traffic?.websiteClicks;
  const appendix: (typeof m.allTerms)[] = [];
  // The PDF prints every keyword in one table that flows across pages.
  if (m.allTerms.length) appendix.push(m.allTerms);
  const trackedRow = (t: (typeof m.tracked)[number]) => [
    t.q,
    t.page ? path(t.page) : "–",
    t.before ?? "–",
    t.now == null ? <span key="n" className="text-slate-400">Not showing</span> : <Trend key="t" now={t.now} before={t.before} lowerIsBetter>{t.now}</Trend>,
    fmt(t.i),
  ];
  const termRow = (t: (typeof m.allTerms)[number]) => {
    const moved = t.before == null ? null : Math.round((t.before - t.p) * 10) / 10;
    return [
      t.q,
      /[\u0600-\u06ff]/.test(t.q) ? "Arabic" : "English",
      fmt(t.c),
      fmt(t.i),
      t.before ?? "–",
      t.p,
      moved === null ? <Pill key="n" d="NEW" /> : moved === 0 ? "–" : <span key="m" className={moved > 0 ? "font-semibold text-green-600" : "font-semibold text-rose-600"}>{moved > 0 ? `▲ ${moved}` : `▼ ${Math.abs(moved)}`}</span>,
    ];
  };
  const busy = pending.length > 0;
  const writing = pending.includes("narrative");
  // A new report stays empty until Generate report is clicked, even if this month's data was pulled before.
  const hideData = saved?.kpi.draft === true && !started;
  const generatedAny = !hideData && !!(m.range || m.traffic || m.crawl || m.ai || m.links || m.authority);
  const st = (groups: string[], has: boolean): Status => (groups.some((x) => pending.includes(x)) ? "loading" : hideData ? "empty" : has || generatedAny ? "ready" : "empty");
  // Optional sources that simply aren't set up (no AI questions) are not problems.
  const shownFailures = Object.entries(failures).filter(([k, v]) => !(k === "links" && m.links) && !(k === "ai_answers" && /No AI questions/.test(v)));
  const reportTitle = liveTitle(title, defaultTitle(client, month), month, m.range?.endDate);

  return (
    <WritingContext.Provider value={writing}>
    <div className="report-root px-4 pb-10 pt-4 sm:px-6 lg:px-8 print:p-0">
      <style>{`
        .print-bg { display: none; }
        .print-frame > thead, .print-frame > tfoot { display: none; }
        .print-frame, .print-frame > tbody, .print-frame > tbody > tr, .print-frame > tbody > tr > td { display: block; }
        @media print {
          /* A4 portrait, flowing from page to page, on the invoices' cream background. */
          @page { size: A4; margin: 0; }
          html { font-size: 11.5px; }
          html, body { background: #F5EDE1 !important; }
          /* Only the report prints: hide the app around it and let its containers grow to full length. */
          body *:not(:has(.report-root)):not(.report-root):not(.report-root *) { display: none !important; }
          *:has(.report-root) { display: block !important; overflow: visible !important; height: auto !important; min-height: 0 !important; max-height: none !important; position: static !important; margin: 0 !important; padding: 0 !important; width: auto !important; transform: none !important; background: transparent !important; }
          .report-root { padding: 0 !important; font-family: Lato, "Helvetica Neue", Arial, sans-serif; color: #2B2118; }
          .no-print { display: none !important; }
          .print-only { display: block !important; }
          .print-bg { display: block; position: fixed; inset: 0; background: #F5EDE1; z-index: -1; }
          /* Repeating blank header and footer rows give every page a top and bottom margin. */
          .print-frame { display: table !important; width: 100%; border-collapse: collapse; }
          .print-frame > thead { display: table-header-group !important; }
          .print-frame > tfoot { display: table-footer-group !important; }
          .print-frame > tbody { display: table-row-group !important; }
          .print-frame > tbody > tr { display: table-row !important; }
          .print-frame > tbody > tr > td { display: table-cell !important; padding: 0 12mm !important; }
          .report-page { margin: 0 0 5mm !important; padding: 6mm !important; border: 1px solid #D9CEBB !important; border-radius: 8px !important; background: #FFFFFF !important; break-inside: auto; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
          .rp-title, .rp-kicker, h2, h3 { break-after: avoid; }
          .rp-stat, .rp-kpi, .rp-box, tr { break-inside: avoid; }
          .rp-table thead tr { background: #E9DFCC !important; }
          .rp-table-wrap { overflow: visible !important; }
          .rp-box { background: #F5EDE1 !important; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>
      <div className="print-bg" aria-hidden />
      <table className="print-frame w-full">
        <thead>
          <tr>
            <td>
              <div style={{ height: "12mm" }} />
            </td>
          </tr>
        </thead>
        <tfoot>
          <tr>
            <td>
              <div style={{ height: "12mm" }} />
            </td>
          </tr>
        </tfoot>
        <tbody>
          <tr>
            <td>

      {readOnly ? (
        <div className="no-print mb-4 rounded-2xl border border-slate-200 bg-white p-5">
          <a href={`/seo/view/${shareToken}?tab=reports`} className="text-sm text-slate-500 hover:text-brand-olive">
            ← All reports
          </a>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-slate-900">{reportTitle}</h1>
              <p className="text-sm text-slate-500">
                Prepared by Mutant Media · compared with {monthName(m.prev)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const before = document.title;
                document.title = reportTitle;
                window.print();
                document.title = before;
              }}
              className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90"
            >
              Download PDF
            </button>
          </div>
        </div>
      ) : (
        <>
      <div className="no-print mb-3 flex items-center gap-2 text-sm">
        <Link href="/seo" className="text-slate-500 hover:text-brand-olive">
          SEO &amp; GEO
        </Link>
        <span className="text-slate-300">/</span>
        <Link href={`/seo/${id}`} className="text-slate-500 hover:text-brand-olive">
          {client}
        </Link>
        <span className="text-slate-300">/</span>
        <Link href={`/seo/${id}?tab=quarterly`} className="text-slate-500 hover:text-brand-olive">
          Reports
        </Link>
      </div>
      <div className="no-print mb-4 rounded-2xl border border-slate-200 bg-white p-5">
        {editingTitle !== null ? (
          <form
            className="mt-1 flex max-w-2xl gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void saveTitle(editingTitle);
            }}
          >
            <input autoFocus value={editingTitle} onChange={(e) => setEditingTitle(e.target.value)} className="h-10 w-full rounded-lg border border-slate-300 px-3 text-base font-semibold text-slate-900 focus:border-brand-olive focus:outline-none" />
            <button type="submit" className="rounded-full bg-brand-brown px-4 text-sm font-semibold text-white">
              Save
            </button>
            <button type="button" onClick={() => setEditingTitle(null)} className="px-2 text-sm font-semibold text-slate-500">
              Cancel
            </button>
          </form>
        ) : (
          <div className="mt-1 flex items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-900">{reportTitle}</h1>
            <button type="button" aria-label="Rename report" onClick={() => setEditingTitle(reportTitle)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </button>
          </div>
        )}
        <p className="text-sm text-slate-500">
          Period {periodLabel(month, m.range?.endDate)} · compared with {monthName(m.prev)}
          {m.range ? ` · Google data ${m.range.startDate} to ${m.range.endDate}` : ""}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <MonthPicker value={month} disabled={busy} onChange={(next) => void changeMonth(next)} className="w-52" />
          <input ref={fileInput} type="file" accept=".csv,text/csv" multiple className="hidden" onChange={(event) => { void uploadFiles(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
          <input ref={competitorInput} type="file" accept=".csv,text/csv" multiple className="hidden" onChange={(event) => { if (competitorTarget) void uploadCompetitor(competitorTarget, Array.from(event.target.files ?? [])); event.target.value = ""; }} />
          <button type="button" disabled={busy} onClick={() => { setUploadFrom("citations"); fileInput.current?.click(); }} title="Bing Webmaster Tools, AI Performance: the chart (Download) and Pages and Grounding Queries (Download all), as CSV." className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">
            {pending.includes("uploads") && uploadFrom === "citations" ? "Reading files…" : "Upload AI citations"}
          </button>
          <button type="button" disabled={busy} onClick={() => { setUploadFrom("backlinks"); fileInput.current?.click(); }} title="Optional. Bing Webmaster Tools, Backlinks: Domains, Download all (CSV), or Search Console, Links: Top linking sites, Export (CSV). Adds this month's new and lost linking websites on top of the automatic web link graph." className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">
            {pending.includes("uploads") && uploadFrom === "backlinks" ? "Reading files…" : "Upload backlinks"}
          </button>
          {m.links && m.links.spamDomains > 0 && (
            <button
              type="button"
              onClick={async () => {
                const { data: s } = await supabaseClient.auth.getSession();
                window.location.href = `/api/seo/${id}/disavow?month=${month}&token=${encodeURIComponent(s.session?.access_token ?? "")}`;
              }}
              className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50"
            >
              Disavow file
            </button>
          )}
          <div className="flex-1" />
          {/* After the first generation, each section is refreshed from its own button below. */}
          {!generatedAny && (
            <button type="button" disabled={busy} onClick={() => void generate()} className={`rounded-full px-5 py-2 text-sm font-semibold disabled:opacity-60 ${generatedAny ? "border border-slate-300 bg-white text-slate-900 hover:bg-slate-50" : "bg-brand-brown text-white hover:opacity-90"}`}>
              {busy && pending.some((x) => x !== "narrative") ? "Generating…" : generatedAny ? "Refresh data" : "Generate report"}
            </button>
          )}
          {generatedAny && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                const before = document.title;
                document.title = reportTitle;
                window.print();
                document.title = before;
              }}
              className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              Download PDF
            </button>
          )}
        </div>

        {(generatedAny || pending.some((x) => x !== "uploads")) && (
          <div className="mt-4 flex flex-wrap gap-2">
            {[...GROUPS, "narrative"].map((key) => (
              <button
                type="button"
                key={key}
                disabled={busy}
                onClick={() => void refreshOne(key)}
                title={key === "narrative" ? "Rewrite the summary only" : `Refresh ${GROUP_LABEL[key]} only`}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition enabled:hover:ring-1 enabled:hover:ring-slate-300 disabled:cursor-default ${pending.includes(key) ? "bg-slate-100 text-slate-600" : shownFailures.some(([k]) => k === key) ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-green-600"}`}
              >
                {pending.includes(key) ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-slate-300 border-t-brand-brown" /> : shownFailures.some(([k]) => k === key) ? "!" : "✓"}
                {GROUP_LABEL[key]}
              </button>
            ))}
          </div>
        )}
        {!generatedAny && !busy && <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">No data yet. Click Generate report to pull Search Console, Analytics, the site check, links and AI answers for {monthName(month)}. Each section fills in as its data arrives.</p>}
        {shownFailures.length > 0 && !busy && (
          <ul className="mt-3 space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {shownFailures.map(([k, v]) => (
              <li key={k}>
                <strong>{GROUP_LABEL[k] ?? k}:</strong> {v}
              </li>
            ))}
          </ul>
        )}
        {nar && !busy && (nar.problems?.length ? (
          <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            <strong>Check these numbers before sending:</strong> the fact check could not match them to the data.
            <ul className="mt-1 list-disc pl-5">
              {nar.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        ) : nar.checked ? (
          <p className="mt-3 text-xs font-semibold text-green-600">✓ Every number in the written sections was checked against the data.</p>
        ) : null)}
        {notice && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}
        {error && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      </div>

        </>
      )}
      {/* Section shortcuts: desktop only; on phones the report just scrolls. */}
      <nav className="no-print sticky top-0 z-10 -mx-1 mb-4 hidden gap-1.5 overflow-x-auto bg-[#F4EEE4]/95 px-1 py-2 backdrop-blur md:flex">
        {[
          ["overview", "Overview"],
          ["glance", "At a glance"],
          ["delivered", "Delivered"],
          ["ai", "AI Search"],
          ["google", "Google Search"],
          ["tracked", "Tracked keywords"],
          ["traffic", "Traffic and leads"],
          ["authority", "Links and authority"],
          ["health", "Website health"],
          ["next", "Findings and priorities"],
          ["terms", "All keywords"],
        ].map(([anchor, label]) => (
          <a key={anchor} href={`#${anchor}`} onClick={(e) => { e.preventDefault(); jumpTo(anchor); }} className="whitespace-nowrap rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-brand-olive hover:text-brand-olive">
            {label}
          </a>
        ))}
      </nav>

      <div>
        {/* Cover (PDF only) */}
        <section className="print-only mb-[6mm] hidden">
          <div className="mb-3 h-1 w-14" style={{ background: "#6B6F3A" }} />
          <p className="text-[10px] font-bold uppercase tracking-[0.25em]" style={{ color: "#6B6F3A" }}>
            Prepared for {client}
          </p>
          <h1 className="mt-1 text-[26px] font-bold leading-tight" style={{ color: "#2B2118" }}>
            {reportTitle}
          </h1>
          <p className="mt-2 max-w-[85%] text-[11px] leading-relaxed" style={{ color: "#3D342A" }}>
            {now} performance for {domain || client}: AI visibility, Google search, tracked keywords, website traffic and leads, links and authority, and website health, compared with {monthName(m.prev)}.
          </p>
          <p className="mt-2 text-[10px]" style={{ color: "#8A8274" }}>
            Prepared by Mutant Media · info@mutant.ae · www.mutant.ae
          </p>
        </section>

        {/* Overview */}
        <Page id="overview" kicker={`${now} · compared with ${monthName(m.prev)}`} title="Overview" section="Overview" n={++n} client={client} status={st(["search"], !!m.range)}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4 print:gap-2">
            <Kpi icon="spark" tile="bg-brand-olive" circle="bg-brand-olive-tint/60" label="Times AI answers cited the site" now={g.citations[1]} before={g.citations[0]} prev={prevShort} />
            <Kpi icon="ai" tile="bg-amber-500" circle="bg-amber-100/70" label="Impressions in Google AI features" now={g.aiImpressions[1]} before={g.aiImpressions[0]} prev={prevShort} />
            <Kpi icon="pages" tile="bg-blue-500" circle="bg-blue-100/70" label="Pages shown in AI answers" now={g.aiPages[1]} before={g.aiPages[0]} prev={prevShort} />
            <Kpi icon="chat" tile="bg-orange-500" circle="bg-orange-100/70" label="Questions people asked that showed the site" now={m.askedCount[1]} before={m.askedCount[0]} prev={prevShort} />
            <Kpi icon="click" tile="bg-brand-olive" circle="bg-brand-olive-tint/60" label="Google clicks" now={g.clicks[1]} before={g.clicks[0]} prev={prevShort} />
            <Kpi icon="eye" tile="bg-amber-500" circle="bg-amber-100/70" label="Google impressions" now={g.impressions[1]} before={g.impressions[0]} prev={prevShort} note={g.position[1] != null ? `Average position ${g.position[1]}` : undefined} />
            <Kpi icon="search" tile="bg-blue-500" circle="bg-blue-100/70" label="Keywords showing the site" now={g.terms[1]} before={g.terms[0]} prev={prevShort} note={m.newTermCount !== undefined ? `${fmt(m.newTermCount)} new keywords in ${nowShort}` : `${fmt(g.top10[1])} in Google's top 10`} />
            <Kpi icon="link" tile="bg-orange-500" circle="bg-orange-100/70" label="Backlinks" now={g.backlinks[1]} before={g.backlinks[0]} prev={prevShort} note={`${fmt(m.links?.cleanLinkingDomains)} referring domains`} />
            <Kpi icon="target" tile="bg-brand-olive" circle="bg-brand-olive-tint/60" label="Tracked keywords in Google's top 10" shown={m.tracked.length ? `${fmt(g.trackedTop10[1])} of ${m.tracked.length}` : "–"} now={g.trackedTop10[1]} before={g.trackedTop10[0]} prev={prevShort} note={m.tracked.length ? `${fmt(g.trackedTop3[1])} in the top 3` : undefined} />
            <Kpi icon="visits" tile="bg-amber-500" circle="bg-amber-100/70" label="Website visits" now={g.sessions[1]} before={g.sessions[0]} prev={prevShort} note={m.traffic ? `${m.traffic.totals.engagementRate}% engaged` : undefined} />
            <Kpi icon="lead" tile="bg-blue-500" circle="bg-blue-100/70" label="Leads and website clicks" now={(g.leads[1] ?? 0) + (g.websiteClicks[1] ?? 0)} before={g.leads[0] != null || g.websiteClicks[0] != null ? (g.leads[0] ?? 0) + (g.websiteClicks[0] ?? 0) : null} prev={prevShort} note={`${fmt(g.leads[1])} leads (forms and purchases)${wc ? ` · WhatsApp ${fmt(wc.whatsapp)} · email ${fmt(wc.email)} · call ${fmt(wc.call)} · address ${fmt(wc.address)} · social ${fmt(wc.social)}${wc.unsorted ? ` · other contact ${fmt(wc.unsorted)}` : ""}` : ""}`} />
            <Kpi icon="link" tile="bg-orange-500" circle="bg-orange-100/70" label="Authority Index (0 to 100)" now={g.authority[1]} before={g.authority[0]} prev={prevShort} shown={g.authority[1] == null && m.authority?.release ? (m.authority.domains[0]?.pending ? UPDATING : UNRANKED) : undefined} note={`${fmt(g.linking[1])} websites link to the site`} />
          </div>
          <div className="mt-5 grid gap-5 lg:grid-cols-[3fr_2fr] print:grid-cols-[3fr_2fr]">
            <div>
              <p className="rp-kicker text-xs font-semibold uppercase tracking-wide text-slate-500">Where things stand</p>
              <div className="mt-2 text-sm leading-relaxed text-slate-600 print:text-[10px]">{writing ? <TextLines lines={4} /> : (nar?.summary ?? (readOnly ? "" : "Click Write summary to draft this section from the figures."))}</div>
            </div>
            <div className="rp-box rounded-xl border border-slate-200 bg-slate-50 p-5">
              <p className="rp-box-kicker text-xs font-semibold uppercase tracking-wide text-slate-500">The bottom line</p>
              <div className="mt-2 text-sm leading-relaxed text-slate-900 print:text-[10px]">{writing ? <TextLines lines={3} /> : (nar?.bottomLine ?? (readOnly ? "" : "Written from the figures when you click Write summary."))}</div>
            </div>
          </div>
        </Page>

        {/* Month at a glance */}
        <Page id="glance" kicker={`${prevShort} vs ${nowShort}`} title="The Month at a Glance" section="Month at a Glance" n={++n} client={client} status={st(["search"], !!m.range)}>
          <Table
            head={["Metric", monthName(m.prev).split(" ")[0], now.split(" ")[0], "Change", "Direction"]}
            align={["l", "r", "r", "r", "l"]}
            rows={[
              ["Clicks", fmt(g.clicks[0]), fmt(g.clicks[1]), <Chg key="cclicks" now={g.clicks[1]} before={g.clicks[0]} />, <Pill key="a" d={dirOf(g.clicks[0], g.clicks[1])} />],
              ["Impressions", fmt(g.impressions[0]), fmt(g.impressions[1]), <Chg key="cimpressions" now={g.impressions[1]} before={g.impressions[0]} />, <Pill key="b" d={dirOf(g.impressions[0], g.impressions[1])} />],
              ["Click-through rate", `${g.ctr[0] ?? "–"}%`, `${g.ctr[1] ?? "–"}%`, <Chg key="cctr" now={g.ctr[1]} before={g.ctr[0]} text={g.ctr[0] != null && g.ctr[1] != null ? `${(g.ctr[1]! - g.ctr[0]!).toFixed(1)} pt` : undefined} />, <Pill key="c" d={dirOf(g.ctr[0], g.ctr[1])} />],
              ["Average position (lower ranks higher)", g.position[0] ?? "–", g.position[1] ?? "–", <Chg key="cpos" now={g.position[1]} before={g.position[0]} lowerIsBetter text={g.position[0] && g.position[1] ? (g.position[1] - g.position[0]).toFixed(1) : undefined} />, <Pill key="d" d={dirOf(g.position[0], g.position[1], true)} />],
              ["Keywords showing the site", fmt(g.terms[0]), fmt(g.terms[1]), <Chg key="cterms" now={g.terms[1]} before={g.terms[0]} />, <Pill key="e" d={dirOf(g.terms[0], g.terms[1])} />],
              ["Tracked keywords in the top 10", fmt(g.trackedTop10[0]), fmt(g.trackedTop10[1]), <Chg key="ctt10" now={g.trackedTop10[1]} before={g.trackedTop10[0]} />, <Pill key="tt10" d={dirOf(g.trackedTop10[0], g.trackedTop10[1])} />],
              ["Tracked keywords in the top 3", fmt(g.trackedTop3[0]), fmt(g.trackedTop3[1]), <Chg key="ctt3" now={g.trackedTop3[1]} before={g.trackedTop3[0]} />, <Pill key="tt3" d={dirOf(g.trackedTop3[0], g.trackedTop3[1])} />],
              ["Keywords in the top 10", fmt(g.top10[0]), fmt(g.top10[1]), <Chg key="ctop10" now={g.top10[1]} before={g.top10[0]} />, <Pill key="f" d={dirOf(g.top10[0], g.top10[1])} />],
              ["Keywords in the top 3", fmt(g.top3[0]), fmt(g.top3[1]), <Chg key="ctop3" now={g.top3[1]} before={g.top3[0]} />, <Pill key="g" d={dirOf(g.top3[0], g.top3[1])} />],
              ["Arabic keywords", fmt(g.arabic[0]), fmt(g.arabic[1]), <Chg key="carabic" now={g.arabic[1]} before={g.arabic[0]} />, <Pill key="h" d={dirOf(g.arabic[0], g.arabic[1])} />],
              ["Times AI answers cited the site", fmt(g.citations[0]), fmt(g.citations[1]), <Chg key="ccitations" now={g.citations[1]} before={g.citations[0]} />, <Pill key="z" d={dirOf(g.citations[0], g.citations[1])} />],
              ["Impressions in Google AI features", fmt(g.aiImpressions[0]), fmt(g.aiImpressions[1]), <Chg key="caiImpressions" now={g.aiImpressions[1]} before={g.aiImpressions[0]} />, <Pill key="i" d={dirOf(g.aiImpressions[0], g.aiImpressions[1])} />],
              ["Pages shown in Google AI features", fmt(g.aiPages[0]), fmt(g.aiPages[1]), <Chg key="caiPages" now={g.aiPages[1]} before={g.aiPages[0]} />, <Pill key="j" d={dirOf(g.aiPages[0], g.aiPages[1])} />],
              ["Website visits", fmt(g.sessions[0]), fmt(g.sessions[1]), <Chg key="csessions" now={g.sessions[1]} before={g.sessions[0]} />, <Pill key="k" d={dirOf(g.sessions[0], g.sessions[1])} />],
              ["Leads (forms and purchases)", fmt(g.leads[0]), fmt(g.leads[1]), <Chg key="cleads" now={g.leads[1]} before={g.leads[0]} />, <Pill key="l" d={dirOf(g.leads[0], g.leads[1])} />],
              ["Website clicks (WhatsApp, email, call, address, socials)", fmt(g.websiteClicks[0]), fmt(g.websiteClicks[1]), <Chg key="cwebsiteClicks" now={g.websiteClicks[1]} before={g.websiteClicks[0]} />, <Pill key="m" d={dirOf(g.websiteClicks[0], g.websiteClicks[1])} />],
              ["Website health score", "–", crawl?.scores ? `${crawl.scores.websiteHealth}%` : "–", "", <Pill key="n" d="BASELINE" />],
              ["Authority Index (0 to 100)", fmt(g.authority[0]), g.authority[1] == null && m.authority?.release ? (m.authority.domains[0]?.pending ? UPDATING : UNRANKED) : fmt(g.authority[1]), <Chg key="cauth" now={g.authority[1]} before={g.authority[0]} text={g.authority[0] != null && g.authority[1] != null ? `${g.authority[1]! - g.authority[0]! >= 0 ? "+" : ""}${g.authority[1]! - g.authority[0]!}` : ""} />, <Pill key="o" d={dirOf(g.authority[0], g.authority[1])} />],
              ["Websites linking to the site (excluding spam)", fmt(g.linking[0]), fmt(g.linking[1]), <Chg key="clinking" now={g.linking[1]} before={g.linking[0]} />, <Pill key="p" d={dirOf(g.linking[0], g.linking[1])} />],
              ["Spam linking domains found", fmt(g.spam[0]), fmt(g.spam[1]), "", <Pill key="q" d={g.spam[1] ? "CHECK" : "LEVEL"} />],
            ]}
          />
        </Page>

        {/* Deliverables */}
        <Page id="delivered" kicker="Deliverables" title={`What We Delivered in ${monthName(m.month, false).split(" ")[0]}`} section="Deliverables" n={++n} client={client} status={st(["search"], !!m.range)}>
          <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
            <Stat value={`${m.deliverables.filter((d) => d.content_type !== "press_release").length}${m.target ? ` of ${m.target}` : ""}`} label={`Articles published in ${nowShort}${m.target ? ` (monthly target: ${m.target})` : ""}`} />
            <Stat value={String(m.deliverables.filter((d) => d.content_type === "press_release").length)} label="News releases published" />
            <Stat value={fmt(sc?.sitemapPages)} label="Pages live, all in the sitemap" />
            <Stat value={fmt(g.terms[1])} label="Keywords showing the site" dark />
          </div>
          <Table
            head={["Published", "Article or news release", "Type", "Google (clicks · impressions · position)"]}
            align={["l", "l", "l", "r"]}
            rows={m.deliverables.slice(0, 12).map((d) => [new Date(d.scheduled_date).toLocaleDateString("en-GB", { day: "numeric", month: "short" }), d.title, d.content_type === "press_release" ? "News release" : "Article", d.gsc ? cmp(d.gsc) : "Not in the data yet"])}
          />
          <Note text={notes.deliverables} />
        </Page>

        {/* AI citations */}
        <Page id="ai" kicker="AI Search" title="Cited in AI Answers" section="AI Search" n={m.citations ? ++n : n} client={client} status={pending.includes("uploads") ? "loading" : hideData ? "empty" : "ready"} className={m.citations ? "" : "no-print"}>
          {m.citations ? (
            <>
              <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
                <Stat value={`${fmt(g.citations[0])} → ${fmt(g.citations[1])}`} label={`Times AI answers cited the site (${prevShort} to ${nowShort})`} dark />
                <Stat value={fmt(m.citations.daily.filter((d) => d.citations > 0).length)} label={`Days in ${nowShort} with at least one citation`} />
                <Stat value={fmt(m.citations.pages?.length)} label="Pages cited as a source" />
                <Stat value={fmt(m.citations.queries?.length)} label="Searches that led AI to the site" />
              </div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Citations per day</p>
              <div className="mb-4 flex h-28 items-end gap-[3px] print:h-[26mm]">
                {(() => {
                  const max = Math.max(...m.citations.daily.map((d) => d.citations), 1);
                  return m.citations.daily.map((d) => (
                    <div key={d.date} title={`${d.date}: ${d.citations} citations`} className="rp-bar-now flex-1 rounded-t bg-brand-olive" style={{ height: `${Math.max((d.citations / max) * 100, d.citations ? 4 : 1)}%`, opacity: d.citations ? 1 : 0.25 }} />
                  ));
                })()}
              </div>
              <div className={`grid gap-4 ${m.citations.queries?.length ? "lg:grid-cols-2 print:grid-cols-2" : ""}`}>
                <Table head={["Most cited pages", "Citations"]} align={["l", "r"]} rows={(m.citations.pages ?? []).slice(0, aiRows).map((p) => [path(p.url), fmt(p.citations)])} />
                {!!m.citations.queries?.length && <Table head={["Search that led AI to the site", "Citations", "Share"]} align={["l", "r", "r"]} rows={m.citations.queries.slice(0, aiRows).map((q) => [q.q, fmt(q.citations), q.share ?? "–"])} />}
              </div>
              <Note text={notes.citations} />
            </>
          ) : (
            <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
              {readOnly ? `No AI citation data for ${now}.` : `No AI citation data for ${now} yet. In Bing Webmaster Tools, AI Performance, set the dates to ${now}, then download the chart (Download) and the Pages and Grounding Queries lists (Download all) as CSV, and add them with Upload AI citations.`}
            </p>
          )}
        </Page>

        {/* AI search */}
        <Page kicker="AI Search" title="AI Search Visibility" section="AI Search" n={++n} client={client} status={st(["ai", "answers"], !!m.ai)}>
          <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
            <Stat value={`${fmt(g.aiImpressions[0])} → ${fmt(g.aiImpressions[1])}`} label="Impressions in Google AI features (AI Overviews and AI Mode)" />
            <Stat value={fmt(m.ai?.pageCount)} label="Pages shown in AI features" />
            <Stat value={fmt(m.ai?.arabicPageCount)} label={`Arabic pages shown (${fmt(m.ai?.arabicImpressions)} impr.)`} />
            <Stat value={fmt(m.askedCount[1])} label="Questions people asked that showed the site" dark />
          </div>
          <div className="grid gap-4 lg:grid-cols-2 print:grid-cols-2">
            <Table head={["Top pages in Google AI features", "Impr."]} align={["l", "r"]} rows={mergePages(m.ai?.pages ?? []).slice(0, aiRows).map((p) => [p.path, fmt(p.i)])} />
            {m.aiQueries.length ? (
              <Table head={["What people searched that showed the site in AI answers", "Impr."]} align={["l", "r"]} rows={m.aiQueries.slice(0, aiRows).map((t) => [t.q, fmt(t.i)])} />
            ) : (
              <Table head={["Questions people asked Google that showed the site", "Impr.", "Position"]} align={["l", "r", "r"]} rows={m.askedSearches.slice(0, aiRows).map((t) => [t.q, fmt(t.i), t.p])} />
            )}
          </div>
          {pending.includes("answers") ? (
            <div className="mt-4 space-y-2 rounded-xl border border-slate-100 p-3"><TextLines lines={4} /></div>
          ) : m.aiAnswers?.answers.length ? (
            <div className="mt-4">
              <Table head={["Question asked to an AI assistant", "Named?"]} rows={m.aiAnswers.answers.slice(0, 10).map((a) => [a.prompt, a.named === null ? "Error" : a.named ? "Named" : `Not yet${a.competitorsNamed.length ? `; names ${a.competitorsNamed.join(", ")}` : ""}`])} />
            </div>
          ) : null}
          <Note text={notes.ai} />
        </Page>

        {/* AI search health */}
        <Page kicker="AI Search" title="AI Search Health" section="AI Search" n={++n} client={client} status={st(["health"], !!m.crawl)}>
          <div className="grid gap-5 lg:grid-cols-[minmax(240px,1fr)_2fr_2fr] print:grid-cols-[minmax(150px,1fr)_2fr_2fr]">
            <Gauge icon="ai" tile="bg-blue-500" circle="bg-blue-100/70" label="AI readiness score" value={crawl?.scores?.aiReadiness} note="How easily AI can read and cite the site" />
            <Table
              head={["Check", "Result", "Status"]}
              rows={[
                ["llms.txt summary for AI", crawl?.ai?.llmsTxt.found ? `Live, ${crawl.ai.llmsTxt.links} links` : "Missing", crawl?.ai?.llmsTxt.found ? "✓" : "✗"],
                ["Pages with structured data", `${fmt(sc?.structuredData)} of ${fmt(sc?.pagesLoad)}`, sc && sc.structuredData === sc.pagesLoad ? "✓" : "◐"],
                ["Business details marked up", `${fmt(sc?.businessMarkup)} pages`, sc?.businessMarkup ? "✓" : "✗"],
                ["FAQ answers marked up", `${fmt(sc?.faqMarkup)} pages`, sc?.faqMarkup ? "✓" : "◐"],
                ["Articles marked up as articles", `${fmt(sc?.articleMarkup)} pages`, sc?.articleMarkup ? "✓" : "◐"],
                ["Arabic pages", fmt(sc?.arabicPages), sc?.arabicPages ? "✓" : "–"],
              ]}
            />
            <Table head={["AI crawler in robots.txt", "Owner", "Status"]} rows={(crawl?.ai?.crawlers ?? []).map((c) => [c.bot, c.owner, c.allowed ? "✓ Allowed" : "✗ Blocked"])} />
          </div>
          <Note text={notes.aiHealth} />
        </Page>

        {/* Google search */}
        <Page id="google" kicker="Google Search" title={`Google Search: ${prevShort} vs ${nowShort}`} section="Google Search" n={++n} client={client} status={st(["search"], !!m.range)}>
          <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
            <Stat value={`${fmt(g.clicks[0])} → ${fmt(g.clicks[1])}`} label="Clicks" />
            <Stat value={`${fmt(g.impressions[0])} → ${fmt(g.impressions[1])}`} label="Impressions" />
            <Stat value={`${g.ctr[0] ?? "–"}% → ${g.ctr[1] ?? "–"}%`} label="Average CTR" />
            <Stat value={`${g.position[0] ?? "–"} → ${g.position[1] ?? "–"}`} label="Average position" />
          </div>
          <Table
            head={["Keyword", "Type", `${prevShort} (clicks · impr. · position)`, `${nowShort} (clicks · impr. · position)`]}
            align={["l", "l", "r", "r"]}
            rows={m.topTerms.slice(0, 11).map((t) => [t.q, t.brand ? "Brand" : t.arabic ? "Topic, Arabic" : "Topic", cmp(t.before), cmpNow(t, t.before)])}
          />
          <Note text={notes.search} />
        </Page>

        {/* Tracked searches */}
        {(m.tracked.length > 0 || st(["search"], false) !== "ready") && (
          <>
            <Page id="tracked" kicker="Google Search" title={`Tracked Keywords: ${m.tracked.length || "–"} Money Keywords`} section="Tracked Keywords" n={++n} client={client} status={st(["search"], !!m.range)} >
              <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
                <Stat value={`${fmt(g.trackedTop10[0])} → ${fmt(g.trackedTop10[1])}`} label={`In Google's top 10 (${prevShort} to ${nowShort})`} dark />
                <Stat value={`${fmt(g.trackedTop3[0])} → ${fmt(g.trackedTop3[1])}`} label="In Google's top 3" />
                <Stat value={fmt(m.tracked.filter((t) => t.now != null && t.before != null && t.now < t.before).length)} label="Moved up this month" />
                <Stat value={fmt(m.tracked.filter((t) => t.now == null).length)} label="Not showing yet" />
              </div>
              <Table head={["Tracked keyword", "Page that should rank", `Position ${prevShort}`, `Position ${nowShort}`, `Impr. ${nowShort}`]} align={["l", "l", "r", "r", "r"]} rows={m.tracked.map((t) => trackedRow(t))} />
              <Note text={notes.tracked} />
            </Page>
          </>
        )}

        {/* Six months */}
        <Page kicker="Six-Month Traffic" title="Six Months of Search Traffic" section="Six-Month Traffic" n={++n} client={client} status={st(["search"], !!m.range)}>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Google impressions by month</p>
          <div className="mb-5 flex items-end gap-3">
            {m.six.map((s) => {
              const max = Math.max(...m.six.map((x) => x.impressions ?? 0), 1);
              return (
                <div key={s.month} className="flex flex-1 flex-col items-center">
                  <span className="mb-1 text-sm font-semibold text-slate-800 tabular-nums">{fmt(s.impressions)}</span>
                  <div className="flex h-44 w-full items-end print:h-[38mm]">
                    <div className={`w-full rounded-t-lg ${s.month === m.month ? "rp-bar-now bg-brand-olive" : "rp-bar bg-slate-300"}`} style={{ height: `${Math.max(((s.impressions ?? 0) / max) * 100, 1)}%` }} />
                  </div>
                  <span className="mt-2 text-xs text-slate-500">
                    {monthName(s.month, true)} · {fmt(s.clicks)} clicks
                  </span>
                </div>
              );
            })}
          </div>
          <Table
            head={["Month", "Google clicks", "Google impressions", "Average position", "AI feature impressions"]}
            align={["l", "r", "r", "r", "r"]}
            rows={m.six.map((s) => [monthName(s.month), fmt(s.clicks), fmt(s.impressions), s.position ?? "–", fmt(s.ai)])}
          />
          <Note text={notes.sixMonths} />
        </Page>

        {/* Keywords */}
        <Page kicker="New Keywords" title={`New Keywords in ${now.split(" ")[0]}`} section="New Keywords" n={++n} client={client} status={st(["search"], !!m.range)}>
          <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
            <Stat value={fmt(m.newTermCount)} label={`Keywords with impressions in ${nowShort} and none in ${prevShort}`} />
            <Stat value={fmt(m.newTermsTop10)} label="Of the new terms already in Google's top 10" />
            <Stat value={fmt(m.newTermsArabic)} label="Of the new terms are Arabic" />
            <Stat value={`${fmt(g.top10[0])} → ${fmt(g.top10[1])}`} label="Terms in the top 10" />
          </div>
          <div className="grid gap-4 lg:grid-cols-2 print:grid-cols-2">
            <Table head={["New keyword", "Impr.", "Position"]} align={["l", "r", "r"]} rows={m.newTerms.slice(0, 11).map((t) => [t.q, fmt(t.i), t.p])} />
            <Table head={["Terms that moved up", prevShort, nowShort]} align={["l", "r", "r"]} rows={m.climbers.slice(0, 11).map((t) => [t.q, t.before, <Trend key="t" now={t.now} before={t.before} lowerIsBetter>{t.now}</Trend>])} />
          </div>
          <Note text={notes.keywords} />
        </Page>

        {/* Top pages */}
        <Page kicker="Google Search" title="Top Pages in Google" section="Google Search" n={++n} client={client} status={st(["search"], !!m.range)}>
          <Table head={["Page", `${prevShort} (clicks · impr. · position)`, `${nowShort} (clicks · impr. · position)`]} align={["l", "r", "r"]} rows={m.topPages.slice(0, 13).map((p) => [path(p.url), cmp(p.before), cmpNow(p, p.before)])} />
          <Note text={notes.pages} />
        </Page>

        {/* Traffic */}
        <Page id="traffic" kicker="Website Traffic" title="Where Visitors Came From" section="Website Traffic" n={++n} client={client} status={st(["traffic"], !!m.traffic)}>
          <div className="grid gap-5 lg:grid-cols-[3fr_2fr] print:grid-cols-[3fr_2fr]">
            <Table
              head={["Channel", "Visits", "Engaged", "Average time"]}
              align={["l", "r", "r", "r"]}
              rows={[
                ["Total", fmt(m.traffic?.totals.sessions), `${m.traffic?.totals.engagementRate ?? "–"}%`, `${Math.floor((m.traffic?.totals.avgSeconds ?? 0) / 60)}m ${(m.traffic?.totals.avgSeconds ?? 0) % 60}s`],
                ...(m.traffic?.channels ?? []).slice(0, 9).map((c) => [c.channel, fmt(c.sessions), `${c.engagementRate}%`, `${Math.floor(c.avgSeconds / 60)}m ${c.avgSeconds % 60}s`]),
              ]}
            />
            <Table
              head={["Leads and website clicks", prevShort, nowShort]}
              align={["l", "r", "r"]}
              rows={[
                ["Leads: forms and purchases", fmt(m.trafficBefore?.leads), fmt(m.traffic?.leads)],
                ["WhatsApp clicks", fmt(m.trafficBefore?.websiteClicks.whatsapp), fmt(wc?.whatsapp)],
                ["Email clicks", fmt(m.trafficBefore?.websiteClicks.email), fmt(wc?.email)],
                ["Call clicks", fmt(m.trafficBefore?.websiteClicks.call), fmt(wc?.call)],
                ["Address (directions) clicks", fmt(m.trafficBefore?.websiteClicks.address), fmt(wc?.address)],
                ["Social profile clicks", fmt(m.trafficBefore?.websiteClicks.social), fmt(wc?.social)],
                ...(wc?.unsorted || m.trafficBefore?.websiteClicks.unsorted ? [["Contact clicks, type not recorded", fmt(m.trafficBefore?.websiteClicks.unsorted), fmt(wc?.unsorted)]] : []),
                ["Website clicks in total", fmt(g.websiteClicks[0]), fmt(g.websiteClicks[1])],
              ]}
            />
          </div>
          <Note text={notes.traffic} />
        </Page>

        {/* Links */}
        {(m.links || st(["links"], false) !== "ready") && (
          <Page id="authority" kicker="Links" title="Websites Linking to the Site" section="Links" n={++n} client={client} status={st(["links"], !!m.links)}>
            <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-5 print:grid-cols-5">
              <Stat value={fmt(g.backlinks[1])} label={`Backlinks (links from websites, excluding spam)${g.backlinks[0] != null ? `, from ${fmt(g.backlinks[0])}` : ""}`} />
              <Stat value={fmt(m.links?.cleanLinkingDomains)} label={`Referring domains (websites linking, excluding spam)${m.linksBefore ? `, from ${fmt(m.linksBefore.cleanLinkingDomains)}` : ""}`} />
              <Stat value={m.linksFromGraph ? "–" : fmt(m.links?.newDomains.length)} label="New linking websites this month" />
              <Stat value={m.linksFromGraph ? "–" : fmt(m.links?.lostDomains.length)} label="Linking websites lost" />
              <Stat value={fmt(m.links?.spamDomains)} label="Spam domains found, added to the disavow file" dark />
            </div>
            <div className="grid gap-4 lg:grid-cols-2 print:grid-cols-2">
              <Table
                head={["Top linking websites", "Links", "Status"]}
                align={["l", "r", "l"]}
                rows={(m.links?.domains ?? [])
                  .filter((d) => d.verdict !== "spam")
                  .slice(0, 10)
                  .map((d) => [d.domain, fmt(d.links), d.verdict === "check" ? "To check" : m.links!.newDomains.includes(d.domain) ? "New" : "OK"])}
              />
              <Table
                head={["Spam domains", "Why"]}
                rows={(m.links?.domains ?? [])
                  .filter((d) => d.verdict === "spam")
                  .slice(0, 10)
                  .map((d) => [d.domain, d.reason])}
              />
            </div>
            {m.linksFromGraph && m.graphRelease && (
              <p className="rp-note mt-2 text-xs text-slate-500">Linking websites found in the public web link graph ({m.graphRelease.replace(/^cc-main-/, "")}), refreshed about every three months.</p>
            )}
            <Note text={notes.links} />
          </Page>
        )}

        {/* Competitors */}
        {((m.authority && m.authority.domains.length > 1) || st(["links"], false) !== "ready") && (
          <Page kicker="Competitors" title={`${client} vs Competitors`} section="Competitors" n={++n} client={client} status={st(["links"], !!m.authority)}>
            <Table
              head={["Website", "Authority Index (0 to 100)", "Change", "Website ranking", ...(m.aiAnswers ? ["Named in AI answers"] : [])]}
              align={["l", "r", "r", "r", "r"]}
              rows={(m.authority?.domains ?? []).map((d, i) => [
                <span key={`site-${d.domain}`} className="inline-flex items-center gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(d.domain)}&sz=64`} alt="" className="h-5 w-5 shrink-0 rounded print:h-4 print:w-4" />
                  {i === 0 ? `${client} (${d.domain})` : d.domain}
                </span>,
                d.score ?? (d.pending ? UPDATING : UNRANKED),
                d.change === null ? "–" : `${d.change > 0 ? "+" : ""}${d.change}`,
                popularityBand(d.popularity),
                ...(m.aiAnswers ? [i === 0 ? `${unbranded.filter((a) => a.named).length} of ${unbranded.length}` : String(unbranded.filter((a) => a.competitorsNamed.includes(d.domain)).length)] : []),
              ])}
            />
            <p className="rp-note mt-2 text-xs text-slate-500">
              Authority Index compares link strength on the same basis for every website, from the public web link graph{m.authority?.release ? ` (${m.authority.release.replace(/^cc-main-/, "")})` : ""}. Change is since the previous release.
            </p>
            {!readOnly && (
              <details className="no-print mt-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600" open>
                <summary className="cursor-pointer font-semibold text-slate-800">How the Authority Index works (team only, not on the client&apos;s link)</summary>
                <ul className="mt-2 list-disc space-y-1.5 pl-4">
                  <li><b>What it measures:</b> how strongly the rest of the web links to a website, on a 0 to 100 scale. It is Cream&apos;s own score, calibrated to sit close to Semrush&apos;s Authority Score, so the two can be read the same way.</li>
                  <li><b>Where it comes from:</b> Common Crawl, a free public crawl of billions of web pages. Every few months it publishes a web graph: a map of which websites link to which, with every website ranked by how well linked it is (harmonic centrality and PageRank). Cream places each website on that ranking and turns its position into a 0 to 100 score.</li>
                  <li><b>Same basis for everyone:</b> the client and every competitor are scored from the same release, so the comparison is fair even where a paid tool has crawled one site more deeply than another.</li>
                  <li><b>The release{m.authority?.release ? ` (${m.authority.release.replace(/^cc-main-/, "")})` : ""}:</b> the web graph built from that period&apos;s crawls. A new one comes out about every three months, so competitor scores only change when a new release is loaded.</li>
                  <li><b>Change column:</b> the movement since the previous release, not since last month. It shows – until a second release has been loaded.</li>
                  <li><b>The client&apos;s own score moves monthly:</b> between releases it is adjusted by the change in non-spam websites linking to the site, by up to 10 points, so link building shows before the next release.</li>
                  <li><b>Under 5:</b> the website is too small or too new to appear in the web graph yet; Semrush would show it at about 0 to 3.</li>
                  <li><b>Updating:</b> the website was just added and the hourly job hasn&apos;t looked it up yet.</li>
                  <li><b>Website ranking:</b> Google&apos;s own monthly ranking of websites by real Chrome visits (the CrUX top lists), in bands: top 1K, 5K, 10K, 50K, 100K and 500K in the UAE, or top 1M worldwide. It is real usage data, but a band, not a visit count. &quot;Below the top lists&quot; means fewer visits than the smallest band.</li>
                  <li><b>How to raise it:</b> earn links from relevant websites that are already well linked, starting with those that link to competitors but not to the client (next page).</li>
                </ul>
              </details>
            )}
            {!readOnly && (m.authority?.domains ?? []).some((d) => d.pending) && (
              <p className="no-print mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Still updating: {(m.authority?.domains ?? []).filter((d) => d.pending).map((d) => d.domain).join(", ")}. Scores and linking websites load within the hour, and the team is notified once they are in.
              </p>
            )}
            {!readOnly && (<div className="no-print mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-4 py-3">
              <span className="text-xs text-slate-600">Competitor backlinks for the link gap (Bing, Backlinks To Any Site, Download all):</span>
              {(m.authority?.domains ?? []).slice(1).map((d) => {
                const have = m.linkGap?.competitorsChecked.includes(d.domain);
                return (
                  <button
                    key={d.domain}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setCompetitorTarget(d.domain);
                      competitorInput.current?.click();
                    }}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold disabled:opacity-50 ${have ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-300 bg-white text-slate-900 hover:bg-slate-50"}`}
                  >
                    {have ? "✓ " : "Upload "}
                    {d.domain}
                  </button>
                );
              })}
            </div>)}
            <Note text={notes.competitors} />
          </Page>
        )}

        {/* Authority plan: internal only (outreach targets), never on the client's link */}
        {!readOnly && (m.linkGap || nar?.authorityPlan?.length || writing) && (
          <Page kicker="Links and Authority" title="How to Raise the Authority Index" section="Links and Authority" n={++n} client={client} status={writing && !nar?.authorityPlan ? "loading" : hideData ? "empty" : "ready"}>
            <div className="grid gap-5 lg:grid-cols-2 print:grid-cols-2">
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Five actions for next month</p>
                {writing ? (
                  <TextLines lines={6} />
                ) : (
                  <ol className="space-y-2">
                    {(nar?.authorityPlan ?? []).map((a, i) => (
                      <li key={i} className="flex gap-3 border-b border-slate-100 pb-2">
                        <span className="rp-accent text-lg font-bold text-brand-olive">{i + 1}</span>
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {a.action} <span className="font-normal text-slate-500">· {a.target}</span>
                          </p>
                          <p className="text-sm text-slate-600 print:text-[9px]">{a.why}</p>
                        </div>
                      </li>
                    ))}
                    {!nar?.authorityPlan?.length && !readOnly && <li className="text-sm text-slate-400">Written when you click Rewrite summary.</li>}
                  </ol>
                )}
              </div>
              <div>
                {m.linkGap ? (
                  <Table
                    head={[`Linking to competitors, not to ${client}`, "Competitors", "Links"]}
                    align={["l", "l", "r"]}
                    rows={m.linkGap.domains.slice(0, 12).map((d) => [d.domain, d.competitors.join(", "), fmt(d.links)])}
                  />
                ) : (
                  <p className={`rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500 no-print ${readOnly ? "hidden" : ""}`}>No competitor links yet. They fill in automatically from the web link graph, or upload a competitor&apos;s backlinks above.</p>
                )}
                {m.linkGap && <p className="rp-note mt-2 text-xs text-slate-500">{fmt(m.linkGap.total)} websites link to {m.linkGap.competitorsChecked.join(" or ")} but not to {client}, spam left out{m.graphRelease ? `, from the public web link graph (${m.graphRelease.replace(/^cc-main-/, "")})` : ""}.</p>}
              </div>
            </div>
          </Page>
        )}

        {/* Website health */}
        <Page id="health" kicker="Website Health" title="Website Health" section="Website Health" n={++n} client={client} status={st(["health"], !!m.crawl)}>
          <div className="grid gap-5 lg:grid-cols-[minmax(240px,1fr)_3fr] print:grid-cols-[minmax(150px,1fr)_3fr]">
            <Gauge icon="pulse" tile="bg-brand-olive" circle="bg-brand-olive-tint/60" label="Website health score" value={crawl?.scores?.websiteHealth} note="Technical and on-page checks" />
            <Table
              head={["Site check", "Result", "Status"]}
              rows={[
                ["Sitemap pages that load", `${fmt(sc?.pagesLoad)} of ${fmt(sc?.sitemapPages)}`, sc && sc.pagesLoad === sc.sitemapPages ? "✓" : "◐"],
                ["One main heading (H1) per page", `${fmt(sc?.oneH1)} of ${fmt(sc?.pagesLoad)}`, sc && sc.oneH1 === sc.pagesLoad ? "✓" : "◐"],
                ["Pages naming their own address (canonical)", `${fmt(sc?.canonicalSelf)} of ${fmt(sc?.pagesLoad)}`, sc && sc.canonicalSelf === sc.pagesLoad ? "✓" : "◐"],
                ["English and Arabic versions linked", `${fmt(sc?.languagesLinked)} of ${fmt(sc?.pagesLoad)}`, sc && sc.languagesLinked === sc.pagesLoad ? "✓" : "◐"],
                ["Meta descriptions", `${fmt(sc?.descriptions)} of ${fmt(sc?.pagesLoad)}`, sc && sc.descriptions === sc.pagesLoad ? "✓" : "◐"],
                ["Unique page titles", `${fmt(sc?.uniqueTitles)} of ${fmt(sc?.pagesLoad)}`, sc && sc.uniqueTitles === sc.pagesLoad ? "✓" : "◐"],
                ["Pages blocked from Google (noindex)", fmt(sc?.noindex), sc?.noindex ? "◐" : "✓"],
                ["Images with descriptions (alt text)", sc ? `${fmt((sc.images ?? 0) - (sc.imagesMissingAlt ?? 0))} of ${fmt(sc.images)}` : "–", sc && !sc.imagesMissingAlt ? "✓" : "◐"],
              ]}
            />
          </div>
          <Note text={notes.health} />
        </Page>

        {/* Findings */}
        {(nar || st(["narrative"], false) !== "ready") && (
          <Page id="next" kicker="Findings" title={`What Moved in ${now.split(" ")[0]}`} section="Findings" n={++n} client={client} status={st(["narrative"], !!nar)}>
            <Table head={["Movement", "What we found", "Business impact"]} rows={(nar?.findings ?? []).map((f) => [<span key={f.movement}><strong>{f.movement}</strong><br /><Pill d={f.direction} /></span>, f.found, f.impact])} />
          </Page>
        )}

        {/* Priorities */}
        {(nar || st(["narrative"], false) !== "ready") && (
          <Page kicker="Next Steps" title={`Priorities for ${monthName(shiftMonth(m.month, 1)).split(" ")[0]}`} section="Next Steps" n={++n} client={client} status={st(["narrative"], !!nar)}>
            <div className="space-y-2">
              {(nar?.priorities ?? []).map((p, i) => (
                <div key={i} className="flex gap-4 border-b border-slate-100 pb-2">
                  <span className="rp-accent text-xl font-bold text-brand-olive">
                    {i + 1}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{p.title}</p>
                    <p className="text-sm text-slate-600 print:text-[10px]">
                      {p.detail}
                    </p>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-sm text-slate-700 print:text-[10px]">
              <strong className="text-slate-900">Our focus: </strong>
              {nar?.focus}
            </p>
          </Page>
        )}

        {/* Appendix: every term */}
        {m.allTerms.length > 0 && (
          <Page id="terms" kicker="Appendix" title={`Every Keyword ${client} Ranks For (${fmt(m.allTerms.length)})`} section="Keyword Appendix" n={n + 1} client={client} className="no-print" status={st(["search"], !!m.range)}>
            <Table
              head={["Keyword", "Type", `Clicks ${nowShort}`, `Impr. ${nowShort}`, `Position ${prevShort}`, `Position ${nowShort}`, "Change"]}
              align={["l", "l", "r", "r", "r", "r", "r"]}
              rows={(allTermsOpen ? m.allTerms : m.allTerms.slice(0, 50)).map((t) => termRow(t))}
            />
            {m.allTerms.length > 50 && (
              <button type="button" onClick={() => setAllTermsOpen((v) => !v)} className="mt-3 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
                {allTermsOpen ? "Show the top 50" : `Show all ${fmt(m.allTerms.length)} keywords`}
              </button>
            )}
          </Page>
        )}
        {appendix.map((chunk, i) => (
          <Page key={i} kicker={`Appendix · ${i + 1} of ${appendix.length}`} title={i === 0 ? `Every Keyword ${client} Ranks For` : undefined} section="Keyword Appendix" n={++n} client={client} className="print-only hidden">
            <Table head={["Keyword", "Type", `Clicks ${nowShort}`, `Impr. ${nowShort}`, `Position ${prevShort}`, `Position ${nowShort}`, "Change"]} align={["l", "l", "r", "r", "r", "r", "r"]} rows={chunk.map((t) => termRow(t))} />
          </Page>
        ))}

        {/* Closing (PDF only) */}
        <section className="print-only mt-[2mm] hidden text-center">
          <p className="text-[14px] font-bold" style={{ color: "#2B2118" }}>
            Let&apos;s make sure they find {client} first.
          </p>
          <p className="mt-1 text-[10px]" style={{ color: "#8A8274" }}>
            Prepared by Mutant Media · info@mutant.ae · www.mutant.ae
          </p>
        </section>
      </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    </WritingContext.Provider>
  );
}
