"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import {
  SOCIAL_DELIVERABLES,
  emptyDeliverables,
  shiftMonth,
  socialStrategyTitle,
  type SocialStrategyData,
  type SocialStrategyRow,
} from "@/lib/socialStrategy";
import LoadingBlock from "@/components/LoadingBlock";
import StrategyListCard from "@/components/StrategyListCard";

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
      const empty: SocialStrategyData = { basedOn: null, focus: "", priorities: [], pillars: [], targets: [], deliverables: emptyDeliverables() };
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
          {items.map((row, i) => {
            const month = row.month.slice(0, 7);
            const d = row.data ?? ({} as SocialStrategyData);
            return (
              <StrategyListCard
                key={row.id}
                href={`/social-media/${projectId}/strategy/${month}`}
                month={month}
                index={i}
                title={row.title || socialStrategyTitle(clientName, month)}
                focus={d.focus}
                basedOn={d.basedOn}
                published={row.status === "published"}
                chips={SOCIAL_DELIVERABLES.filter((x) => (d.deliverables?.[x.key] ?? 0) > 0).map((x) => `${d.deliverables[x.key]} ${x.label.toLowerCase()}`)}
                confirming={confirmDelete === row.id}
                onPublish={() => void setStatus(row, row.status === "published" ? "draft" : "published")}
                onAskDelete={() => setConfirmDelete(row.id)}
                onDelete={() => void remove(row.id)}
                onKeep={() => setConfirmDelete(null)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
