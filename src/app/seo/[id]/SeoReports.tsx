"use client";

import ReportMonthPanel from "./ReportMonthPanel";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { supabaseClient } from "@/lib/supabaseClient";
import { monthKey, monthLabel } from "@/lib/seoArticles";

type Metrics = Partial<Record<MetricKey, number | null>> & { report_url?: string | null };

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
  { key: "organic_keywords", label: "Organic keywords", hint: "Semrush" },
  { key: "search_queries", label: "Searches showing the site", hint: "Search Console" },
  { key: "impressions", label: "Impressions", hint: "Search Console" },
  { key: "clicks", label: "Clicks", hint: "Search Console" },
  { key: "tracked_searches", label: "Tracked searches", hint: "Total tracked" },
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
export default function SeoReports({ projectId }: { projectId: string }) {
  const [reports, setReports] = useState<Report[]>([]);
  const [liveCounts, setLiveCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Report | "new" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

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
  }, [projectId, reloadKey]);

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
          <p className="text-sm text-slate-500">One report a month: search results, website actions and the link to the full report sent to the client.</p>
        </div>
        <button
          type="button"
          onClick={() => setEditing("new")}
          className="inline-flex items-center gap-2 self-start rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
          Add report
        </button>
      </div>

      <ReportMonthPanel clientId={projectId} />

      {loading ? (
        <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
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
              <div key={report.id} className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-base font-semibold text-slate-900">{monthLabel(month)}</p>
                    <p className="text-xs text-slate-500">
                      {liveCounts[month] || 0} {liveCounts[month] === 1 ? "article" : "articles"} went live this month
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-sm">
                    {data.report_url && (
                      <a href={data.report_url} target="_blank" rel="noreferrer" className="font-semibold text-brand-olive hover:underline">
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
                        <button type="button" onClick={() => setEditing(report)} className="font-semibold text-brand-olive hover:underline">
                          Edit
                        </button>
                        <button type="button" onClick={() => setConfirmDelete(report.id)} className="font-semibold text-slate-500 hover:text-rose-600">
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                  {SEARCH.map((item) => {
                    const value = data[item.key];
                    const before = previous?.[item.key];
                    const change = typeof value === "number" && typeof before === "number" ? value - before : null;
                    return (
                      <div key={item.key} className="rounded-xl border border-slate-200 p-3">
                        <p className="text-lg font-bold text-slate-900">{formatNumber(value)}</p>
                        <p className="text-[11px] leading-tight text-slate-600">{item.label}</p>
                        {change !== null && change !== 0 && (
                          <p className={`mt-1 text-[11px] font-semibold ${change > 0 ? "text-green-700" : "text-rose-600"}`}>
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

      {editing && (
        <ReportModal
          projectId={projectId}
          report={editing === "new" ? null : editing}
          takenMonths={reports.filter((item) => editing === "new" || item.id !== editing.id).map((item) => item.report_month.slice(0, 7))}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setReloadKey((key) => key + 1);
          }}
        />
      )}
    </div>
  );
}

function ReportModal({
  projectId,
  report,
  takenMonths,
  onClose,
  onSaved,
}: {
  projectId: string;
  report: Report | null;
  takenMonths: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const defaultMonth = useMemo(() => {
    const now = new Date();
    return monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  }, []);
  const [month, setMonth] = useState(report?.report_month.slice(0, 7) ?? defaultMonth);
  const [values, setValues] = useState<Partial<Record<MetricKey, string>>>(() =>
    Object.fromEntries([...SEARCH, ...WEBSITE].map((item) => [item.key, report?.kpi_data?.[item.key] != null ? String(report.kpi_data[item.key]) : ""])),
  );
  const [reportUrl, setReportUrl] = useState(report?.kpi_data?.report_url ?? "");
  const [notes, setNotes] = useState(report?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!month) {
      setError("Pick the month.");
      return;
    }
    if (takenMonths.includes(month)) {
      setError(`There's already a report for ${monthLabel(month)}.`);
      return;
    }
    if (reportUrl.trim() && !/^https?:\/\/\S+$/i.test(reportUrl.trim())) {
      setError("The report link must start with https://");
      return;
    }
    setSaving(true);
    setError(null);
    const kpiData: Metrics = { report_url: reportUrl.trim() || null };
    Object.entries(values).forEach(([key, value]) => {
      kpiData[key as MetricKey] = value === "" || value === undefined ? null : Number(value);
    });
    const payload = { project_id: projectId, report_month: `${month}-01`, kpi_data: kpiData, notes: notes.trim() || null, updated_at: new Date().toISOString() };
    const result = report ? await supabaseClient.from("social_reports").update(payload).eq("id", report.id) : await supabaseClient.from("social_reports").insert(payload);
    setSaving(false);
    if (result.error) {
      setError(result.error.message);
      return;
    }
    onSaved();
  }

  const input = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";
  const numberField = (key: MetricKey, label: string, hint?: string) => (
    <div key={key}>
      <label className="mb-1 block text-xs font-medium text-slate-600">
        {label}
        {hint && <span className="font-normal text-slate-400"> · {hint}</span>}
      </label>
      <input type="number" min={0} value={values[key] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))} className={input} />
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/40 p-4" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-900">{report ? "Edit report" : "Add report"}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-xl leading-none text-slate-500 hover:bg-slate-100">
            ×
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Month <span className="text-rose-500">*</span>
              </label>
              <input type="month" value={month} onChange={(event) => setMonth(event.target.value)} className={input} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Link to the full report</label>
              <input value={reportUrl} onChange={(event) => setReportUrl(event.target.value)} placeholder="https://" className={input} />
            </div>
          </div>
          <section>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-900">Search</p>
            <div className="grid gap-3 sm:grid-cols-2">{SEARCH.map((item) => numberField(item.key, item.label, item.hint))}</div>
          </section>
          <section>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-900">Website (Google Analytics)</p>
            <div className="grid gap-3 sm:grid-cols-2">{WEBSITE.map((item) => numberField(item.key, item.label))}</div>
            <p className="mt-2 text-xs text-slate-500">Each click type counts every button of that kind on the site.</p>
          </section>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Notes</label>
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              className="w-full resize-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
            />
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-6 py-3">
          {error && <span className="mr-auto text-sm text-rose-600">{error}</span>}
          <button type="button" onClick={onClose} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
            Cancel
          </button>
          <button type="button" onClick={() => void save()} disabled={saving} className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
