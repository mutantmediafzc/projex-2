"use client";

import { useEffect, useMemo, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { loadUserNames } from "@/lib/creativesData";
import { MONTHLY_CHECK_GROUPS, TECHNICAL_CHECK_GROUPS, monthlyItemKey } from "@/lib/seoTechnicalChecks";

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

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [res, users] = await Promise.all([
        supabaseClient.from("seo_technical_checks").select("item_key, completed_on, completed_by").eq("client_id", clientId),
        loadUserNames(),
      ]);
      if (!alive) return;
      if (res.error) setError(res.error.message);
      const map: Record<string, Done> = {};
      ((res.data ?? []) as { item_key: string; completed_on: string; completed_by: string | null }[]).forEach((r) => {
        map[r.item_key] = { completed_on: r.completed_on, completed_by: r.completed_by };
      });
      setDone(map);
      setNames(users);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [clientId]);

  const groups = view === "monthly" ? MONTHLY_CHECK_GROUPS : TECHNICAL_CHECK_GROUPS;
  const keyFor = (key: string) => (view === "monthly" ? monthlyItemKey(key, month) : key);
  const total = useMemo(() => groups.reduce((n, g) => n + g.items.length, 0), [groups]);
  const completed = groups.reduce((n, g) => n + g.items.filter((i) => done[view === "monthly" ? monthlyItemKey(i.key, month) : i.key]).length, 0);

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Technical checks</h2>
          <p className="text-sm text-slate-500">
            {view === "monthly"
              ? "Done every month. Each month starts empty. Tick an item when it is done; the date can be changed."
              : "One-time SEO, GEO, AEO and tracking setup. Tick an item when it is done; the date can be changed."}
          </p>
        </div>
        <div className="min-w-[180px]">
          <p className="mb-1 text-right text-sm font-semibold text-slate-900">
            {completed} / {total} done{view === "monthly" ? ` in ${monthLabel(month).split(" ")[0]}` : ""}
          </p>
          <div className="h-2 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-brand-olive transition-all" style={{ width: `${total ? (completed / total) * 100 : 0}%` }} />
          </div>
        </div>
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
        {view === "monthly" && (
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Previous month" onClick={() => setMonth((m) => shiftMonth(m, -1))} className="h-8 w-8 rounded-full border border-slate-200 bg-white text-slate-600 hover:text-slate-900">
              ‹
            </button>
            <span className="min-w-[130px] text-center text-sm font-semibold text-slate-900">{monthLabel(month)}</span>
            <button type="button" aria-label="Next month" onClick={() => setMonth((m) => shiftMonth(m, 1))} className="h-8 w-8 rounded-full border border-slate-200 bg-white text-slate-600 hover:text-slate-900">
              ›
            </button>
          </div>
        )}
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {groups.map((group) => {
        const groupDone = group.items.filter((i) => done[keyFor(i.key)]).length;
        return (
          <section key={group.key} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-900">{group.title}</h3>
                {group.intro && <p className="text-xs text-slate-500">{group.intro}</p>}
              </div>
              <span className="text-xs font-semibold text-slate-500">
                {groupDone} / {group.items.length}
              </span>
            </div>
            <ul className="divide-y divide-slate-100">
              {group.items.map((item) => {
                const k = keyFor(item.key);
                const d = done[k];
                return (
                  <li key={k} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
                    <label className="flex flex-1 cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={!!d}
                        disabled={busy === k}
                        onChange={(e) => void (e.target.checked ? mark(k, view === "monthly" ? defaultDateFor(month) : today()) : clear(k))}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-brand-olive"
                      />
                      <span className={`text-sm ${d ? "text-slate-500 line-through decoration-slate-300" : "text-slate-900"}`}>{item.label}</span>
                    </label>
                    <div className="flex items-center gap-2 pl-7 sm:pl-0">
                      <input
                        type="date"
                        aria-label={`Completed on: ${item.label}`}
                        value={d?.completed_on ?? ""}
                        disabled={busy === k}
                        onChange={(e) => void (e.target.value ? mark(k, e.target.value) : clear(k))}
                        className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900"
                      />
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
