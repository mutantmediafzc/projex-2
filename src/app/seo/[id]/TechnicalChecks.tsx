"use client";

import { useEffect, useMemo, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { loadUserNames } from "@/lib/creativesData";
import { TECHNICAL_CHECK_GROUPS } from "@/lib/seoTechnicalChecks";

type Done = { completed_on: string; completed_by: string | null };

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** SEO & GEO > client > Technical Checks: tick an item to mark it done
 *  (dated today, editable); untick to clear it. One row per done item. */
export default function TechnicalChecks({ clientId }: { clientId: string }) {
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

  const total = useMemo(() => TECHNICAL_CHECK_GROUPS.reduce((n, g) => n + g.items.length, 0), []);
  const completed = Object.keys(done).filter((k) => TECHNICAL_CHECK_GROUPS.some((g) => g.items.some((i) => i.key === k))).length;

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
          <p className="text-sm text-slate-500">SEO, GEO, AEO and tracking setup. Tick an item when it is done; the date can be changed.</p>
        </div>
        <div className="min-w-[180px]">
          <p className="mb-1 text-right text-sm font-semibold text-slate-900">
            {completed} / {total} done
          </p>
          <div className="h-2 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-brand-olive transition-all" style={{ width: `${total ? (completed / total) * 100 : 0}%` }} />
          </div>
        </div>
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {TECHNICAL_CHECK_GROUPS.map((group) => {
        const groupDone = group.items.filter((i) => done[i.key]).length;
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
                const d = done[item.key];
                return (
                  <li key={item.key} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
                    <label className="flex flex-1 cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={!!d}
                        disabled={busy === item.key}
                        onChange={(e) => void (e.target.checked ? mark(item.key, today()) : clear(item.key))}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-brand-olive"
                      />
                      <span className={`text-sm ${d ? "text-slate-500 line-through decoration-slate-300" : "text-slate-900"}`}>{item.label}</span>
                    </label>
                    <div className="flex items-center gap-2 pl-7 sm:pl-0">
                      <input
                        type="date"
                        aria-label={`Completed on: ${item.label}`}
                        value={d?.completed_on ?? ""}
                        disabled={busy === item.key}
                        onChange={(e) => void (e.target.value ? mark(item.key, e.target.value) : clear(item.key))}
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
