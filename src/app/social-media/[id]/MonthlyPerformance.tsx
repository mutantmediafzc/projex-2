"use client";

import { useCallback, useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { PLATFORM_ICONS } from "./socialMediaUtils";

type Metrics = {
  views?: number;
  reach?: number;
  engagement?: number;
  engagement_rate?: number;
  follows?: number;
  unfollows?: number;
  net_followers?: number;
  followers_total?: number;
  profile_taps?: number;
  watch_minutes?: number;
  posts?: number;
};
type TopPost = { id: string; url: string | null; caption: string; image: string | null; date: string; views: number | null; engagement: number | null };
type Row = { platform: string; metrics: Metrics; top_posts: TopPost[]; error: string | null; fetched_at: string };
type Data = { platforms: string[]; current: Row[]; previous: Row[] };

const NAMES: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", youtube: "YouTube", tiktok: "TikTok" };

// What each platform reports, in order. Reach is unique viewers (Meta) and isn't available for YouTube.
const TILES: { key: keyof Metrics; label: string; percent?: boolean; signed?: boolean; only?: string[] }[] = [
  { key: "views", label: "Views" },
  { key: "reach", label: "Reach", only: ["facebook", "instagram"] },
  { key: "engagement", label: "Engagement" },
  { key: "engagement_rate", label: "Engagement rate", percent: true },
  { key: "net_followers", label: "Net new followers", signed: true },
  { key: "followers_total", label: "Followers" },
  { key: "profile_taps", label: "Profile button taps", only: ["instagram"] },
  { key: "watch_minutes", label: "Watch time (minutes)", only: ["youtube"] },
  { key: "posts", label: "Posts published", only: ["facebook", "instagram"] },
];

const fmt = (v: number, percent?: boolean, signed?: boolean) =>
  percent ? `${v.toFixed(2)}%` : `${signed && v > 0 ? "+" : ""}${Math.round(v).toLocaleString("en-GB")}`;

function monthLabel(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

function shiftMonth(month: string, by: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

const thisMonth = () => {
  const d = new Date(Date.now() + 4 * 3_600_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

function ago(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

async function call(url: string, init: RequestInit = {}) {
  const { data } = await supabaseClient.auth.getSession();
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}`, ...(init.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? "Something went wrong");
  return body as Data;
}

/** Reports tab: each month's figures, pulled from the client's connected accounts, against the month before. */
export default function MonthlyPerformance({ projectId }: { projectId: string }) {
  const [month, setMonth] = useState(thisMonth);
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    async (m: string) => {
      setBusy(true);
      setError(null);
      try {
        setData(await call(`/api/social-media/${projectId}/metrics`, { method: "POST", body: JSON.stringify({ month: m }) }));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't pull the figures");
      } finally {
        setBusy(false);
      }
    },
    [projectId],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const saved = await call(`/api/social-media/${projectId}/metrics?month=${month}`);
        if (cancelled) return;
        setData(saved);
        // Nothing saved yet for a connected client: pull it now.
        if (saved.platforms.length && !saved.current.length) void refresh(month);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Couldn't load the figures");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId, month, refresh]);

  const lastPulled = data?.current.map((r) => r.fetched_at).sort().pop();
  const card = "rounded-2xl border border-slate-200 bg-white p-5";

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-semibold text-slate-900">Monthly performance</h2>
          <p className="text-sm text-slate-500">Pulled from the accounts connected in Settings, for the platforms on this calendar. Updated every night.</p>
        </div>
        <div className="flex items-center gap-1 rounded-full border border-slate-300 bg-white p-1">
          <button type="button" onClick={() => setMonth((m) => shiftMonth(m, -1))} className="rounded-full px-2.5 py-1 text-sm font-semibold text-slate-600 hover:bg-slate-100" aria-label="Previous month">
            ‹
          </button>
          <span className="min-w-[8.5rem] text-center text-sm font-semibold text-slate-900">{monthLabel(month)}</span>
          <button
            type="button"
            disabled={month >= thisMonth()}
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            className="rounded-full px-2.5 py-1 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-30"
            aria-label="Next month"
          >
            ›
          </button>
        </div>
        <button
          type="button"
          disabled={busy || !data?.platforms.length}
          onClick={() => void refresh(month)}
          className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50"
        >
          {busy ? "Pulling…" : "Refresh"}
        </button>
      </div>
      {lastPulled && <p className="text-xs text-slate-500">Last pulled {ago(lastPulled)}.</p>}
      {error && <p className="text-sm text-rose-600">{error}</p>}

      {!data && !error && <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />}
      {data && data.platforms.length === 0 && (
        <div className={card}>
          <p className="text-sm text-slate-600">None of this calendar&apos;s platforms are connected yet. Connect them in the Settings tab and the figures appear here.</p>
        </div>
      )}

      {data?.platforms.map((platform) => {
        const row = data.current.find((r) => r.platform === platform);
        const prev = data.previous.find((r) => r.platform === platform);
        const tiles = TILES.filter((t) => !t.only || t.only.includes(platform)).filter((t) => row?.metrics[t.key] != null);
        return (
          <div key={platform} className={`${card} space-y-4`}>
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white">{PLATFORM_ICONS[platform]}</span>
              <p className="text-sm font-semibold text-slate-900">{NAMES[platform] ?? platform}</p>
            </div>
            {!row && <p className="text-sm text-slate-500">{busy ? "Pulling the figures…" : "Not pulled yet. Press Refresh."}</p>}
            {row?.error && <p className="text-sm text-rose-600">{row.error}</p>}
            {tiles.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {tiles.map((t) => {
                  const value = row!.metrics[t.key] as number;
                  const before = prev?.metrics[t.key] as number | undefined;
                  const change = before != null && before !== 0 && !t.signed ? ((value - before) / Math.abs(before)) * 100 : null;
                  return (
                    <div key={t.key} className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t.label}</p>
                      <p className="mt-1 text-xl font-semibold text-slate-900">{fmt(value, t.percent, t.signed)}</p>
                      {before != null && (
                        <p className="mt-0.5 text-xs text-slate-500">
                          {change != null && (
                            <span className={change >= 0 ? "font-semibold text-green-700" : "font-semibold text-rose-600"}>
                              {change >= 0 ? "▲" : "▼"} {Math.abs(change).toFixed(0)}%{" "}
                            </span>
                          )}
                          vs {fmt(before, t.percent, t.signed)} last month
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {row && row.top_posts.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Top posts</p>
                {row.top_posts.map((p) => (
                  <a
                    key={p.id}
                    href={p.url ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 hover:bg-slate-50"
                  >
                    {p.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.image} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <span className="h-12 w-12 shrink-0 rounded-lg bg-slate-100" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-slate-900">{p.caption || "Untitled post"}</span>
                      <span className="block text-xs text-slate-500">{p.date ? new Date(p.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : ""}</span>
                    </span>
                    <span className="shrink-0 text-right text-xs text-slate-600">
                      {p.views != null && <span className="block font-semibold text-slate-900">{p.views.toLocaleString("en-GB")} views</span>}
                      {p.engagement != null && <span className="block">{p.engagement.toLocaleString("en-GB")} engagements</span>}
                    </span>
                  </a>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
