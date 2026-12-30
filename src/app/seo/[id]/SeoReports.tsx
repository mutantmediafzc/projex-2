"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import { defaultTitle, liveTitle } from "@/lib/seoReportTitle";
import { monthKey, monthLabel } from "@/lib/seoArticles";
import LoadingBlock from "@/components/LoadingBlock";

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

const SEARCH: { key: MetricKey; label: string; hint: string }[] = [
  { key: "search_queries", label: "Keywords showing the site", hint: "Search Console" },
  { key: "impressions", label: "Impressions", hint: "Search Console" },
  { key: "clicks", label: "Clicks", hint: "Search Console" },
  { key: "tracked_searches", label: "Tracked keywords", hint: "Total tracked" },
  { key: "top10", label: "Tracked in top 10", hint: "Google" },
  { key: "top3", label: "Tracked in top 3", hint: "Google" },
];

const WEBSITE: { key: MetricKey; label: string }[] = [
  { key: "leads", label: "Leads (forms and purchases)" },
  { key: "whatsapp_clicks", label: "WhatsApp clicks" },
  { key: "email_clicks", label: "Email clicks" },
  { key: "call_clicks", label: "Call clicks" },
  { key: "address_clicks", label: "Address clicks" },
  { key: "social_clicks", label: "Social clicks" },
];

function formatNumber(value: number | null | undefined) {
  return value === null || value === undefined ? "—" : value.toLocaleString("en-GB");
}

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
    });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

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
            const previous = reports[index + 1]?.kpi_data ?? null;
            const month = report.report_month.slice(0, 7);
            const websiteClicks = ["whatsapp_clicks", "email_clicks", "call_clicks", "address_clicks", "social_clicks"].reduce((sum, key) => sum + (Number(data[key as MetricKey]) || 0), 0);
            return (
              <div key={report.id} className="rounded-[26px] border border-[#ECEAE4] bg-white p-5 transition-shadow hover:shadow-[0_10px_32px_rgba(17,17,17,0.07)] md:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    {renaming?.id === report.id ? (
                      <form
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
                        <p className="text-[17px] font-semibold tracking-[-0.01em] text-[#111111] md:text-[19px]">{liveTitle(data.title, `${monthLabel(month)} report`, month)}</p>
                        <button type="button" aria-label="Rename report" onClick={() => setRenaming({ id: report.id, title: data.title || defaultTitle(clientName, month) })} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                          <PencilIcon />
                        </button>
                      </div>
                    )}
                    <p className="text-xs text-slate-500">
                      {monthLabel(month)}
                      {data.draft && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-700">Not generated yet</span>}
                    </p>
                    <p className="text-xs text-slate-500">
                      {liveCounts[month] || 0} {liveCounts[month] === 1 ? "article" : "articles"} went live this month
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-sm">
                    {(data.generated || data.report_url) && (
                      <a href={data.generated ? `/seo/${projectId}/report/${month}` : (data.report_url as string)} className="flex h-9 items-center rounded-full bg-[#111111] px-4 font-medium text-white hover:opacity-90">
                        Open report
                      </a>
                    )}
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
                      <>
                        {data.generated && (
                          <a href={`/seo/${projectId}/report/${month}`} className="flex h-9 items-center rounded-full bg-[#111111] px-4 font-medium text-white hover:opacity-90">
                            Edit
                          </a>
                        )}
                        <button type="button" onClick={() => setConfirmDelete(report.id)} className="font-semibold text-slate-500 hover:text-rose-600">
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                  {SEARCH.map((item) => {
                    const value = data[item.key];
                    const before = previous?.[item.key];
                    const change = typeof value === "number" && typeof before === "number" ? value - before : null;
                    return (
                      <div key={item.key} className="rounded-[18px] bg-[#F7F6F3] p-3.5">
                        <p className="text-[11px] font-semibold uppercase leading-tight tracking-[0.12em] text-[#8F8D87]">{item.label}</p>
                        <p className="mt-2 text-[22px] font-semibold leading-none tracking-[-0.03em] text-[#111111]">{formatNumber(value)}</p>
                        {change !== null && change !== 0 && (
                          <p className={`mt-1.5 text-[11px] font-semibold ${change > 0 ? "text-[#8DB33A]" : "text-[#B3261E]"}`}>
                            {change > 0 ? "+" : ""}
                            {change.toLocaleString("en-GB")} vs last month
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-700">
                  <span>
                    <strong>{formatNumber(data.leads)}</strong> leads
                  </span>
                  <span>
                    <strong>{websiteClicks.toLocaleString("en-GB")}</strong> website clicks
                  </span>
                  {WEBSITE.slice(1).map((item) => (
                    <span key={item.key} className="text-slate-500">
                      {item.label.replace(" clicks", "")}: {formatNumber(data[item.key])}
                    </span>
                  ))}
                </div>
                {report.notes && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{report.notes}</p>}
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
