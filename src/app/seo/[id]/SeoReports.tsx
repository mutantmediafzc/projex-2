"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import { defaultTitle, liveTitle } from "@/lib/seoReportTitle";
import { monthKey, monthLabel } from "@/lib/seoArticles";
import LoadingBlock from "@/components/LoadingBlock";
import { Kpi } from "@/app/portal/[token]/seo/SeoReport";
import { Chevron } from "@/app/portal/[token]/ui";

/** The four headline figures on a report card, as on the client portal: one month and the five before it. */
type Point = { clicks: number | null; impressions: number | null; citations: number | null; leads: number | null };
type Figure = Point & { property?: string | null };
const shiftMonth = (m: string, by: number) => {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const shortMonth = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-GB", { month: "short" });

/** Reads the saved monthly Google Search, AI citation and GA4 figures, the same way the portal's report cards do. */
async function loadFigures(projectId: string, months: string[]) {
  const needed = [...new Set(months.flatMap((m) => Array.from({ length: 6 }, (_, i) => shiftMonth(m, i - 5))))];
  const figures = new Map<string, Figure>();
  if (!needed.length) return figures;
  const { data } = await supabaseClient
    .from("seo_monthly_data")
    .select("month, source, data, error")
    .eq("client_id", projectId)
    .in("month", needed.map((m) => `${m}-01`))
    .in("source", ["gsc", "ai_citations", "ga4"]);
  for (const row of (data ?? []) as { month: string; source: string; data: Record<string, unknown> | null; error: string | null }[]) {
    if (row.error || !row.data) continue;
    const m = row.month.slice(0, 7);
    const f: Figure = figures.get(m) ?? { clicks: null, impressions: null, citations: null, leads: null };
    if (row.source === "gsc") {
      const t = row.data.totals as { clicks?: number; impressions?: number } | undefined;
      f.clicks = t?.clicks ?? null;
      f.impressions = t?.impressions ?? null;
    } else if (row.source === "ai_citations") f.citations = (row.data.total as number | undefined) ?? null;
    else if (row.source === "ga4") {
      const totals = row.data.totals as { sessions?: number } | undefined;
      f.leads = totals?.sessions || row.data.leads ? ((row.data.leads as number | undefined) ?? null) : null;
      f.property = (row.data.propertyId as string | undefined) ?? null;
    }
    figures.set(m, f);
  }
  return figures;
}

type Metrics = Partial<Record<MetricKey, number | null>> & { report_url?: string | null; title?: string | null; generated?: boolean; draft?: boolean };

type Report = { id: string; report_month: string; kpi_data: Metrics | null; notes: string | null; created_at: string };

type MetricKey =
  | "organic_keywords"
  | "search_queries"
  | "impressions"
  | "clicks"
  | "tracked_searches"
  | "top10"
  | "top3"
  | "leads"
  | "whatsapp_clicks"
  | "email_clicks"
  | "call_clicks"
  | "address_clicks"
  | "social_clicks";

/** Monthly SEO & GEO reports: search figures, website actions and a link to the full report. */
export default function SeoReports({ projectId, clientName }: { projectId: string; clientName: string }) {
  const [reports, setReports] = useState<Report[]>([]);
  const [liveCounts, setLiveCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [figures, setFigures] = useState<Map<string, Figure>>(new Map());

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      supabaseClient.from("social_reports").select("id, report_month, kpi_data, notes, created_at").eq("project_id", projectId).order("report_month", { ascending: false }),
      supabaseClient.from("website_blogs").select("scheduled_date").eq("project_id", projectId).eq("status", "live"),
    ]).then(([reportRes, articleRes]) => {
      if (cancelled) return;
      setReports((reportRes.data ?? []) as Report[]);
      const counts: Record<string, number> = {};
      (articleRes.data ?? []).forEach((row) => {
        const key = (row.scheduled_date as string | null)?.slice(0, 7);
        if (key) counts[key] = (counts[key] || 0) + 1;
      });
      setLiveCounts(counts);
      setLoading(false);
      void loadFigures(projectId, ((reportRes.data ?? []) as Report[]).map((r) => r.report_month.slice(0, 7))).then((f) => !cancelled && setFigures(f));
    });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  // Opens a report: in Cream, or an older report's own link.
  const go = (href: string) => (href.startsWith("/") ? router.push(href) : window.open(href, "_blank", "noopener"));

  async function rename(report: Report, title: string) {
    const kpi = { ...(report.kpi_data ?? {}), title: title.trim() || null };
    await supabaseClient.from("social_reports").update({ kpi_data: kpi }).eq("id", report.id);
    setRenaming(null);
    setReports((items) => items.map((item) => (item.id === report.id ? { ...item, kpi_data: kpi } : item)));
  }

  /** Creates the report for the latest month without one and opens it, empty, ready to generate. */
  async function addReport() {
    setCreating(true);
    setCreateError(null);
    const taken = new Set(reports.map((item) => item.report_month.slice(0, 7)));
    const now = new Date();
    let month = "";
    for (let back = 1; back <= 24 && !month; back++) {
      const key = monthKey(new Date(now.getFullYear(), now.getMonth() - back, 1));
      if (!taken.has(key)) month = key;
    }
    if (!month) {
      setCreating(false);
      return setCreateError("Every month of the last two years already has a report.");
    }
    const { data: auth } = await supabaseClient.auth.getUser();
    const { error } = await supabaseClient
      .from("social_reports")
      .insert({ project_id: projectId, report_month: `${month}-01`, kpi_data: { title: defaultTitle(clientName, month), generated: true, draft: true }, created_by_user_id: auth.user?.id ?? null });
    if (error) {
      setCreating(false);
      return setCreateError(error.message);
    }
    router.push(`/seo/${projectId}/report/${month}`);
  }

  async function remove(id: string) {
    await supabaseClient.from("social_reports").delete().eq("id", id);
    setConfirmDelete(null);
    setReports((items) => items.filter((item) => item.id !== id));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Reports</h2>
          <p className="text-sm text-slate-500">Every SEO &amp; GEO report created for this client. Open one to view it online or download the PDF.</p>
        </div>
        <button
          type="button"
          disabled={creating || loading}
          onClick={() => void addReport()}
          className="inline-flex items-center gap-2 self-start rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
          {creating ? "Opening…" : "Add report"}
        </button>
      </div>
      {createError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{createError}</p>}

      {loading ? (
        <LoadingBlock label="Loading reports" />
      ) : reports.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No reports yet.</div>
      ) : (
        <div className="space-y-3">
          {reports.map((report, index) => {
            const data = report.kpi_data ?? {};
            const month = report.report_month.slice(0, 7);
            const openHref = data.generated ? `/seo/${projectId}/report/${month}` : (data.report_url as string | null) || null;
            const base = figures.get(month);
            // Leads from a different GA4 property than the report month's aren't compared, as in the report.
            const point = (m: string): Point => {
              const f = figures.get(m) ?? { clicks: null, impressions: null, citations: null, leads: null };
              return base?.property && f.property && f.property !== base.property ? { ...f, leads: null } : f;
            };
            const now: Point = { clicks: base?.clicks ?? data.clicks ?? null, impressions: base?.impressions ?? data.impressions ?? null, citations: base?.citations ?? null, leads: base?.leads ?? data.leads ?? null };
            const before = point(shiftMonth(month, -1));
            const series = Array.from({ length: 6 }, (_, i) => point(shiftMonth(month, i - 5)));
            const card = (label: string, tone: "purple" | "blue" | "teal", key: keyof Point) => (
              <Kpi compact label={label} tone={tone} now={now[key]} before={before[key]} prev={shortMonth(shiftMonth(month, -1))} spark={series.map((p) => p[key])} />
            );
            return (
              // The client portal's report card: title with Latest, four figures with sparklines; click to open.
              <div
                key={report.id}
                role="link"
                tabIndex={0}
                onClick={() => openHref && go(openHref)}
                onKeyDown={(event) => event.key === "Enter" && openHref && go(openHref)}
                className={`portal-rise group block w-full rounded-[26px] border border-[#ECEAE4] bg-white p-4 text-left transition-shadow hover:shadow-[0_10px_32px_rgba(17,17,17,0.07)] md:p-6 ${openHref ? "cursor-pointer" : ""}`}
                style={{ "--rise-delay": `${index * 70}ms` } as React.CSSProperties}
              >
                <div className="flex items-start gap-4">
                  <div className="min-w-0 flex-1">
                    {renaming?.id === report.id ? (
                      <form
                        onClick={(event) => event.stopPropagation()}
                        className="flex max-w-xl gap-2"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void rename(report, renaming.title);
                        }}
                      >
                        <input autoFocus value={renaming.title} onChange={(e) => setRenaming({ id: report.id, title: e.target.value })} className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none" />
                        <button type="submit" className="rounded-full bg-brand-brown px-3 text-xs font-semibold text-white">
                          Save
                        </button>
                        <button type="button" onClick={() => setRenaming(null)} className="px-2 text-xs font-semibold text-slate-500">
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-2">
                        <p className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em] text-[#111111] md:text-[19px]">
                          {liveTitle(data.title, `${monthLabel(month)} report`, month)}
                          {index === 0 && <span className="rounded-md bg-[color:var(--g-d4f26a)] px-2 py-0.5 text-[11px] font-semibold text-[#111111]">Latest</span>}
                        </p>
                        <button type="button" aria-label="Rename report" onClick={(event) => {
                            event.stopPropagation();
                            setRenaming({ id: report.id, title: data.title || defaultTitle(clientName, month) });
                          }} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                          <PencilIcon />
                        </button>
                      </div>
                    )}
                    <p className="mt-0.5 text-[13px] text-[#8F8D87]">
                      AI search, Google Search, website · {monthLabel(month)}
                      {data.draft && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-700">Not generated yet</span>}
                    </p>
                    <p className="text-[12px] text-[#8F8D87]">
                      {liveCounts[month] || 0} {liveCounts[month] === 1 ? "article" : "articles"} went live this month
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-sm" onClick={(event) => event.stopPropagation()}>
                    {confirmDelete === report.id ? (
                      <>
                        <span className="text-slate-600">Delete this report?</span>
                        <button type="button" onClick={() => void remove(report.id)} className="font-semibold text-rose-600 hover:underline">
                          Delete
                        </button>
                        <button type="button" onClick={() => setConfirmDelete(null)} className="font-semibold text-slate-600 hover:underline">
                          Keep
                        </button>
                      </>
                    ) : (
                      <button type="button" onClick={() => setConfirmDelete(report.id)} className="text-[13px] font-medium text-[#8F8D87] hover:text-rose-600">
                        Delete
                      </button>
                    )}
                    {openHref && <Chevron />}
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
                  {card("AI citations", "purple", "citations")}
                  {card("Google clicks", "blue", "clicks")}
                  {card("Google impressions", "blue", "impressions")}
                  {card("Leads", "teal", "leads")}
                </div>
                {report.notes && <p className="mt-3 whitespace-pre-wrap rounded-2xl bg-[#F7F6F3] p-3 text-sm text-[#3A3A36]">{report.notes}</p>}
              </div>
            );
          })}
        </div>
      )}

    </div>
  );
}

function PencilIcon() {
  return (
    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}
