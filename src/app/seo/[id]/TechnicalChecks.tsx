"use client";

import { useEffect, useMemo, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { loadUserNames } from "@/lib/creativesData";
import { AUTO_MONTHLY_ITEMS, MONTHLY_CHECK_GROUPS, TECHNICAL_CHECK_GROUPS, autoMonthlyDone, isCreatedReport, monthlyItemKey } from "@/lib/seoTechnicalChecks";

type Done = { completed_on: string; completed_by: string | null };

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const currentMonth = () => today().slice(0, 7);

function shiftMonth(month: string, by: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

/** Ticking in a month other than this one dates the item inside that month. */
function defaultDateFor(month: string) {
  const t = today();
  if (t.startsWith(month)) return t;
  if (month < t.slice(0, 7)) {
    const [y, m] = month.split("-").map(Number);
    return `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
  }
  return `${month}-01`;
}

/** SEO & GEO > client > Technical Checks. Monthly: a checklist that starts
 *  empty every month. One-time setup: the foundation and tracking setup.
 *  Tick an item to mark it done (dated, editable); untick to clear it. */
export default function TechnicalChecks({ clientId }: { clientId: string }) {
  const [view, setView] = useState<"monthly" | "setup">("monthly");
  const [month, setMonth] = useState(currentMonth);
  const [done, setDone] = useState<Record<string, Done>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [created, setCreated] = useState<{ reports: Set<string>; strategies: Set<string> }>({ reports: new Set(), strategies: new Set() });

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [res, users, reports, strategies] = await Promise.all([
        supabaseClient.from("seo_technical_checks").select("item_key, completed_on, completed_by").eq("client_id", clientId),
        loadUserNames(),
        supabaseClient.from("social_reports").select("report_month, kpi_data").eq("project_id", clientId),
        supabaseClient.from("seo_strategies").select("month").eq("project_id", clientId),
      ]);
      if (!alive) return;
      if (res.error) setError(res.error.message);
      const map: Record<string, Done> = {};
      ((res.data ?? []) as { item_key: string; completed_on: string; completed_by: string | null }[]).forEach((r) => {
        map[r.item_key] = { completed_on: r.completed_on, completed_by: r.completed_by };
      });
      setDone(map);
      setNames(users);
      setCreated({
        reports: new Set(((reports.data ?? []) as { report_month: string; kpi_data: unknown }[]).filter((r) => isCreatedReport(r.kpi_data)).map((r) => r.report_month.slice(0, 7))),
        strategies: new Set(((strategies.data ?? []) as { month: string }[]).map((r) => r.month.slice(0, 7))),
      });
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [clientId]);

  const groups = view === "monthly" ? MONTHLY_CHECK_GROUPS : TECHNICAL_CHECK_GROUPS;
  const keyFor = (key: string) => (view === "monthly" ? monthlyItemKey(key, month) : key);
  const total = useMemo(() => groups.reduce((n, g) => n + g.items.length, 0), [groups]);
  // Automatic monthly items are done when Cream has the report or strategy, not from a tick.
  const isDone = (key: string) =>
    view === "monthly" && AUTO_MONTHLY_ITEMS[key] ? autoMonthlyDone(key, month, created) : Boolean(done[view === "monthly" ? monthlyItemKey(key, month) : key]);
  const completed = groups.reduce((n, g) => n + g.items.filter((i) => isDone(i.key)).length, 0);

  async function mark(key: string, date: string) {
    setBusy(key);
    const { data: auth } = await supabaseClient.auth.getUser();
    const by = auth.user?.id ?? null;
    const { error: err } = await supabaseClient
      .from("seo_technical_checks")
      .upsert({ client_id: clientId, item_key: key, completed_on: date, completed_by: by, updated_at: new Date().toISOString() }, { onConflict: "client_id,item_key" });
    setBusy(null);
    if (err) return setError(err.message);
    setError(null);
    setDone((d) => ({ ...d, [key]: { completed_on: date, completed_by: by } }));
  }

  async function clear(key: string) {
    setBusy(key);
    const { error: err } = await supabaseClient.from("seo_technical_checks").delete().eq("client_id", clientId).eq("item_key", key);
    setBusy(null);
    if (err) return setError(err.message);
    setError(null);
    setDone((d) => {
      const next = { ...d };
      delete next[key];
      return next;
    });
  }

  if (loading) return <p className="text-sm text-slate-500">Loading checklist…</p>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Technical Checks</h2>
          <p className="text-sm text-slate-500">
            {view === "monthly" ? `${monthLabel(month)}: ` : "One-time setup: "}
            <strong className="text-slate-800">
              {completed} of {total} done
            </strong>
            .
          </p>
        </div>
        {view === "monthly" && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMonth((m) => shiftMonth(m, -1))}
              aria-label="Previous month"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
            >
              ←
            </button>
            <span className="min-w-[150px] text-center text-base font-semibold text-slate-900">{monthLabel(month)}</span>
            <button
              type="button"
              onClick={() => setMonth((m) => shiftMonth(m, 1))}
              aria-label="Next month"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
            >
              →
            </button>
            <button
              type="button"
              onClick={() => setMonth(currentMonth())}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Today
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-slate-200 bg-white p-1 text-sm">
          {(
            [
              ["monthly", "Monthly"],
              ["setup", "One-time setup"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setView(key)}
              className={`rounded-full px-4 py-1.5 font-medium transition-colors ${view === key ? "bg-brand-olive text-white" : "text-slate-600 hover:text-slate-900"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="min-w-[200px]">
          <p className="mb-1 text-right text-sm font-semibold text-slate-900">{total ? Math.round((completed / total) * 100) : 0}% completed</p>
          <div className="h-2 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-brand-olive transition-all" style={{ width: `${total ? (completed / total) * 100 : 0}%` }} />
          </div>
        </div>
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {groups.map((group) => {
        const groupDone = group.items.filter((i) => isDone(i.key)).length;
        return (
          <section key={group.key} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-900">{group.title}</h3>
                {group.intro && <p className="text-xs text-slate-500">{group.intro}</p>}
              </div>
              <span className="text-xs font-semibold text-slate-500">
                {group.items.length ? Math.round((groupDone / group.items.length) * 100) : 0}% · {groupDone} / {group.items.length}
              </span>
            </div>
            <ul className="divide-y divide-slate-100">
              {group.items.map((item) => {
                const k = keyFor(item.key);
                const auto = view === "monthly" ? AUTO_MONTHLY_ITEMS[item.key] : undefined;
                const d = auto ? undefined : done[k];
                const ticked = isDone(item.key);
                return (
                  <li key={k} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
                    <label className={`flex flex-1 items-start gap-3 ${auto ? "cursor-default" : "cursor-pointer"}`}>
                      <input
                        type="checkbox"
                        checked={ticked}
                        disabled={Boolean(auto) || busy === k}
                        onChange={(e) => void (e.target.checked ? mark(k, view === "monthly" ? defaultDateFor(month) : today()) : clear(k))}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-brand-olive disabled:cursor-default"
                      />
                      <span className="min-w-0">
                        <span className={`block text-sm ${ticked ? "text-slate-500 line-through decoration-slate-300" : "text-slate-900"}`}>{item.label}</span>
                        {auto && <span className="mt-0.5 block text-xs text-slate-500">Automatic. {auto}</span>}
                      </span>
                    </label>
                    <div className="flex items-center gap-2 pl-7 sm:pl-0">
                      {d?.completed_by && names[d.completed_by] && (
                        <span className="whitespace-nowrap text-xs text-slate-500">{names[d.completed_by]}</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
