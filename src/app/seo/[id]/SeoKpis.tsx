"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { supabaseClient } from "@/lib/supabaseClient";

type Strategy = { id: string; title: string; quarter: string | null };

type Kpi = {
  id: string;
  strategy_id: string | null;
  report_period: string;
  seo_website_blogs: number | null;
  seo_linkedin_articles: number | null;
  seo_pr_offpage: number | null;
  seo_organic_keywords_goal: number | null;
  seo_search_queries_goal: number | null;
  seo_impressions_goal: number | null;
  seo_clicks_goal: number | null;
  seo_tracked_searches: number | null;
  seo_top10_goal: number | null;
  seo_top3_goal: number | null;
  notes: string | null;
  strategy: Strategy | null;
};

const KPI_FIELDS =
  "id, strategy_id, report_period, seo_website_blogs, seo_linkedin_articles, seo_pr_offpage, seo_organic_keywords_goal, seo_search_queries_goal, seo_impressions_goal, seo_clicks_goal, seo_tracked_searches, seo_top10_goal, seo_top3_goal, notes, strategy:social_strategy_links(id, title, quarter)";

type NumberKey = Exclude<keyof Kpi, "id" | "strategy_id" | "report_period" | "notes" | "strategy">;

const DELIVERABLES: { key: NumberKey; label: string }[] = [
  { key: "seo_website_blogs", label: "Website articles" },
  { key: "seo_linkedin_articles", label: "LinkedIn articles" },
  { key: "seo_pr_offpage", label: "Press releases" },
];

const GOALS: { key: NumberKey; label: string; hint: string }[] = [
  { key: "seo_organic_keywords_goal", label: "Organic keywords", hint: "Semrush" },
  { key: "seo_search_queries_goal", label: "Searches showing the site", hint: "Search Console" },
  { key: "seo_impressions_goal", label: "Impressions", hint: "Search Console" },
  { key: "seo_clicks_goal", label: "Clicks", hint: "Search Console" },
  { key: "seo_tracked_searches", label: "Tracked searches", hint: "About 40, English and Arabic" },
  { key: "seo_top10_goal", label: "Tracked in top 10", hint: "Google" },
  { key: "seo_top3_goal", label: "Tracked in top 3", hint: "Google" },
];

function formatNumber(value: number | null) {
  return value === null || value === undefined ? "—" : value.toLocaleString("en-GB");
}

/** SEO & GEO KPI sets: monthly deliverables and search goals, linked to a strategy. */
export default function SeoKpis({ projectId }: { projectId: string }) {
  const [kpis, setKpis] = useState<Kpi[]>([]);
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Kpi | "new" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      supabaseClient.from("social_kpis").select(KPI_FIELDS).eq("project_id", projectId).order("report_period", { ascending: false }),
      supabaseClient.from("social_strategy_links").select("id, title, quarter").eq("project_id", projectId).order("created_at", { ascending: false }),
    ]).then(([kpiRes, strategyRes]) => {
      if (cancelled) return;
      setKpis(
        ((kpiRes.data ?? []) as unknown as (Kpi & { strategy: Strategy | Strategy[] | null })[]).map((row) => ({
          ...row,
          strategy: Array.isArray(row.strategy) ? row.strategy[0] ?? null : row.strategy,
        })),
      );
      setStrategies((strategyRes.data ?? []) as Strategy[]);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [projectId, reloadKey]);

  async function remove(id: string) {
    await supabaseClient.from("social_kpis").delete().eq("id", id);
    setConfirmDelete(null);
    setKpis((items) => items.filter((item) => item.id !== id));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Strategies &amp; KPIs</h2>
          <p className="text-sm text-slate-500">What we deliver each period and the search goals we report against.</p>
        </div>
        <button
          type="button"
          onClick={() => setEditing("new")}
          className="inline-flex items-center gap-2 self-start rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
          Add KPIs
        </button>
      </div>

      {loading ? (
        <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
      ) : kpis.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No KPIs yet. Add the deliverables and goals for a period.</div>
      ) : (
        <div className="space-y-3">
          {kpis.map((kpi) => (
            <div key={kpi.id} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-base font-semibold text-slate-900">{kpi.report_period}</p>
                  <p className="text-xs text-slate-500">{kpi.strategy ? `Strategy: ${kpi.strategy.title}` : "Not linked to a strategy"}</p>
                </div>
                <div className="flex items-center gap-4 text-sm">
                  {confirmDelete === kpi.id ? (
                    <>
                      <span className="text-slate-600">Delete these KPIs?</span>
                      <button type="button" onClick={() => void remove(kpi.id)} className="font-semibold text-rose-600 hover:underline">
                        Delete
                      </button>
                      <button type="button" onClick={() => setConfirmDelete(null)} className="font-semibold text-slate-600 hover:underline">
                        Keep
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" onClick={() => setEditing(kpi)} className="font-semibold text-brand-olive hover:underline">
                        Edit
                      </button>
                      <button type="button" onClick={() => setConfirmDelete(kpi.id)} className="font-semibold text-slate-500 hover:text-rose-600">
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_2fr]">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-900">Deliverables</p>
                  <div className="grid grid-cols-3 gap-2">
                    {DELIVERABLES.map((item) => (
                      <div key={item.key} className="rounded-xl bg-brand-cream p-3 text-center">
                        <p className="text-lg font-bold text-brand-brown">{formatNumber(kpi[item.key])}</p>
                        <p className="text-[11px] text-slate-600">{item.label}</p>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-900">Goals</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {GOALS.map((item) => (
                      <div key={item.key} className="rounded-xl border border-slate-200 p-3">
                        <p className="text-lg font-bold text-slate-900">{formatNumber(kpi[item.key])}</p>
                        <p className="text-[11px] leading-tight text-slate-600">{item.label}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              {kpi.notes && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{kpi.notes}</p>}
            </div>
          ))}
        </div>
      )}

      {editing && (
        <KpiModal
          projectId={projectId}
          kpi={editing === "new" ? null : editing}
          strategies={strategies}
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

function KpiModal({ projectId, kpi, strategies, onClose, onSaved }: { projectId: string; kpi: Kpi | null; strategies: Strategy[]; onClose: () => void; onSaved: () => void }) {
  const [period, setPeriod] = useState(kpi?.report_period ?? "");
  const [strategyId, setStrategyId] = useState(kpi?.strategy_id ?? "");
  const [notes, setNotes] = useState(kpi?.notes ?? "");
  const [values, setValues] = useState<Partial<Record<NumberKey, string>>>(() =>
    Object.fromEntries([...DELIVERABLES, ...GOALS].map((item) => [item.key, kpi?.[item.key] != null ? String(kpi[item.key]) : ""])),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!period.trim()) {
      setError("Add the period, for example 2027-01 or 2027-Q1.");
      return;
    }
    setSaving(true);
    setError(null);
    const numbers = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value === "" || value === undefined ? null : Number(value)]));
    const payload = { project_id: projectId, report_period: period.trim(), strategy_id: strategyId || null, notes: notes.trim() || null, ...numbers, updated_at: new Date().toISOString() };
    const result = kpi ? await supabaseClient.from("social_kpis").update(payload).eq("id", kpi.id) : await supabaseClient.from("social_kpis").insert(payload);
    setSaving(false);
    if (result.error) {
      setError(result.error.message);
      return;
    }
    onSaved();
  }

  const input = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";
  const numberField = (key: NumberKey, label: string, hint?: string) => (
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
          <h2 className="text-lg font-semibold text-slate-900">{kpi ? "Edit KPIs" : "Add KPIs"}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-xl leading-none text-slate-500 hover:bg-slate-100">
            ×
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Period <span className="text-rose-500">*</span>
              </label>
              <input value={period} onChange={(event) => setPeriod(event.target.value)} placeholder="2027-01 or 2027-Q1" className={input} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Strategy</label>
              <select value={strategyId} onChange={(event) => setStrategyId(event.target.value)} className={input}>
                <option value="">Not linked</option>
                {strategies.map((strategy) => (
                  <option key={strategy.id} value={strategy.id}>
                    {strategy.title}
                    {strategy.quarter ? ` (${strategy.quarter})` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <section>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-900">Deliverables this period</p>
            <div className="grid gap-3 sm:grid-cols-3">{DELIVERABLES.map((item) => numberField(item.key, item.label))}</div>
          </section>
          <section>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-900">Goals</p>
            <div className="grid gap-3 sm:grid-cols-2">{GOALS.map((item) => numberField(item.key, item.label, item.hint))}</div>
            <p className="mt-2 text-xs text-slate-500">Take each starting figure from the latest report the client has already seen.</p>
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
