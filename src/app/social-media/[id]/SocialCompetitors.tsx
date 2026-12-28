"use client";

import { useCallback, useEffect, useState } from "react";
import MonthPicker from "@/components/MonthPicker";
import { supabaseClient } from "@/lib/supabaseClient";
import { PLATFORM_ICONS } from "./socialMediaUtils";
import type { CompetitorMetrics, CompetitorPost } from "@/lib/social/competitors";
import LoadingBlock from "@/components/LoadingBlock";

export type CompetitorAccount = {
  id: string;
  platform: "instagram" | "youtube";
  handle: string;
  name: string | null;
  avatar: string | null;
  url: string | null;
  is_self: boolean;
  metrics: CompetitorMetrics;
  previous: CompetitorMetrics;
  top_posts: CompetitorPost[];
  error: string | null;
  fetched_at: string | null;
};

const thisMonth = () => {
  const d = new Date(Date.now() + 4 * 3_600_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const fmt = (v?: number) => (v == null ? "–" : Math.round(v).toLocaleString("en-GB"));

async function api<T>(url: string, init: RequestInit = {}) {
  const { data } = await supabaseClient.auth.getSession();
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? "Something went wrong");
  return body as T;
}

const COLUMNS: { key: keyof CompetitorMetrics; label: string; only?: "youtube"; percent?: boolean }[] = [
  { key: "followers", label: "Followers" },
  { key: "posts", label: "Posts this month" },
  { key: "avg_views", label: "Avg views", only: "youtube" },
  { key: "avg_likes", label: "Avg likes" },
  { key: "avg_comments", label: "Avg comments" },
  { key: "engagement_rate", label: "Engagement rate", percent: true },
];

/** The comparison table for one platform: the client first, then its competitors. Shared with the monthly report. */
export function CompetitorTable({ platform, accounts, onRemove, busy }: { platform: "instagram" | "youtube"; accounts: CompetitorAccount[]; onRemove?: (id: string) => void; busy?: boolean }) {
  const cols = COLUMNS.filter((c) => !c.only || c.only === platform);
  const best = Object.fromEntries(cols.map((c) => [c.key, Math.max(...accounts.map((a) => a.metrics[c.key] ?? -Infinity))]));
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <th className="px-4 py-2 text-left">Account</th>
            {cols.map((c) => (
              <th key={c.key} className="px-4 py-2 text-right">
                {c.label}
              </th>
            ))}
            {onRemove && <th className="w-16" />}
          </tr>
        </thead>
        <tbody>
          {accounts.map((a) => (
            <tr key={a.id} className={`border-b border-slate-100 last:border-b-0 ${a.is_self ? "bg-brand-olive-tint/40" : ""}`}>
              <td className="px-4 py-2.5">
                <a href={a.url ?? undefined} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5">
                  {a.avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={a.avatar} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
                  ) : (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-500">{(a.name ?? a.handle).charAt(0).toUpperCase()}</span>
                  )}
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-slate-900">
                      {a.name ?? a.handle}
                      {a.is_self && <span className="ml-2 rounded-full bg-brand-olive px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Client</span>}
                    </span>
                    <span className="block truncate text-xs text-slate-500">{a.error ? <span className="text-rose-600">{a.error}</span> : platform === "instagram" ? `@${a.handle}` : a.handle}</span>
                  </span>
                </a>
              </td>
              {cols.map((c) => {
                const v = a.metrics[c.key];
                const p = a.previous[c.key];
                const change = v != null && p != null && c.key === "followers" ? v - p : null;
                return (
                  <td key={c.key} className={`px-4 py-2.5 text-right tabular-nums ${v != null && v === best[c.key] && accounts.length > 1 ? "font-bold text-brand-olive" : "text-slate-800"}`}>
                    {v == null ? "–" : c.percent ? `${v.toFixed(2)}%` : fmt(v)}
                    {change != null && change !== 0 && (
                      <span className={`block text-xs font-semibold ${change > 0 ? "text-green-700" : "text-rose-600"}`}>
                        {change > 0 ? "+" : ""}
                        {fmt(change)} vs last month
                      </span>
                    )}
                  </td>
                );
              })}
              {onRemove && (
                <td className="px-2 text-right">
                  {!a.is_self && (
                    <button type="button" disabled={busy} onClick={() => onRemove(a.id)} className="text-xs font-semibold text-slate-400 hover:text-rose-600 disabled:opacity-50">
                      Remove
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Their best posts of the month, across all competitors on a platform. */
export function CompetitorTopPosts({ accounts }: { accounts: CompetitorAccount[] }) {
  const posts = accounts
    .filter((a) => !a.is_self)
    .flatMap((a) => a.top_posts.map((p) => ({ ...p, account: a })))
    .sort((x, y) => (y.views ?? 0) - (x.views ?? 0) || (y.likes ?? 0) + (y.comments ?? 0) - ((x.likes ?? 0) + (x.comments ?? 0)))
    .slice(0, 6);
  if (!posts.length) return null;
  return (
    <div className="mt-4 grid gap-2 md:grid-cols-2">
      {posts.map((p) => (
        <a key={`${p.account.id}-${p.id}`} href={p.url ?? undefined} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 hover:bg-slate-50">
          {p.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.image} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
          ) : (
            <span className="h-12 w-12 shrink-0 rounded-lg bg-slate-100" />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-semibold text-slate-500">{p.account.name ?? p.account.handle}</span>
            <span className="block truncate text-sm text-slate-900">{p.caption || "Untitled post"}</span>
          </span>
          <span className="shrink-0 text-right text-xs text-slate-600">
            {p.views != null && <span className="block font-semibold text-slate-900">{fmt(p.views)} views</span>}
            <span className="block">
              {fmt(p.likes ?? undefined)} likes · {fmt(p.comments ?? undefined)} comments
            </span>
          </span>
        </a>
      ))}
    </div>
  );
}

/** Competitors tab: the client's watch list of public Instagram and YouTube accounts, measured the same way as the client. */
export default function SocialCompetitors({ projectId }: { projectId: string }) {
  const [month, setMonth] = useState(thisMonth());
  const [accounts, setAccounts] = useState<CompetitorAccount[] | null>(null);
  const [platform, setPlatform] = useState<"instagram" | "youtube">("instagram");
  const [handle, setHandle] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ accounts: CompetitorAccount[] }>(`/api/social-media/${projectId}/competitors?month=${month}`);
    setAccounts(r.accounts);
  }, [projectId, month]);

  useEffect(() => {
    let alive = true;
    api<{ accounts: CompetitorAccount[] }>(`/api/social-media/${projectId}/competitors?month=${month}`)
      .then((r) => alive && setAccounts(r.accounts))
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Couldn't load competitors"));
    return () => {
      alive = false;
    };
  }, [projectId, month]);

  async function run(kind: string, fn: () => Promise<{ accounts?: CompetitorAccount[] } | unknown>) {
    setBusy(kind);
    setError(null);
    try {
      const r = (await fn()) as { accounts?: CompetitorAccount[] };
      if (r?.accounts) setAccounts(r.accounts);
      else await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  const add = () =>
    run("add", async () => {
      const r = await api<{ accounts: CompetitorAccount[] }>(`/api/social-media/${projectId}/competitors`, { method: "POST", body: JSON.stringify({ platform, handle, month }) });
      setHandle("");
      return r;
    });
  const refresh = () => run("refresh", () => api(`/api/social-media/${projectId}/competitors`, { method: "POST", body: JSON.stringify({ refresh: true, month }) }));
  const remove = (competitor: string) => run("remove", () => api(`/api/social-media/${projectId}/competitors?competitor=${competitor}`, { method: "DELETE" }));

  const button = "rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50";
  const lastPulled = accounts?.map((a) => a.fetched_at).filter(Boolean).sort().pop();
  const hasCompetitors = accounts?.some((a) => !a.is_self);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Competitors</h2>
          <p className="text-sm text-slate-500">
            Public Instagram Business or Creator accounts and YouTube channels, measured the same way as the client.
            {lastPulled && ` Figures pulled ${new Date(lastPulled).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase())}.`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <MonthPicker value={month} onChange={setMonth} disabled={!!busy} max={thisMonth()} className="w-48" />
          <button type="button" disabled={!!busy || !hasCompetitors} onClick={() => void refresh()} className={button}>
            {busy === "refresh" ? "Pulling…" : "Refresh figures"}
          </button>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <p className="mb-3 text-sm font-semibold text-slate-900">Add a competitor</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="grid shrink-0 grid-cols-2 overflow-hidden rounded-lg border border-slate-300">
            {(["instagram", "youtube"] as const).map((p) => (
              <button key={p} type="button" onClick={() => setPlatform(p)} aria-pressed={platform === p} className={`flex h-10 items-center gap-2 px-3 text-sm font-medium ${platform === p ? "bg-brand-olive text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}>
                <span className="flex h-5 w-5 items-center justify-center">{PLATFORM_ICONS[p]}</span>
                {p === "instagram" ? "Instagram" : "YouTube"}
              </button>
            ))}
          </div>
          <input
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && handle.trim()) void add();
            }}
            placeholder={platform === "instagram" ? "@handle or instagram.com link" : "@handle, channel ID or youtube.com link"}
            className="h-10 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
          />
          <button type="button" disabled={!!busy || !handle.trim()} onClick={() => void add()} className="h-10 rounded-full bg-brand-brown px-5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {busy === "add" ? "Adding…" : "Add"}
          </button>
        </div>
        {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
      </section>

      {accounts === null ? (
        <LoadingBlock className="h-32" label="Loading competitors" />
      ) : !hasCompetitors ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No competitors yet. Add an Instagram account or YouTube channel above.</div>
      ) : (
        (["instagram", "youtube"] as const).map((p) => {
          const list = accounts.filter((a) => a.platform === p);
          if (!list.some((a) => !a.is_self)) return null;
          return (
            <section key={p} className="rounded-2xl border border-slate-200 bg-white p-6">
              <div className="mb-4 flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200">{PLATFORM_ICONS[p]}</span>
                <h3 className="text-lg font-semibold text-slate-900">{p === "instagram" ? "Instagram" : "YouTube"}</h3>
              </div>
              <CompetitorTable platform={p} accounts={list} onRemove={(cid) => void remove(cid)} busy={!!busy} />
              <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Their best posts this month</p>
              <CompetitorTopPosts accounts={list} />
            </section>
          );
        })
      )}
    </div>
  );
}
