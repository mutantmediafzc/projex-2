"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import LoadingBlock from "@/components/LoadingBlock";
import { dubaiToday } from "@/components/PeriodPicker";
import { money, type AdCampaign } from "@/lib/campaigns";
import type { Totals } from "@/lib/ads/types";
import { adsApi, compact, resultKey, resultLabel } from "@/components/performance/adsShared";
import { adReportTitle, monthLabel } from "@/components/performance/ClientReport";

type Row = { month: string; title: string | null; saved_at: string | null; totals: Totals | null; previous: Totals | null; campaigns: { id: string; name: string }[] | null };

const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

/** Finished months any of the client's campaigns ran in, newest first. The month in progress is left out. */
function finishedMonths(campaigns: AdCampaign[]) {
  const last = shiftMonth(dubaiToday().slice(0, 7), -1);
  const starts = campaigns.map((c) => c.start_date?.slice(0, 7)).filter((m): m is string => Boolean(m) && m! <= last).sort();
  if (!starts.length) return [];
  const out: string[] = [];
  for (let m = starts[0]; m <= last && out.length < 36; m = shiftMonth(m, 1)) out.push(m);
  return out.reverse();
}

/** Reports tab: every monthly Performance Marketing report generated for this client, as on SEO & GEO and Social Media. */
export default function PerformanceReports({ projectId, clientName, campaigns }: { projectId: string; clientName: string; campaigns: AdCampaign[] }) {
  const router = useRouter();
  const base = `/api/performance-marketing/projects/${projectId}/report`;
  const [reports, setReports] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ month: string; title: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const linked = campaigns.some((c) => (c.ad_links ?? []).some((l) => l.campaigns.length));
  const objective = campaigns.length && campaigns.every((c) => c.objective === "messaging") ? "messaging" : "lead_generation";
  const r = resultKey(objective);
  const currency = campaigns.flatMap((c) => c.ad_links ?? []).find((l) => l.currency)?.currency ?? campaigns[0]?.currency ?? "AED";
  const open = useMemo(() => {
    const taken = new Set(reports.map((x) => x.month));
    return finishedMonths(campaigns).filter((m) => !taken.has(m));
  }, [campaigns, reports]);
  const [month, setMonth] = useState("");
  const pick = open.includes(month) ? month : (open[0] ?? "");

  useEffect(() => {
    let alive = true;
    adsApi<{ reports: Row[] }>(base)
      .then((res) => alive && setReports(res.reports))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Couldn't load the reports."))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [base]);

  async function generate() {
    if (!pick) return;
    setGenerating(true);
    setError(null);
    try {
      await adsApi(base, { method: "PUT", body: JSON.stringify({ month: pick, summary: "", next_steps: "", refresh: true }) });
      router.push(`/performance-marketing/${projectId}/report/${pick}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't generate the report.");
      setGenerating(false);
    }
  }

  async function rename(month: string, title: string) {
    setRenaming(null);
    setReports((rows) => rows.map((x) => (x.month === month ? { ...x, title: title.trim() || null } : x)));
    await adsApi(base, { method: "PATCH", body: JSON.stringify({ month, title }) }).catch(() => null);
  }

  async function remove(month: string) {
    setConfirmDelete(null);
    setReports((rows) => rows.filter((x) => x.month !== month));
    await adsApi(`${base}?month=${month}`, { method: "DELETE" }).catch(() => null);
  }

  const tiles = (t: Totals, p: Totals | null) => [
    { label: "Amount spent", now: t.spend, was: p?.spend, show: (v: number) => money(v, currency) },
    { label: "Impressions", now: t.impressions, was: p?.impressions, show: compact },
    { label: "Reach (Meta)", now: t.reach, was: p?.reach, show: compact },
    { label: "Link clicks", now: t.clicks, was: p?.clicks, show: compact },
    { label: resultLabel(objective), now: t[r], was: p?.[r], show: compact },
    { label: "Cost per result", now: t[r] ? t.spend / t[r] : null, was: p && p[r] ? p.spend / p[r] : null, show: (v: number) => money(v, currency), lowerIsBetter: true },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Reports</h2>
          <p className="text-sm text-slate-500">Every monthly report generated for this client. Each one covers all the Meta and Google Ads campaigns that ran that month.</p>
        </div>
        {linked && (
          <div className="flex items-center gap-2 self-start">
            {open.length > 0 && (
              <select value={pick} onChange={(e) => setMonth(e.target.value)} disabled={generating} className="h-9 rounded-full border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-brand-olive focus:outline-none">
                {open.map((m) => (
                  <option key={m} value={m}>
                    {monthLabel(m)}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              disabled={generating || loading || !pick}
              onClick={() => void generate()}
              className="inline-flex h-9 items-center gap-2 rounded-full bg-brand-brown px-4 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M12 5v14M5 12h14" />
              </svg>
              {generating ? "Generating…" : "Generate report"}
            </button>
          </div>
        )}
      </div>
      {linked && !loading && open.length === 0 && <p className="text-xs text-slate-500">Reports are generated once a month has finished. Every finished month already has one.</p>}
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      {generating && <LoadingBlock className="h-32" label={`Generating the ${monthLabel(pick)} report from Meta and Google Ads`} />}
      {!linked ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-sm text-slate-600">Link the campaigns to their Meta and Google Ads campaigns first: open a campaign, then its Analytics tab.</p>
      ) : loading ? (
        <LoadingBlock label="Loading reports" />
      ) : reports.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No reports yet.</div>
      ) : (
        <div className="space-y-3">
          {reports.map((report) => {
            const title = report.title || adReportTitle(clientName, report.month);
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
                      {monthLabel(report.month)}
                      <span className="ml-2 rounded-full bg-green-50 px-2 py-0.5 font-semibold text-green-700">
                        Generated{report.saved_at ? ` ${new Date(report.saved_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : ""}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500">{report.campaigns?.length ? report.campaigns.map((c) => c.name).join(", ") : "No campaigns ran this month"}</p>
                  </div>
                  <div className="flex items-center gap-4 text-sm">
                    <a href={`/performance-marketing/${projectId}/report/${report.month}`} className="font-semibold text-brand-olive hover:underline">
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
                {report.totals && (
                  <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                    {tiles(report.totals, report.previous).map((item) => {
                      const change = item.now != null && item.was != null && item.was !== 0 ? ((item.now - item.was) / item.was) * 100 : null;
                      const good = change !== null && (item.lowerIsBetter ? change < 0 : change > 0);
                      return (
                        <div key={item.label} className="rounded-xl border border-slate-200 p-3">
                          <p className="text-lg font-bold tabular-nums text-slate-900">{item.now == null ? "–" : item.show(item.now)}</p>
                          <p className="text-[11px] leading-tight text-slate-600">{item.label}</p>
                          {change !== null && Math.abs(change) >= 0.05 && (
                            <p className={`mt-1 text-[11px] font-semibold ${good ? "text-green-700" : "text-rose-600"}`}>
                              {change > 0 ? "▲" : "▼"} {Math.abs(change).toFixed(1)}% vs last month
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
