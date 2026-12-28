"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import { liveTitle } from "@/lib/seoReportTitle";
import { throughDay } from "@/lib/socialStrategy";
import { PLATFORM_NAMES, TOTAL_FIGURES, monthLabel, shiftMonth, socialReportTitle, totalFigures } from "@/lib/socialStrategy";
import LoadingBlock from "@/components/LoadingBlock";

type ReportRow = { month: string; title: string | null; status: "draft" | "published"; generated_at: string | null };
type FigureRow = { month: string; platform: string; metrics: Record<string, number | null>; fetched_at: string };

const thisMonth = () => {
  const d = new Date(Date.now() + 4 * 3_600_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const fmt = (v: number | undefined, signed?: boolean) => (v == null ? "—" : `${signed && v > 0 ? "+" : ""}${Math.round(v).toLocaleString("en-GB")}`);

/** Reports tab: every social media report created for this client, one per month covering all its platforms. */
export default function SocialReports({ projectId, clientName }: { projectId: string; clientName: string }) {
  const router = useRouter();
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [figures, setFigures] = useState<FigureRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ month: string; title: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [{ data }, rows] = await Promise.all([
        supabaseClient.from("social_monthly_reports").select("month, title, status, generated_at").eq("project_id", projectId).order("month", { ascending: false }),
        fetchFigures(projectId),
      ]);
      if (!alive) return;
      setReports((data ?? []) as ReportRow[]);
      setFigures(rows);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [projectId]);

  /** Creates the report for the latest finished month without one and opens it. */
  async function addReport() {
    setCreating(true);
    setError(null);
    const taken = new Set(reports.map((r) => r.month.slice(0, 7)));
    let month = "";
    for (let back = 1; back <= 24 && !month; back++) {
      const key = shiftMonth(thisMonth(), -back);
      if (!taken.has(key)) month = key;
    }
    if (!month) {
      setCreating(false);
      return setError("Every month of the last two years already has a report.");
    }
    const { error: insertError } = await supabaseClient.from("social_monthly_reports").insert({ project_id: projectId, month: `${month}-01`, title: socialReportTitle(clientName, month), status: "draft" });
    if (insertError) {
      setCreating(false);
      return setError(insertError.message);
    }
    router.push(`/social-media/${projectId}/report/${month}`);
  }

  async function rename(month: string, title: string) {
    await supabaseClient.from("social_monthly_reports").update({ title: title.trim() || null }).eq("project_id", projectId).eq("month", month);
    setRenaming(null);
    setReports((rows) => rows.map((r) => (r.month === month ? { ...r, title: title.trim() || null } : r)));
  }

  async function remove(month: string) {
    await supabaseClient.from("social_monthly_reports").delete().eq("project_id", projectId).eq("month", month);
    setConfirmDelete(null);
    setReports((rows) => rows.filter((r) => r.month !== month));
  }

  const maxPulled: Record<string, string> = {};
  for (const f of figures) if (!maxPulled[f.month] || f.fetched_at > maxPulled[f.month]) maxPulled[f.month] = f.fetched_at;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Reports</h2>
          <p className="text-sm text-slate-500">Every social media report created for this client. Each one covers all its platforms for the month.</p>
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
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      {loading ? (
        <LoadingBlock label="Loading reports" />
      ) : reports.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No reports yet.</div>
      ) : (
        <div className="space-y-3">
          {reports.map((report) => {
            const month = report.month.slice(0, 7);
            const rows = figures.filter((f) => f.month === month);
            const now = totalFigures(rows);
            const before = totalFigures(figures.filter((f) => f.month === shiftMonth(month, -1)));
            const platforms = [...new Set(rows.map((r) => PLATFORM_NAMES[r.platform] ?? r.platform))];
            const pulled = maxPulled[month];
            const title = liveTitle(report.title, socialReportTitle(clientName, month), month, pulled ? throughDay(pulled, month) : null);
            return (
              <div key={report.month} className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    {renaming?.month === report.month ? (
                      <form
                        className="flex max-w-xl gap-2"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void rename(report.month, renaming.title);
                        }}
                      >
                        <input autoFocus value={renaming.title} onChange={(e) => setRenaming({ month: report.month, title: e.target.value })} className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none" />
                        <button type="submit" className="rounded-full bg-brand-brown px-3 text-xs font-semibold text-white">
                          Save
                        </button>
                        <button type="button" onClick={() => setRenaming(null)} className="px-2 text-xs font-semibold text-slate-500">
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-2">
                        <p className="text-base font-semibold text-slate-900">{title}</p>
                        <button type="button" aria-label="Rename report" onClick={() => setRenaming({ month: report.month, title })} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                            <path d="M12 20h9" />
                            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                          </svg>
                        </button>
                      </div>
                    )}
                    <p className="text-xs text-slate-500">
                      {monthLabel(month)}
                      <span className={`ml-2 rounded-full px-2 py-0.5 font-semibold ${report.status === "published" ? "bg-green-50 text-green-700" : report.generated_at ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-600"}`}>
                        {report.status === "published" ? "Published to client" : report.generated_at ? "Written, not published" : "Not written yet"}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500">{platforms.length ? platforms.join(", ") : "No figures pulled yet"}</p>
                  </div>
                  <div className="flex items-center gap-4 text-sm">
                    <a href={`/social-media/${projectId}/report/${month}`} className="font-semibold text-brand-olive hover:underline">
                      Open report
                    </a>
                    {confirmDelete === report.month ? (
                      <>
                        <span className="text-slate-600">Delete this report?</span>
                        <button type="button" onClick={() => void remove(report.month)} className="font-semibold text-rose-600 hover:underline">
                          Delete
                        </button>
                        <button type="button" onClick={() => setConfirmDelete(null)} className="font-semibold text-slate-600 hover:underline">
                          Keep
                        </button>
                      </>
                    ) : (
                      <button type="button" onClick={() => setConfirmDelete(report.month)} className="font-semibold text-slate-500 hover:text-rose-600">
                        Delete
                      </button>
                    )}
                  </div>
                </div>
                {rows.length > 0 && (
                  <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                    {TOTAL_FIGURES.map((item) => {
                      const value = now[item.key];
                      const prev = before[item.key];
                      const change = value != null && prev != null && item.key !== "followers_total" ? value - prev : null;
                      return (
                        <div key={item.key} className="rounded-xl border border-slate-200 p-3">
                          <p className="text-lg font-bold text-slate-900">{fmt(value, item.signed)}</p>
                          <p className="text-[11px] leading-tight text-slate-600">{item.label}</p>
                          {change !== null && change !== 0 && (
                            <p className={`mt-1 text-[11px] font-semibold ${change > 0 ? "text-green-700" : "text-rose-600"}`}>
                              {change > 0 ? "+" : ""}
                              {Math.round(change).toLocaleString("en-GB")} vs last month
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

async function fetchFigures(projectId: string): Promise<FigureRow[]> {
  const { data: s } = await supabaseClient.auth.getSession();
  const res = await fetch(`/api/social-media/${projectId}/report?months=1`, { headers: { Authorization: `Bearer ${s.session?.access_token ?? ""}` } }).catch(() => null);
  const body = res?.ok ? ((await res.json().catch(() => null)) as { rows?: FigureRow[] } | null) : null;
  return body?.rows ?? [];
}
