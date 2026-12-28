"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import {
  PLATFORM_NAMES,
  SOCIAL_DELIVERABLES,
  emptyDeliverables,
  monthLabel,
  shiftMonth,
  socialStrategyTitle,
  type SocialStrategyData,
  type SocialStrategyRow,
} from "@/lib/socialStrategy";
import LoadingBlock from "@/components/LoadingBlock";

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? "–" : n.toLocaleString("en-GB"));

async function draftFrom(projectId: string, reportMonth: string) {
  const { data: s } = await supabaseClient.auth.getSession();
  const res = await fetch(`/api/social-media/${projectId}/strategy-draft`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.session?.access_token ?? ""}` },
    body: JSON.stringify({ reportMonth }),
  });
  const body = (await res.json().catch(() => ({}))) as { created?: boolean; month?: string; error?: string };
  if (!res.ok) throw new Error(body.error ?? "Could not draft the strategy");
  return body as { created: boolean; month: string };
}

/** Strategy tab: one social media strategy per month, drafted from the previous month's report, edited, then published. */
export default function SocialStrategies({ projectId, clientName }: { projectId: string; clientName: string }) {
  const router = useRouter();
  const [items, setItems] = useState<SocialStrategyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabaseClient.from("social_strategies").select("*").eq("project_id", projectId).order("month", { ascending: false });
    setItems((data ?? []) as SocialStrategyRow[]);
    setLoading(false);
  }, [projectId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  /** Opens next month's strategy: drafted from the latest written report when there is one, otherwise blank. */
  async function addStrategy() {
    setBusy(true);
    setError(null);
    try {
      const taken = new Set(items.map((r) => r.month.slice(0, 7)));
      const { data: reports } = await supabaseClient
        .from("social_monthly_reports")
        .select("month")
        .eq("project_id", projectId)
        .not("narrative", "is", null)
        .order("month", { ascending: false })
        .limit(1);
      const latest = (reports?.[0]?.month as string | undefined)?.slice(0, 7);
      if (latest && !taken.has(shiftMonth(latest, 1))) {
        const result = await draftFrom(projectId, latest);
        return router.push(`/social-media/${projectId}/strategy/${result.month}`);
      }
      const now = new Date(Date.now() + 4 * 3_600_000);
      let month = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
      while (taken.has(month)) month = shiftMonth(month, 1);
      const empty: SocialStrategyData = { basedOn: null, focus: "", priorities: [], pillars: [], themes: [], targets: [], deliverables: emptyDeliverables() };
      const { data: auth } = await supabaseClient.auth.getUser();
      const { error: insertError } = await supabaseClient
        .from("social_strategies")
        .insert({ project_id: projectId, month: `${month}-01`, title: socialStrategyTitle(clientName, month), data: empty, created_by_user_id: auth.user?.id ?? null });
      if (insertError) throw new Error(insertError.message);
      router.push(`/social-media/${projectId}/strategy/${month}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add the strategy");
      setBusy(false);
    }
  }

  async function setStatus(row: SocialStrategyRow, status: "draft" | "published") {
    await supabaseClient.from("social_strategies").update({ status, updated_at: new Date().toISOString() }).eq("id", row.id);
    setItems((list) => list.map((r) => (r.id === row.id ? { ...r, status } : r)));
  }

  async function remove(id: string) {
    await supabaseClient.from("social_strategies").delete().eq("id", id);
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
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No strategy yet. Write a monthly report in the Reports tab, then draft next month&apos;s strategy from it, or add one here.</div>
      ) : (
        <div className="space-y-3">
          {items.map((row) => {
            const month = row.month.slice(0, 7);
            const d = row.data ?? ({} as SocialStrategyData);
            return (
              <div key={row.id} className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-semibold text-slate-900">{row.title || socialStrategyTitle(clientName, month)}</p>
                    <p className="text-xs text-slate-500">
                      {monthLabel(month)}
                      <span className={`ml-2 rounded-full px-2 py-0.5 font-semibold ${row.status === "published" ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700"}`}>{row.status === "published" ? "Published to client" : "Draft"}</span>
                    </p>
                    {d.basedOn && <p className="text-xs text-slate-500">Drafted from the {monthLabel(d.basedOn)} report</p>}
                  </div>
                  <div className="flex items-center gap-4 text-sm">
                    <a href={`/social-media/${projectId}/strategy/${month}`} className="font-semibold text-brand-olive hover:underline">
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
                {(d.targets ?? []).length > 0 && (
                  <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                    {d.targets.map((t) => (
                      <div key={`${t.platform}-${t.key}`} className="rounded-xl border border-slate-200 p-3">
                        <p className="text-lg font-bold text-slate-900">{fmt(t.target)}</p>
                        <p className="text-[11px] leading-tight text-slate-600">
                          {PLATFORM_NAMES[t.platform] ?? t.platform} {t.label.toLowerCase()}
                        </p>
                        {t.baseline !== null && <p className="mt-1 text-[11px] text-slate-500">from {fmt(t.baseline)}</p>}
                      </div>
                    ))}
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-700">
                  <span>
                    <strong>{d.priorities?.length ?? 0}</strong> priorities
                  </span>
                  {SOCIAL_DELIVERABLES.map((x) => (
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
