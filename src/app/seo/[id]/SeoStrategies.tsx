"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import { monthLabel, shiftMonth } from "@/lib/seoArticles";
import { DELIVERABLES, TARGET_METRICS, strategyMonthFor, strategyTitle, type StrategyData, type StrategyRow } from "@/lib/seoStrategy";
import LoadingBlock from "@/components/LoadingBlock";

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("en-GB"));

async function authed(url: string, body: unknown) {
  const { data: s } = await supabaseClient.auth.getSession();
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.session?.access_token ?? ""}` }, body: JSON.stringify(body) });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((payload as { error?: string }).error ?? "Request failed");
  return payload as { created: boolean; month: string };
}

/** Strategy tab: one strategy per month, drafted from the previous month's report, edited, then published to the client. */
export default function SeoStrategies({ projectId, clientName }: { projectId: string; clientName: string }) {
  const router = useRouter();
  const [items, setItems] = useState<StrategyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabaseClient.from("seo_strategies").select("*").eq("project_id", projectId).order("month", { ascending: false });
    setItems((data ?? []) as StrategyRow[]);
    setLoading(false);
    return (data ?? []) as StrategyRow[];
  }, [projectId]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const rows = await load();
      // The latest generated report drafts next month's strategy if the team hasn't got one yet.
      const { data: reports } = await supabaseClient.from("social_reports").select("report_month, kpi_data").eq("project_id", projectId).order("report_month", { ascending: false }).limit(3);
      const latest = (reports ?? []).find((r) => (r.kpi_data as { generated?: boolean; draft?: boolean } | null)?.generated && !(r.kpi_data as { draft?: boolean }).draft);
      if (!alive || !latest) return;
      const reportMonth = (latest.report_month as string).slice(0, 7);
      if (rows.some((r) => r.month.slice(0, 7) === strategyMonthFor(reportMonth))) return;
      const result = await authed(`/api/seo/${projectId}/strategy-draft`, { reportMonth }).catch(() => null);
      if (alive && result?.created) await load();
    })();
    return () => {
      alive = false;
    };
  }, [projectId, load]);

  /** Opens next month's strategy: drafted from the latest report when there is one, otherwise blank. */
  async function addStrategy() {
    setBusy(true);
    setError(null);
    try {
      const { data: reports } = await supabaseClient.from("social_reports").select("report_month, kpi_data").eq("project_id", projectId).order("report_month", { ascending: false }).limit(3);
      const latest = (reports ?? []).find((r) => (r.kpi_data as { generated?: boolean; draft?: boolean } | null)?.generated && !(r.kpi_data as { draft?: boolean }).draft);
      const taken = new Set(items.map((r) => r.month.slice(0, 7)));
      if (latest) {
        const reportMonth = (latest.report_month as string).slice(0, 7);
        if (!taken.has(strategyMonthFor(reportMonth))) {
          const result = await authed(`/api/seo/${projectId}/strategy-draft`, { reportMonth });
          return router.push(`/seo/${projectId}/strategy/${result.month}`);
        }
      }
      const now = new Date();
      let month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      while (taken.has(month)) month = shiftMonth(month, 1);
      const empty: StrategyData = { basedOn: null, focus: "", priorities: [], targets: TARGET_METRICS.map((t) => ({ ...t, baseline: null, target: null })), deliverables: { on_page: null, linkedin: null, gmb: null, pr: null } };
      const { data: auth } = await supabaseClient.auth.getUser();
      const { error: insertError } = await supabaseClient.from("seo_strategies").insert({ project_id: projectId, month: `${month}-01`, title: strategyTitle(clientName, month), data: empty, created_by_user_id: auth.user?.id ?? null });
      if (insertError) throw new Error(insertError.message);
      router.push(`/seo/${projectId}/strategy/${month}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add the strategy");
      setBusy(false);
    }
  }

  async function setStatus(row: StrategyRow, status: "draft" | "published") {
    await supabaseClient.from("seo_strategies").update({ status, updated_at: new Date().toISOString() }).eq("id", row.id);
    setItems((list) => list.map((r) => (r.id === row.id ? { ...r, status } : r)));
  }

  async function remove(id: string) {
    await supabaseClient.from("seo_strategies").delete().eq("id", id);
    setConfirmDelete(null);
    setItems((list) => list.filter((r) => r.id !== id));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Strategy</h2>
          <p className="text-sm text-slate-500">Each month&apos;s plan, drafted from the previous month&apos;s report. Edit it, then publish it to the client&apos;s link.</p>
        </div>
        <button type="button" disabled={busy || loading} onClick={() => void addStrategy()} className="inline-flex items-center gap-2 self-start rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
          {busy ? "Opening…" : "Add strategy"}
        </button>
      </div>
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {loading ? (
        <LoadingBlock label="Loading strategies" />
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No strategy yet. One is drafted automatically when a monthly report is generated.</div>
      ) : (
        <div className="space-y-3">
          {items.map((row) => {
            const month = row.month.slice(0, 7);
            const d = row.data ?? ({} as StrategyData);
            return (
              <div key={row.id} className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-semibold text-slate-900">{row.title || strategyTitle(clientName, month)}</p>
                    <p className="text-xs text-slate-500">
                      {monthLabel(month)}
                      <span className={`ml-2 rounded-full px-2 py-0.5 font-semibold ${row.status === "published" ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700"}`}>{row.status === "published" ? "Published to client" : "Draft"}</span>
                    </p>
                    {d.basedOn && <p className="text-xs text-slate-500">Drafted from the {monthLabel(d.basedOn)} report</p>}
                  </div>
                  <div className="flex items-center gap-4 text-sm">
                    <a href={`/seo/${projectId}/strategy/${month}`} className="font-semibold text-brand-olive hover:underline">
                      Open strategy
                    </a>
                    {confirmDelete === row.id ? (
                      <>
                        <span className="text-slate-600">Delete this strategy?</span>
                        <button type="button" onClick={() => void remove(row.id)} className="font-semibold text-rose-600 hover:underline">
                          Delete
                        </button>
                        <button type="button" onClick={() => setConfirmDelete(null)} className="font-semibold text-slate-600 hover:underline">
                          Keep
                        </button>
                      </>
                    ) : (
                      <>
                        <button type="button" onClick={() => void setStatus(row, row.status === "published" ? "draft" : "published")} className="font-semibold text-brand-olive hover:underline">
                          {row.status === "published" ? "Unpublish" : "Publish"}
                        </button>
                        <button type="button" onClick={() => setConfirmDelete(row.id)} className="font-semibold text-slate-500 hover:text-rose-600">
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {d.focus && <p className="mt-3 text-sm text-slate-700">{d.focus}</p>}
                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                  {(d.targets ?? []).map((t) => (
                    <div key={t.key} className="rounded-xl border border-slate-200 p-3">
                      <p className="text-lg font-bold text-slate-900">{fmt(t.target)}</p>
                      <p className="text-[11px] leading-tight text-slate-600">{t.label}</p>
                      {t.baseline !== null && <p className="mt-1 text-[11px] text-slate-500">from {fmt(t.baseline)}</p>}
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-700">
                  <span>
                    <strong>{d.priorities?.length ?? 0}</strong> priorities
                  </span>
                  {DELIVERABLES.map((x) => (
                    <span key={x.key} className="text-slate-500">
                      {x.label}: {fmt(d.deliverables?.[x.key])}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
