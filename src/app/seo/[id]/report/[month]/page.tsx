"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import { change, fmt, monthName, shiftMonth, type ReportModel } from "@/lib/seoReportModel";
import type { Narrative } from "@/lib/seoReportServer";

type Payload = { model: ReportModel; clientName: string; website: string; domain: string; narrative: Narrative | null };

function Page({ kicker, title, section, n, client, children }: { kicker?: string; title?: string; section: string; n: number; client: string; children: React.ReactNode }) {
  return (
    <section className="report-page mb-4 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="rp-inner flex flex-col">
        {kicker && <p className="rp-kicker text-xs font-semibold uppercase tracking-wide text-slate-500">{kicker}</p>}
        {title && <h2 className="rp-title mb-4 mt-1 text-lg font-semibold text-slate-900">{title}</h2>}
        <div className="rp-body min-h-0 flex-1">{children}</div>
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

function Stat({ value, label, dark }: { value: string; label: string; dark?: boolean }) {
  return (
    <div className={`rp-stat rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 ${dark ? "rp-stat-dark" : ""}`}>
      <p className="rp-stat-value text-xl font-bold leading-none text-slate-900">{value}</p>
      <p className="rp-stat-label mt-1.5 text-[11px] leading-snug text-slate-500">{label}</p>
    </div>
  );
}

function Table({ head, rows, align }: { head: string[]; rows: (string | number | null | React.ReactNode)[][]; align?: ("l" | "r")[] }) {
  return (
    <div className="rp-table-wrap overflow-x-auto rounded-xl border border-slate-200">
      <table className="rp-table w-full border-collapse text-xs">
        <thead>
          <tr className="bg-slate-50 text-slate-600">
            {head.map((h, i) => (
              <th key={i} className={`px-3 py-2 font-semibold ${align?.[i] === "r" ? "text-right" : "text-left"}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-slate-100">
              {r.map((c, j) => (
                <td key={j} className={`px-3 py-1.5 text-slate-800 ${align?.[j] === "r" ? "text-right tabular-nums" : ""}`} dir="auto">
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
  if (!text) return null;
  return (
    <p className="rp-note mt-3 text-sm leading-relaxed text-slate-600">
      <strong className="text-slate-900">What this means: </strong>
      {text}
    </p>
  );
}

function Pill({ d }: { d: string }) {
  const map: Record<string, string> = { UP: "bg-emerald-50 text-emerald-700", DOWN: "bg-rose-50 text-rose-700", NEW: "bg-sky-50 text-sky-700", BASELINE: "bg-sky-50 text-sky-700", CHECK: "bg-amber-50 text-amber-700" };
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide ${map[d] ?? "bg-slate-100 text-slate-600"}`}>{d}</span>;
}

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

export default function ReportPage({ params }: { params: Promise<{ id: string; month: string }> }) {
  const { id, month } = use(params);
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; kpi: Record<string, unknown> } | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState<string | null>(null);

  useEffect(() => {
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
        setTitle((kpi.title as string) || null);
      });
    return () => {
      alive = false;
    };
  }, [id, month]);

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

  const load = useCallback(async () => {
    try {
      setData((await call(`/api/seo/${id}/report?month=${month}`)) as Payload);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the report");
    }
  }, [call, id, month]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function run(label: string, url: string) {
    setBusy(label);
    setError(null);
    try {
      await call(url, { method: "POST", body: JSON.stringify({ month }) });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    }
    setBusy(null);
  }

  if (!data) return <p className="p-6 text-sm text-slate-500">{error ?? "Loading report…"}</p>;
  const { model: m, clientName: client, domain, narrative: nar } = data;
  const g = m.glance;
  const now = monthName(m.month);
  const nowShort = monthName(m.month, true);
  const prevShort = monthName(m.prev, true);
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
  for (let i = 0; i < m.allTerms.length; i += 34) appendix.push(m.allTerms.slice(i, i + 34));

  return (
    <div className="report-root">
      <style>{`
        @media print {
          @page { size: 297mm 167mm; margin: 0; }
          body * { visibility: hidden; }
          .report-root, .report-root * { visibility: visible; }
          .report-root { position: absolute; left: 0; top: 0; width: 297mm; font-family: Lato, "Helvetica Neue", Arial, sans-serif; }
          .no-print { display: none !important; }
          .print-only { display: block !important; }
          .report-page { width: 297mm; height: 167mm; margin: 0 !important; padding: 0 !important; border: 0 !important; border-radius: 0 !important; overflow: hidden; background: #F4EEE4 !important; color: #2B1D16; page-break-after: always; break-after: page; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .report-page.print-only { background: #2B1D16 !important; color: #F4EEE4; }
          .rp-inner { height: 100%; padding: 9mm 14mm 5mm; }
          .rp-kicker { color: #5D6137 !important; font-size: 9px; letter-spacing: .25em; font-weight: 700; }
          .rp-title { color: #2B1D16 !important; font-size: 25px !important; font-weight: 700 !important; margin-bottom: 10px !important; }
          .rp-footer { display: flex !important; margin-top: 8px; padding-top: 5px; border-top: 1px solid #E2D8C8; font-size: 8px; color: #7A6E63; }
          .rp-stat { background: #fff !important; border: 1px solid #E2D8C8 !important; border-top: 4px solid #5D6137 !important; border-radius: 0 !important; }
          .rp-stat-dark { border-top-color: #2B1D16 !important; }
          .rp-stat-value { color: #2B1D16 !important; font-size: 19px !important; }
          .rp-stat-label { color: #7A6E63 !important; font-size: 8px !important; text-transform: uppercase; letter-spacing: .06em; }
          .rp-table-wrap { border: 0 !important; border-radius: 0 !important; overflow: visible !important; }
          .rp-table { font-size: 9.5px !important; }
          .rp-table thead tr { background: #E9DFCF !important; color: #2B1D16 !important; }
          .rp-table td, .rp-table th { padding: 3px 6px !important; color: #2B1D16 !important; }
          .rp-table tbody tr { border-color: #E2D8C8 !important; }
          .rp-note { font-size: 9px !important; color: #7A6E63 !important; margin-top: 6px !important; }
          .rp-box { background: #2B1D16 !important; color: #F4EEE4 !important; border-radius: 0 !important; border: 0 !important; }
          .rp-box * { color: #F4EEE4 !important; }
          .rp-box .rp-box-kicker { color: #C7A15E !important; }
          .rp-accent { color: #5D6137 !important; }
          .rp-bar { background: #BFB39F !important; }
          .rp-bar-now { background: #5D6137 !important; }
        }
      `}</style>

      <div className="no-print mx-auto mb-4 flex max-w-5xl flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <Link href={`/seo/${id}`} className="text-sm text-slate-500 hover:underline">
            ← {client}
          </Link>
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
              <h1 className="text-xl font-semibold text-slate-900">{title ?? `SEO & GEO Monthly Report · ${now}`}</h1>
              <button type="button" aria-label="Rename report" onClick={() => setEditingTitle(title ?? `${client} ${now} SEO & GEO Report`)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </button>
            </div>
          )}
          <p className="text-sm text-slate-500">
            Compared with {monthName(m.prev)}
            {m.range ? ` · Google data ${m.range.startDate} to ${m.range.endDate}` : " · no Google data pulled yet"}
          </p>
        </div>
        {data.model.links && data.model.links.spamDomains > 0 && (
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
        <button type="button" disabled={!!busy} onClick={() => void run("pull", `/api/seo/${id}/report-data`)} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">
          {busy === "pull" ? "Pulling from Google…" : "Refresh data"}
        </button>
        <button type="button" disabled={!!busy} onClick={() => void run("write", `/api/seo/${id}/report-narrative`)} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">
          {busy === "write" ? "Claude is writing…" : nar ? "Rewrite summary" : "Write summary"}
        </button>
        <button
          type="button"
          onClick={() => {
            const before = document.title;
            document.title = title ?? `${client} ${now} SEO & GEO Report`;
            window.print();
            document.title = before;
          }} className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90">
          Download PDF
        </button>
        {error && <p className="w-full rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      </div>

      <div className="mx-auto max-w-5xl">
        {/* Cover */}
        <section className="report-page print-only hidden" style={{ background: "#2B1D16", color: "#F4EEE4" }}>
          <div className="flex h-full flex-col justify-between px-[6%] py-[8%]">
            <div className="mt-[6%]">
              <div className="mb-4 h-1 w-16" style={{ background: "#C7A15E" }} />
              <p className="text-[11px] font-bold uppercase tracking-[0.3em]" style={{ color: "#C7A15E" }}>
                Prepared for {client}
              </p>
              <h1 className="mt-2 text-[40px] font-bold">SEO &amp; GEO Monthly Report</h1>
              <p className="mt-5 max-w-[70%] text-[13px] leading-relaxed text-[#d8ccbd]">
                {now} performance for {domain || client}: what we delivered, Google search, AI visibility, website traffic, new keywords, website and AI health and competitors, compared with {monthName(m.prev)}, with a six-month view.
              </p>
            </div>
            <div className="flex justify-between border-t border-[#4a3a30] pt-3 text-[10px] text-[#b9ab9b]">
              <span>
                <strong className="text-[#F4EEE4]">Prepared by Mutant Media</strong>
                <br />
                {now}
                {m.partial && m.range ? ` · data to ${m.range.endDate}` : ""}
              </span>
              <span>info@mutant.ae · www.mutant.ae</span>
            </div>
          </div>
        </section>

        {/* Deliverables */}
        <Page kicker="Deliverables" title={`What We Delivered in ${monthName(m.month, false).split(" ")[0]}`} section="Deliverables" n={++n} client={client}>
          <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat value={`${m.deliverables.filter((d) => d.content_type !== "press_release").length}${m.target ? ` of ${m.target}` : ""}`} label={`Articles published in ${nowShort}${m.target ? ` (monthly target: ${m.target})` : ""}`} />
            <Stat value={String(m.deliverables.filter((d) => d.content_type === "press_release").length)} label="News releases published" />
            <Stat value={fmt(sc?.sitemapPages)} label="Pages live, all in the sitemap" />
            <Stat value={fmt(g.terms[1])} label="Search terms showing the site" dark />
          </div>
          <Table
            head={["Published", "Article or news release", "Type", "Google (clicks · impressions · position)"]}
            align={["l", "l", "l", "r"]}
            rows={m.deliverables.slice(0, 12).map((d) => [new Date(d.scheduled_date).toLocaleDateString("en-GB", { day: "numeric", month: "short" }), d.title, d.content_type === "press_release" ? "News release" : "Article", d.gsc ? cmp(d.gsc) : "Not in the data yet"])}
          />
          <Note text={notes.deliverables} />
        </Page>

        {/* Executive summary */}
        <Page title="Executive Summary" section="Executive Summary" n={++n} client={client}>
          <div className="grid h-full gap-6 lg:grid-cols-2">
            <div>
              <p className="rp-kicker text-xs font-semibold uppercase tracking-wide text-slate-500">Where things stand</p>
              <p className="mt-2 text-sm leading-relaxed text-slate-700 print:text-[11px]">{nar?.summary ?? "Click Write summary to draft this section from the figures."}</p>
              <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
                <Stat value={fmt(g.clicks[1])} label={`Google clicks (from ${fmt(g.clicks[0])})`} />
                <Stat value={fmt(g.impressions[1])} label={`Google impressions (from ${fmt(g.impressions[0])})`} />
                <Stat value={fmt(m.newTermCount)} label={`New search terms in ${nowShort}`} />
                <Stat value={fmt(g.aiImpressions[1])} label={`Impressions in Google AI features (from ${fmt(g.aiImpressions[0])})`} />
              </div>
            </div>
            <div className="rp-box rounded-xl border border-slate-200 bg-slate-50 p-5">
              <p className="rp-box-kicker text-xs font-semibold uppercase tracking-wide text-slate-500">The bottom line</p>
              <p className="mt-3 text-base leading-relaxed text-slate-900 print:text-[14px]">{nar?.bottomLine ?? "Written by Claude from the figures when you click Write summary."}</p>
            </div>
          </div>
        </Page>

        {/* Month at a glance */}
        <Page kicker={`${prevShort} vs ${nowShort}`} title="The Month at a Glance" section="Month at a Glance" n={++n} client={client}>
          <Table
            head={["Metric", monthName(m.prev).split(" ")[0], now.split(" ")[0], "Change", "Direction"]}
            align={["l", "r", "r", "r", "l"]}
            rows={[
              ["Clicks", fmt(g.clicks[0]), fmt(g.clicks[1]), change(g.clicks[1], g.clicks[0]), <Pill key="a" d={dirOf(g.clicks[0], g.clicks[1])} />],
              ["Impressions", fmt(g.impressions[0]), fmt(g.impressions[1]), change(g.impressions[1], g.impressions[0]), <Pill key="b" d={dirOf(g.impressions[0], g.impressions[1])} />],
              ["Click-through rate", `${g.ctr[0] ?? "–"}%`, `${g.ctr[1] ?? "–"}%`, g.ctr[0] !== undefined && g.ctr[1] !== undefined ? `${(g.ctr[1]! - g.ctr[0]!).toFixed(1)} pt` : "–", <Pill key="c" d={dirOf(g.ctr[0], g.ctr[1])} />],
              ["Average position (lower ranks higher)", g.position[0] ?? "–", g.position[1] ?? "–", g.position[0] && g.position[1] ? (g.position[1] - g.position[0]).toFixed(1) : "–", <Pill key="d" d={dirOf(g.position[0], g.position[1], true)} />],
              ["Search terms showing the site", fmt(g.terms[0]), fmt(g.terms[1]), change(g.terms[1], g.terms[0]), <Pill key="e" d={dirOf(g.terms[0], g.terms[1])} />],
              ["Search terms in the top 10", fmt(g.top10[0]), fmt(g.top10[1]), change(g.top10[1], g.top10[0]), <Pill key="f" d={dirOf(g.top10[0], g.top10[1])} />],
              ["Search terms in the top 3", fmt(g.top3[0]), fmt(g.top3[1]), change(g.top3[1], g.top3[0]), <Pill key="g" d={dirOf(g.top3[0], g.top3[1])} />],
              ["Arabic search terms", fmt(g.arabic[0]), fmt(g.arabic[1]), change(g.arabic[1], g.arabic[0]), <Pill key="h" d={dirOf(g.arabic[0], g.arabic[1])} />],
              ["Impressions in Google AI features", fmt(g.aiImpressions[0]), fmt(g.aiImpressions[1]), change(g.aiImpressions[1], g.aiImpressions[0]), <Pill key="i" d={dirOf(g.aiImpressions[0], g.aiImpressions[1])} />],
              ["Pages shown in Google AI features", fmt(g.aiPages[0]), fmt(g.aiPages[1]), change(g.aiPages[1], g.aiPages[0]), <Pill key="j" d={dirOf(g.aiPages[0], g.aiPages[1])} />],
              ["Website visits (GA4)", fmt(g.sessions[0]), fmt(g.sessions[1]), change(g.sessions[1], g.sessions[0]), <Pill key="k" d={dirOf(g.sessions[0], g.sessions[1])} />],
              ["Leads (forms and purchases)", fmt(g.leads[0]), fmt(g.leads[1]), change(g.leads[1], g.leads[0]), <Pill key="l" d={dirOf(g.leads[0], g.leads[1])} />],
              ["Website clicks (WhatsApp, email, call, address, socials)", fmt(g.websiteClicks[0]), fmt(g.websiteClicks[1]), change(g.websiteClicks[1], g.websiteClicks[0]), <Pill key="m" d={dirOf(g.websiteClicks[0], g.websiteClicks[1])} />],
              ["Website health (Cream site check)", "–", crawl?.scores ? `${crawl.scores.websiteHealth}%` : "–", "", <Pill key="n" d="BASELINE" />],
              ["Authority Index (0 to 100)", fmt(g.authority[0]), fmt(g.authority[1]), g.authority[0] != null && g.authority[1] != null ? `${g.authority[1]! - g.authority[0]! >= 0 ? "+" : ""}${g.authority[1]! - g.authority[0]!}` : "", <Pill key="o" d={dirOf(g.authority[0], g.authority[1])} />],
              ["Websites linking to the site (excluding spam)", fmt(g.linking[0]), fmt(g.linking[1]), change(g.linking[1], g.linking[0]), <Pill key="p" d={dirOf(g.linking[0], g.linking[1])} />],
              ["Spam linking domains found", fmt(g.spam[0]), fmt(g.spam[1]), "", <Pill key="q" d={g.spam[1] ? "CHECK" : "LEVEL"} />],
            ]}
          />
        </Page>

        {/* Google search */}
        <Page kicker="Google Search" title={`Google Search: ${prevShort} vs ${nowShort}`} section="Google Search" n={++n} client={client}>
          <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat value={`${fmt(g.clicks[0])} → ${fmt(g.clicks[1])}`} label="Clicks" />
            <Stat value={`${fmt(g.impressions[0])} → ${fmt(g.impressions[1])}`} label="Impressions" />
            <Stat value={`${g.ctr[0] ?? "–"}% → ${g.ctr[1] ?? "–"}%`} label="Average CTR" />
            <Stat value={`${g.position[0] ?? "–"} → ${g.position[1] ?? "–"}`} label="Average position" />
          </div>
          <Table
            head={["Search term", "Type", `${prevShort} (clicks · impr. · position)`, `${nowShort} (clicks · impr. · position)`]}
            align={["l", "l", "r", "r"]}
            rows={m.topTerms.slice(0, 11).map((t) => [t.q, t.brand ? "Brand" : t.arabic ? "Topic, Arabic" : "Topic", cmp(t.before), cmp(t)])}
          />
          <Note text={notes.search} />
        </Page>

        {/* Six months */}
        <Page kicker="Six-Month Traffic" title="Six Months of Search Traffic" section="Six-Month Traffic" n={++n} client={client}>
          <div className="mb-4 flex h-40 items-end gap-3 print:h-[34%]">
            {m.six.map((s) => {
              const max = Math.max(...m.six.map((x) => x.impressions ?? 0), 1);
              return (
                <div key={s.month} className="flex flex-1 flex-col items-center justify-end">
                  <span className="text-xs font-semibold text-slate-700">{fmt(s.impressions)}</span>
                  <div className={`w-full rounded-t-md ${s.month === m.month ? "rp-bar-now bg-brand-olive" : "rp-bar bg-slate-200"}`} style={{ height: `${((s.impressions ?? 0) / max) * 100}%`, minHeight: 2 }} />
                  <span className="mt-1 text-xs text-slate-500">
                    {monthName(s.month, true)}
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
        <Page kicker="New Keywords" title={`New Keywords in ${now.split(" ")[0]}`} section="New Keywords" n={++n} client={client}>
          <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat value={fmt(m.newTermCount)} label={`Search terms with impressions in ${nowShort} and none in ${prevShort}`} />
            <Stat value={fmt(m.newTermsTop10)} label="Of the new terms already in Google's top 10" />
            <Stat value={fmt(m.newTermsArabic)} label="Of the new terms are Arabic" />
            <Stat value={`${fmt(g.top10[0])} → ${fmt(g.top10[1])}`} label="Terms in the top 10" />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Table head={["New search term", "Impr.", "Position"]} align={["l", "r", "r"]} rows={m.newTerms.slice(0, 11).map((t) => [t.q, fmt(t.i), t.p])} />
            <Table head={["Terms that moved up", prevShort, nowShort]} align={["l", "r", "r"]} rows={m.climbers.slice(0, 11).map((t) => [t.q, t.before, t.now])} />
          </div>
          <Note text={notes.keywords} />
        </Page>

        {/* Top pages */}
        <Page kicker="Google Search" title="Top Pages in Google" section="Google Search" n={++n} client={client}>
          <Table head={["Page", `${prevShort} (clicks · impr. · position)`, `${nowShort} (clicks · impr. · position)`]} align={["l", "r", "r"]} rows={m.topPages.slice(0, 13).map((p) => [path(p.url), cmp(p.before), cmp(p)])} />
          <Note text={notes.pages} />
        </Page>

        {/* Traffic */}
        <Page kicker="Website Traffic" title="Where Visitors Came From" section="Website Traffic" n={++n} client={client}>
          <div className="grid gap-5 lg:grid-cols-[3fr_2fr]">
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
                ["Website clicks in total", fmt(g.websiteClicks[0]), fmt(g.websiteClicks[1])],
              ]}
            />
          </div>
          <Note text={notes.traffic} />
        </Page>

        {/* AI search */}
        <Page kicker="AI Search" title="AI Search Visibility" section="AI Search" n={++n} client={client}>
          <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat value={`${fmt(g.aiImpressions[0])} → ${fmt(g.aiImpressions[1])}`} label="Impressions in Google AI features (AI Overviews and AI Mode)" />
            <Stat value={fmt(m.ai?.pageCount)} label="Pages shown in AI features" />
            <Stat value={fmt(m.ai?.arabicPageCount)} label={`Arabic pages shown (${fmt(m.ai?.arabicImpressions)} impr.)`} />
            <Stat value={m.aiAnswers ? `${m.aiAnswers.answers.filter((a) => a.named).length} of ${m.aiAnswers.answers.length}` : "–"} label="AI questions where Claude names the client" dark />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Table head={["Top pages in Google AI features", "Impr."]} align={["l", "r"]} rows={(m.ai?.pages ?? []).slice(0, 8).map((p) => [path(p.url), fmt(p.i)])} />
            <Table head={["Question asked (Claude, Dubai)", "Named?"]} rows={(m.aiAnswers?.answers ?? []).slice(0, 8).map((a) => [a.prompt, a.named === null ? "Error" : a.named ? "Named" : `Not yet${a.competitorsNamed.length ? `; names ${a.competitorsNamed.join(", ")}` : ""}`])} />
          </div>
          <Note text={notes.ai} />
        </Page>

        {/* AI search health */}
        <Page kicker="AI Search" title="AI Search Health" section="AI Search" n={++n} client={client}>
          <div className="grid gap-5 lg:grid-cols-[3fr_2fr]">
            <Table
              head={["Check", "Result", "Status"]}
              rows={[
                ["llms.txt summary for AI", crawl?.ai?.llmsTxt.found ? `Live, ${crawl.ai.llmsTxt.links} links` : "Missing", crawl?.ai?.llmsTxt.found ? "✓" : "✗"],
                ["Pages with structured data", `${fmt(sc?.structuredData)} of ${fmt(sc?.pagesLoad)}`, sc && sc.structuredData === sc.pagesLoad ? "✓" : "◐"],
                ["Business details marked up", `${fmt(sc?.businessMarkup)} pages`, sc?.businessMarkup ? "✓" : "✗"],
                ["FAQ answers marked up", `${fmt(sc?.faqMarkup)} pages`, sc?.faqMarkup ? "✓" : "◐"],
                ["Articles marked up as articles", `${fmt(sc?.articleMarkup)} pages`, sc?.articleMarkup ? "✓" : "◐"],
                ["Arabic pages", fmt(sc?.arabicPages), sc?.arabicPages ? "✓" : "–"],
                ["AI readiness score", crawl?.scores ? `${crawl.scores.aiReadiness}%` : "–", ""],
              ]}
            />
            <Table head={["AI crawler in robots.txt", "Owner", "Status"]} rows={(crawl?.ai?.crawlers ?? []).map((c) => [c.bot, c.owner, c.allowed ? "✓ Allowed" : "✗ Blocked"])} />
          </div>
          <Note text={notes.aiHealth} />
        </Page>

        {/* Website health */}
        <Page kicker="Website Health" title="Website Health" section="Website Health" n={++n} client={client}>
          <div className="grid gap-5 lg:grid-cols-[1fr_3fr]">
            <div className="rp-stat flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="rp-accent text-4xl font-bold text-brand-olive">
                {crawl?.scores ? `${crawl.scores.websiteHealth}%` : "–"}
              </p>
              <p className="rp-stat-label text-center text-xs text-slate-500">
                Website health, Cream site check
              </p>
            </div>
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

        {/* Links */}
        {m.links && (
          <Page kicker="Links" title="Websites Linking to the Site" section="Links" n={++n} client={client}>
            <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat value={fmt(m.links.cleanLinkingDomains)} label={`Websites linking (excluding spam)${m.linksBefore ? `, from ${fmt(m.linksBefore.cleanLinkingDomains)}` : ""}`} />
              <Stat value={fmt(m.links.newDomains.length)} label="New linking websites this month" />
              <Stat value={fmt(m.links.lostDomains.length)} label="Linking websites lost" />
              <Stat value={fmt(m.links.spamDomains)} label="Spam domains found, added to the disavow file" dark />
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <Table
                head={["Top linking websites", "Links", "Status"]}
                align={["l", "r", "l"]}
                rows={m.links.domains
                  .filter((d) => d.verdict !== "spam")
                  .slice(0, 10)
                  .map((d) => [d.domain, fmt(d.links), d.verdict === "check" ? "To check" : m.links!.newDomains.includes(d.domain) ? "New" : "OK"])}
              />
              <Table
                head={["Spam domains", "Why"]}
                rows={m.links.domains
                  .filter((d) => d.verdict === "spam")
                  .slice(0, 10)
                  .map((d) => [d.domain, d.reason])}
              />
            </div>
            <Note text={notes.links} />
          </Page>
        )}

        {/* Competitors */}
        {m.authority && m.authority.domains.length > 1 && (
          <Page kicker="Competitors" title={`${client} vs Competitors`} section="Competitors" n={++n} client={client}>
            <Table
              head={["Website", "Authority Index (0 to 100)", "Change", "Named in AI answers"]}
              align={["l", "r", "r", "r"]}
              rows={m.authority.domains.map((d, i) => [
                i === 0 ? `${client} (${d.domain})` : d.domain,
                d.score ?? "Not ranked yet",
                d.change === null ? "–" : `${d.change > 0 ? "+" : ""}${d.change}`,
                m.aiAnswers ? (i === 0 ? `${m.aiAnswers.answers.filter((a) => a.named).length} of ${m.aiAnswers.answers.length}` : String(m.aiAnswers.answers.filter((a) => a.competitorsNamed.includes(d.domain)).length)) : "–",
              ])}
            />
            <p className="rp-note mt-2 text-xs text-slate-500">
              Authority Index compares link strength on the same basis for every website, from the Common Crawl web graph{m.authority.release ? ` (${m.authority.release.replace(/^cc-main-/, "")})` : ""}. Change is since the previous release.
            </p>
            <Note text={notes.competitors} />
          </Page>
        )}

        {/* Findings */}
        {nar && (
          <Page kicker="Findings" title={`What Moved in ${now.split(" ")[0]}`} section="Findings" n={++n} client={client}>
            <Table head={["Movement", "What we found", "Business impact"]} rows={nar.findings.map((f) => [<span key={f.movement}><strong>{f.movement}</strong><br /><Pill d={f.direction} /></span>, f.found, f.impact])} />
          </Page>
        )}

        {/* Priorities */}
        {nar && (
          <Page kicker="Next Steps" title={`Priorities for ${monthName(shiftMonth(m.month, 1)).split(" ")[0]}`} section="Next Steps" n={++n} client={client}>
            <div className="space-y-2">
              {nar.priorities.map((p, i) => (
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
              {nar.focus}
            </p>
          </Page>
        )}

        {/* Appendix: every term */}
        {appendix.map((chunk, i) => (
          <Page key={i} kicker={`Appendix · ${i + 1} of ${appendix.length}`} title={i === 0 ? `Every Search Term ${client} Ranks For` : undefined} section="Keyword Appendix" n={++n} client={client}>
            <div className="grid gap-4 lg:grid-cols-2">
              {[chunk.slice(0, 17), chunk.slice(17)].map((half, j) => (
                <Table key={j} head={["Search term", `Impr. ${nowShort}`, `Pos. ${prevShort}`, `Pos. ${nowShort}`]} align={["l", "r", "r", "r"]} rows={half.map((t) => [t.q, fmt(t.i), t.before ?? "New", t.p])} />
              ))}
            </div>
          </Page>
        ))}

        {/* Closing */}
        <section className="report-page print-only hidden" style={{ background: "#2B1D16", color: "#F4EEE4" }}>
          <div className="flex h-full flex-col items-start justify-center px-[6%]">
            <div className="mb-4 h-1 w-16" style={{ background: "#C7A15E" }} />
            <p className="max-w-[70%] text-[26px] font-bold leading-snug">Let&apos;s make sure they find {client} first.</p>
            <p className="mt-6 text-[11px] text-[#b9ab9b]">Prepared by Mutant Media · info@mutant.ae · www.mutant.ae</p>
          </div>
        </section>
      </div>
    </div>
  );
}
