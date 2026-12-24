"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import MonthPicker from "@/components/MonthPicker";
import { parseLinksCsv } from "@/lib/linksCsv";
import { supabaseClient } from "@/lib/supabaseClient";
import { monthKey, monthLabel } from "@/lib/seoArticles";

type Metrics = Partial<Record<MetricKey, number | null>> & { report_url?: string | null; title?: string | null; generated?: boolean };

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
export default function SeoReports({ projectId, clientName }: { projectId: string; clientName: string }) {
  const [reports, setReports] = useState<Report[]>([]);
  const [liveCounts, setLiveCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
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

  async function rename(report: Report, title: string) {
    const kpi = { ...(report.kpi_data ?? {}), title: title.trim() || null };
    await supabaseClient.from("social_reports").update({ kpi_data: kpi }).eq("id", report.id);
    setRenaming(null);
    setReports((items) => items.map((item) => (item.id === report.id ? { ...item, kpi_data: kpi } : item)));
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
          onClick={() => setCreating(true)}
          className="inline-flex items-center gap-2 self-start rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
          Add report
        </button>
      </div>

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
                        <p className="text-base font-semibold text-slate-900">{data.title || `${monthLabel(month)} report`}</p>
                        <button type="button" aria-label="Rename report" onClick={() => setRenaming({ id: report.id, title: data.title || defaultTitle(clientName, month) })} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                          <PencilIcon />
                        </button>
                      </div>
                    )}
                    <p className="text-xs text-slate-500">{monthLabel(month)}</p>
                    <p className="text-xs text-slate-500">
                      {liveCounts[month] || 0} {liveCounts[month] === 1 ? "article" : "articles"} went live this month
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-sm">
                    {(data.generated || data.report_url) && (
                      <a href={data.generated ? `/seo/${projectId}/report/${month}` : (data.report_url as string)} target="_blank" rel="noreferrer" className="font-semibold text-brand-olive hover:underline">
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
                          <a href={`/seo/${projectId}/report/${month}`} target="_blank" rel="noreferrer" className="font-semibold text-brand-olive hover:underline">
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

      {creating && (
        <CreateReportModal
          projectId={projectId}
          clientName={clientName}
          takenMonths={reports.map((item) => item.report_month.slice(0, 7))}
          onClose={() => setCreating(false)}
          onCreated={(month) => {
            setCreating(false);
            setReloadKey((key) => key + 1);
            window.open(`/seo/${projectId}/report/${month}`, "_blank");
          }}
        />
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

/** "BID LLC 01-30 November 2026 SEO & GEO Report" */
export function defaultTitle(clientName: string, month: string) {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const today = new Date();
  const isCurrent = today.getFullYear() === y && today.getMonth() + 1 === m;
  const end = isCurrent ? Math.max(1, today.getDate() - 1) : last;
  return `${clientName} 01-${String(end).padStart(2, "0")} ${monthLabel(month)} SEO & GEO Report`;
}

function CreateReportModal({
  projectId,
  clientName,
  takenMonths,
  onClose,
  onCreated,
}: {
  projectId: string;
  clientName: string;
  takenMonths: string[];
  onClose: () => void;
  onCreated: (month: string) => void;
}) {
  const defaultMonth = useMemo(() => {
    const now = new Date();
    return monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  }, []);
  const [month, setMonth] = useState(defaultMonth);
  const [title, setTitle] = useState(() => defaultTitle(clientName, defaultMonth));
  const [titleEdited, setTitleEdited] = useState(false);
  const [linkFiles, setLinkFiles] = useState<File[]>([]);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function call(url: string, init?: RequestInit) {
    const { data } = await supabaseClient.auth.getSession();
    const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` } });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((payload as { error?: string }).error ?? "Request failed");
    return payload;
  }

  async function create() {
    if (!month) return setError("Pick the month.");
    if (takenMonths.includes(month)) return setError(`There's already a report for ${monthLabel(month)}. Open it to refresh its data.`);
    setError(null);
    try {
      setStep("Pulling Google Search Console, Analytics, the site check and AI answers… (1 to 3 minutes)");
      const pulled = (await call(`/api/seo/${projectId}/report-data`, { method: "POST", body: JSON.stringify({ month }) })) as { results?: Record<string, string> };
      const failed = Object.entries(pulled.results ?? {}).filter(([, v]) => v !== "ok");
      if (!pulled.results?.gsc) throw new Error("Set this client's Search Console property in the Settings tab first.");
      if (pulled.results.gsc !== "ok") throw new Error(`Search Console: ${pulled.results.gsc}`);
      for (const file of linkFiles) {
        setStep(`Checking the linking websites in ${file.name}…`);
        const parsed = parseLinksCsv(await file.text());
        if (!parsed.rows.length) throw new Error(`${file.name} has no linking websites Cream can read.`);
        await call(`/api/seo/${projectId}/links-upload`, { method: "POST", body: JSON.stringify({ month, source: parsed.source, rows: parsed.rows }) });
      }
      setStep("Claude is writing the summary and findings…");
      await call(`/api/seo/${projectId}/report-narrative`, { method: "POST", body: JSON.stringify({ month }) }).catch(() => null);
      setStep("Saving the report…");
      const report = (await call(`/api/seo/${projectId}/report?month=${month}`)) as {
        model: { glance: Record<string, (number | null | undefined)[]>; traffic: { websiteClicks: Record<string, number> } | null };
      };
      const g = report.model.glance;
      const wc = report.model.traffic?.websiteClicks;
      const kpi: Metrics = {
        title: title.trim() || defaultTitle(clientName, month),
        generated: true,
        report_url: null,
        organic_keywords: null,
        search_queries: g.terms?.[1] ?? null,
        impressions: g.impressions?.[1] ?? null,
        clicks: g.clicks?.[1] ?? null,
        tracked_searches: null,
        top10: g.top10?.[1] ?? null,
        top3: g.top3?.[1] ?? null,
        leads: g.leads?.[1] ?? null,
        whatsapp_clicks: wc?.whatsapp ?? null,
        email_clicks: wc?.email ?? null,
        call_clicks: wc?.call ?? null,
        address_clicks: wc?.address ?? null,
        social_clicks: wc?.social ?? null,
      };
      const { data: auth } = await supabaseClient.auth.getUser();
      const { error: insertError } = await supabaseClient
        .from("social_reports")
        .insert({ project_id: projectId, report_month: `${month}-01`, kpi_data: kpi, notes: failed.length ? `Not pulled: ${failed.map(([k, v]) => `${k} (${v})`).join("; ")}` : null, created_by_user_id: auth.user?.id ?? null });
      if (insertError) throw new Error(insertError.message);
      onCreated(month);
    } catch (e) {
      setStep(null);
      setError(e instanceof Error ? e.message : "Could not create the report.");
    }
  }

  const input = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/40 p-4" onClick={(event) => event.target === event.currentTarget && !step && onClose()}>
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-900">New SEO &amp; GEO report</h2>
          <button type="button" disabled={!!step} onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-xl leading-none text-slate-500 hover:bg-slate-100 disabled:opacity-40">
            ×
          </button>
        </div>
        <div className="space-y-4 px-6 py-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Month</label>
            <MonthPicker
              value={month}
              disabled={!!step}
              onChange={(next) => {
                setMonth(next);
                if (!titleEdited) setTitle(defaultTitle(clientName, next));
              }}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Report title</label>
            <input
              value={title}
              disabled={!!step}
              onChange={(event) => {
                setTitle(event.target.value);
                setTitleEdited(true);
              }}
              className={input}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Linking websites (optional)</label>
            <label className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-center hover:border-brand-olive ${step ? "pointer-events-none opacity-50" : ""}`}>
              <span className="text-sm font-semibold text-slate-900">{linkFiles.length ? linkFiles.map((f) => f.name).join(", ") : "Upload backlinks exports (CSV)"}</span>
              <span className="text-xs text-slate-500">Bing Webmaster: Backlinks, Domains, Download all. Search Console: Links, Top linking sites, Export.</span>
              <input type="file" accept=".csv,text/csv" multiple className="hidden" onChange={(event) => setLinkFiles(Array.from(event.target.files ?? []))} />
            </label>
          </div>
          <p className="text-xs text-slate-500">Uses this client&apos;s Settings tab: website, Search Console, GA4, competitors and AI questions.</p>
          {step && <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">{step}</p>}
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 px-6 py-4">
          <button type="button" disabled={!!step} onClick={onClose} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-40">
            Cancel
          </button>
          <button type="button" disabled={!!step} onClick={() => void create()} className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {step ? "Creating…" : "Create report"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
