"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import { PLATFORM_ICONS } from "../../socialMediaUtils";
import { liveTitle, periodLabel } from "@/lib/seoReportTitle";
import { CompetitorTable, CompetitorTopPosts, type CompetitorAccount } from "../../SocialCompetitors";
import { assetPreviewSrc, fallBackToFullImage } from "@/lib/dropbox";
import { formatTime12 } from "@/lib/social/time";
import { PLATFORM_NAMES, SOCIAL_DELIVERABLES, countDeliverables, monthLabel, shiftMonth, throughDay, totalFigures, socialReportTitle, type SocialDeliverables, type SocialNarrative, type SocialTarget } from "@/lib/socialStrategy";
import LoadingBlock from "@/components/LoadingBlock";

type Metrics = Partial<Record<"views" | "reach" | "engagement" | "engagement_rate" | "net_followers" | "followers_total" | "profile_taps" | "watch_minutes" | "posts", number>>;
type TopPost = { id: string; url: string | null; caption: string; image: string | null; date: string; views: number | null; engagement: number | null };
type Row = { platform: string; metrics: Metrics; top_posts: TopPost[]; error: string | null; fetched_at: string };
type Loaded = {
  clientName: string;
  logo: string | null;
  platforms: string[];
  current: Row[];
  previous: Row[];
  targets: SocialTarget[];
  deliverables: { planned: SocialDeliverables; done: SocialDeliverables };
  stories: Record<string, { count: number; views: number; reach: number }>;
  competitors: CompetitorAccount[];
  posts: {
    id: string;
    subject: string | null;
    caption: string | null;
    content_type: string | null;
    workflow_status: string | null;
    platforms: string[];
    scheduled_date: string | null;
    scheduled_time: string | null;
    image: string | null;
    links: { platform: string; url: string }[];
  }[];
  report: { title: string | null; status: "draft" | "published"; narrative: SocialNarrative | null; generated_at: string | null } | null;
};

const TILES: { key: keyof Metrics; label: string; percent?: boolean; signed?: boolean }[] = [
  { key: "views", label: "Views" },
  { key: "reach", label: "Reach" },
  { key: "engagement", label: "Engagement" },
  { key: "engagement_rate", label: "Engagement rate", percent: true },
  { key: "net_followers", label: "Net new followers", signed: true },
  { key: "followers_total", label: "Followers" },
  { key: "profile_taps", label: "Profile button taps" },
  { key: "watch_minutes", label: "Watch time (minutes)" },
  { key: "posts", label: "Posts published" },
];
export const OVERVIEW: { key: "views" | "reach" | "engagement" | "engagement_rate" | "net_followers" | "followers_total" | "posts" | "profile_taps"; label: string; icon: string }[] = [
  { key: "views", label: "Views", icon: "eye" },
  { key: "reach", label: "Accounts reached", icon: "visits" },
  { key: "engagement", label: "Engagements", icon: "heart" },
  { key: "engagement_rate", label: "Engagement rate", icon: "pulse" },
  { key: "net_followers", label: "Net new followers", icon: "lead" },
  { key: "followers_total", label: "Followers", icon: "users" },
  { key: "posts", label: "Posts published", icon: "pages" },
  { key: "profile_taps", label: "Profile button taps", icon: "click" },
];
export const TONES = [
  { tile: "bg-brand-olive", circle: "bg-brand-olive-tint/60" },
  { tile: "bg-amber-500", circle: "bg-amber-100/70" },
  { tile: "bg-blue-500", circle: "bg-blue-100/70" },
  { tile: "bg-orange-500", circle: "bg-orange-100/70" },
];
export const KPI_ICONS: Record<string, string[]> = {
  eye: ["M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"],
  visits: ["M3 3v18h18", "M7 15l4-4 3 3 5-6"],
  heart: ["M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8Z"],
  pulse: ["M3 12h4l3-8 4 16 3-8h4"],
  lead: ["M16 21v-2a4 4 0 0 0-8 0v2", "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M19 8v6", "M22 11h-6"],
  users: ["M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M23 21v-2a4 4 0 0 0-3-3.9", "M16 3.1a4 4 0 0 1 0 7.8"],
  pages: ["M7 3h7l5 5v13H7Z", "M14 3v5h5", "M10 13h6", "M10 17h6"],
  click: ["M9 9l10 4-4 2-2 4Z", "M4 4l2 2", "M9 3v3", "M3 9h3"],
};
const sumOf = (rows: { metrics: Metrics }[], key: keyof Metrics) => {
  const values = rows.map((r) => r.metrics?.[key]).filter((v): v is number => typeof v === "number");
  return values.length ? values.reduce((a, b) => a + b, 0) : undefined;
};

/** An overview card in the SEO & GEO report's style: coloured icon tile, soft circle, figure and the move since last month. */
export function Kpi({ icon, tile, circle, label, now, before, prev, note, percent, signed, decimals, lowerIsBetter }: { icon: string; tile: string; circle: string; label: string; now?: number; before?: number; prev: string; note?: string; percent?: boolean; signed?: boolean; decimals?: number; lowerIsBetter?: boolean }) {
  const diff = now != null && before != null ? now - before : null;
  const good = diff !== null && (lowerIsBetter ? diff < 0 : diff > 0);
  const shown = now == null ? "–" : percent ? `${now.toFixed(2)}%` : decimals ? now.toFixed(decimals) : `${signed && now > 0 ? "+" : ""}${Math.round(now).toLocaleString("en-GB")}`;
  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5">
      <span aria-hidden className={`pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full ${circle}`} />
      <div className="relative flex items-center gap-3">
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white ${tile}`}>
          <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            {(KPI_ICONS[icon] ?? []).map((d) => (
              <path key={d} d={d} />
            ))}
          </svg>
        </span>
        <p className="text-sm font-medium text-slate-700">{label}</p>
      </div>
      <p className="relative mt-3 text-3xl font-semibold tabular-nums text-slate-900">{shown}</p>
      <p className="relative mt-1 text-xs">
        {diff !== null && Math.abs(diff) > 0.004 ? (
          <span className={`font-semibold ${good ? "text-green-600" : "text-rose-600"}`}>
            {diff > 0 ? "▲" : "▼"} {percent ? `${Math.abs(diff).toFixed(2)} pt` : decimals ? Math.abs(diff).toFixed(decimals) : Math.abs(Math.round(diff)).toLocaleString("en-GB")} vs {prev}
            {before && !percent && !signed && !decimals ? ` (${diff > 0 ? "+" : "−"}${Math.abs((diff / Math.abs(before)) * 100).toFixed(0)}%)` : ""}
          </span>
        ) : diff !== null ? (
          <span className="text-slate-500">Same as {prev}</span>
        ) : null}
        {note && <span className="block text-slate-500">{note}</span>}
      </p>
    </div>
  );
}

const fmt = (v: number, percent?: boolean, signed?: boolean) => (percent ? `${v.toFixed(2)}%` : `${signed && v > 0 ? "+" : ""}${Math.round(v).toLocaleString("en-GB")}`);
const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";

async function api<T>(url: string, init: RequestInit = {}) {
  const { data } = await supabaseClient.auth.getSession();
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}`, ...(init.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? "Something went wrong");
  return body as T;
}

function Page({ id, kicker, title, children, aside }: { id?: string; kicker: string; title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section id={id} className="mb-5 scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-6">
      <div className="mb-5 flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{kicker}</p>
          <h2 className="mt-1 text-xl font-semibold text-slate-900">{title}</h2>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

function jumpTo(anchor: string) {
  history.replaceState(null, "", `#${anchor}`);
  document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function Pill({ d }: { d: string }) {
  const map: Record<string, string> = { UP: "bg-emerald-50 text-green-600", DOWN: "bg-rose-50 text-rose-700", NEW: "bg-sky-50 text-sky-700", BASELINE: "bg-sky-50 text-sky-700", CHECK: "bg-amber-50 text-amber-700" };
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide ${map[d] ?? "bg-slate-100 text-slate-600"}`}>{d}</span>;
}

/**
 * One month's social media report: figures per platform, targets, deliverables, top posts and the write-up.
 * In Cream (id) the team pulls figures, writes and publishes it; on the client's link (shareToken) the same
 * report is read-only, with Download PDF.
 */
export default function SocialReportView({ id = "", month, shareToken, onBack }: { id?: string; month: string; shareToken?: string; onBack?: () => void }) {
  const readOnly = Boolean(shareToken);
  const router = useRouter();
  const [data, setData] = useState<Loaded | null>(null);
  const [narrative, setNarrative] = useState<SocialNarrative | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editingTitle, setEditingTitle] = useState<string | null>(null);

  const load = useCallback(async () => {
    const loaded = shareToken
      ? await fetch(`/api/share/calendar/${encodeURIComponent(shareToken)}/social-report?month=${month}`).then(async (res) => {
          const body = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error((body as { error?: string }).error ?? "This report isn't available.");
          return body as Loaded;
        })
      : await api<Loaded>(`/api/social-media/${id}/report?month=${month}`);
    setData(loaded);
    setNarrative(loaded.report?.narrative ?? null);
    return loaded;
  }, [id, month, shareToken]);

  useEffect(() => {
    void (async () => {
      try {
        const loaded = await load();
        // First visit with connected accounts and nothing pulled: pull the figures now (the team's view only).
        if (!shareToken && loaded.platforms.length && !loaded.current.length) {
          setBusy("pull");
          await api(`/api/social-media/${id}/metrics`, { method: "POST", body: JSON.stringify({ month }) });
          await load();
          setBusy(null);
        }
      } catch (e) {
        setNote(e instanceof Error ? e.message : "Couldn't load the report");
        setBusy(null);
      }
    })();
  }, [id, month, load, shareToken]);

  async function run(kind: string, fn: () => Promise<unknown>, done: string) {
    setBusy(kind);
    setNote(null);
    try {
      await fn();
      await load();
      setNote(done);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  // Last month is pulled too, so every platform (one connected since, say) has a figure to compare with.
  const pull = () =>
    run(
      "pull",
      () =>
        Promise.all([month, shiftMonth(month, -1)].map((m) => api(`/api/social-media/${id}/metrics`, { method: "POST", body: JSON.stringify({ month: m }) }))),
      "Figures pulled for this month and last month.",
    );
  const write = () => run("write", () => api(`/api/social-media/${id}/report-narrative`, { method: "POST", body: JSON.stringify({ month }) }), "Summary written. Check it, edit, then save.");
  const save = (status?: "draft" | "published") =>
    run(
      "save",
      async () => {
        const { error } = await supabaseClient.from("social_monthly_reports").upsert(
          {
            project_id: id,
            month: `${month}-01`,
            title: data?.report?.title || socialReportTitle(data?.clientName ?? "", month),
            narrative,
            status: status ?? data?.report?.status ?? "draft",
            generated_at: data?.report?.generated_at ?? new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "project_id,month" },
        );
        if (error) throw new Error(error.message);
        // Going live tells the account manager and social media team (Notification settings).
        if (status === "published" && data?.report?.status !== "published") await api(`/api/social-media/${id}/report-published`, { method: "POST", body: JSON.stringify({ month }) }).catch(() => null);
      },
      status === "published" ? "Published to the client's link." : status === "draft" ? "Unpublished." : "Saved.",
    );
  const draftStrategy = () =>
    run(
      "strategy",
      async () => {
        const result = await api<{ month: string }>(`/api/social-media/${id}/strategy-draft`, { method: "POST", body: JSON.stringify({ reportMonth: month }) });
        router.push(`/social-media/${id}/strategy/${result.month}`);
      },
      "Strategy drafted.",
    );

  if (!data && readOnly && note) return <p className="m-4 rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">{note}</p>;
  if (!data) return <LoadingBlock className="mx-auto mt-8 h-64 max-w-5xl" label="Loading report" />;
  const n = narrative;
  const setN = (patch: Partial<SocialNarrative>) => setNarrative((x) => ({ summary: "", bottomLine: "", findings: [], priorities: [], focus: "", notes: {}, ...(x ?? {}), ...patch }));
  const lastPulledAt = data.current.map((r) => r.fetched_at).sort().pop();
  const through = lastPulledAt ? throughDay(lastPulledAt, month) : null;
  const reportTitle = liveTitle(data.report?.title, socialReportTitle(data.clientName, month), month, through);
  async function saveTitle(title: string) {
    const { error } = await supabaseClient
      .from("social_monthly_reports")
      .upsert({ project_id: id, month: `${month}-01`, title: title.trim() || null, status: data?.report?.status ?? "draft", updated_at: new Date().toISOString() }, { onConflict: "project_id,month" });
    if (error) return setNote(error.message);
    setEditingTitle(null);
    await load();
  }
  const lastPulled = data.current.map((r) => r.fetched_at).sort().pop();
  const button = "rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50";

  return (
    <div className={readOnly ? "pb-10" : "px-4 pb-10 pt-4 sm:px-6 lg:px-8"}>
      {readOnly && (
        <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
          {onBack && (
            <button type="button" onClick={onBack} className="flex h-10 items-center gap-2 rounded-full border border-slate-200 bg-white pl-3 pr-4 text-sm font-medium text-slate-900 hover:bg-slate-50">
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="m15 5-7 7 7 7" />
              </svg>
              All reports
            </button>
          )}
          <div className="flex-1" />
          <button type="button" onClick={() => window.print()} className="flex h-10 items-center gap-2 rounded-full bg-brand-brown px-5 text-sm font-medium text-white hover:opacity-90">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" />
            </svg>
            Download PDF
          </button>
        </div>
      )}
      {readOnly ? (
        <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-5">
          <h1 className="text-xl font-semibold text-slate-900">{reportTitle}</h1>
          <p className="text-sm text-slate-500">
            Period {periodLabel(month, through)} · compared with {monthLabel(shiftMonth(month, -1))}
          </p>
        </div>
      ) : (
      <>
      <div className="mb-3 flex items-center gap-2 text-sm">
        <Link href="/social-media" className="text-slate-500 hover:text-brand-olive">
          Social Media
        </Link>
        <span className="text-slate-300">/</span>
        <Link href={`/social-media/${id}`} className="text-slate-500 hover:text-brand-olive">
          {data.clientName}
        </Link>
        <span className="text-slate-300">/</span>
        <Link href={`/social-media/${id}?tab=quarterly`} className="text-slate-500 hover:text-brand-olive">
          Reports
        </Link>
      </div>
      <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-5">
        {editingTitle !== null ? (
          <form
            className="mt-1 flex max-w-2xl gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void saveTitle(editingTitle);
            }}
          >
            <input autoFocus value={editingTitle} onChange={(e) => setEditingTitle(e.target.value)} className="h-10 w-full rounded-lg border border-slate-300 px-3 text-base font-semibold text-slate-900 focus:border-brand-olive focus:outline-none" />
            <button type="submit" className="rounded-full bg-brand-brown px-4 text-sm font-semibold text-white">
              Save
            </button>
            <button type="button" onClick={() => setEditingTitle(null)} className="px-2 text-sm font-semibold text-slate-500">
              Cancel
            </button>
          </form>
        ) : (
          <div className="mt-1 flex items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-900">{reportTitle}</h1>
            <button type="button" aria-label="Rename report" onClick={() => setEditingTitle(reportTitle)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </button>
            <span className={`ml-1 rounded-full px-2 py-0.5 text-xs font-semibold ${data.report?.status === "published" ? "bg-emerald-50 text-green-600" : "bg-amber-50 text-amber-700"}`}>
              {data.report?.status === "published" ? "Published to client" : "Draft"}
            </span>
          </div>
        )}
        <p className="text-sm text-slate-500">
          Period {periodLabel(month, through)} · compared with {monthLabel(shiftMonth(month, -1))}
          {lastPulled ? ` · Figures pulled ${new Date(lastPulled).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", hour12: true, minute: "2-digit" }).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase())}` : ""}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" disabled={!!busy || !data.platforms.length} onClick={() => void pull()} className={button}>
            {busy === "pull" ? "Pulling…" : "Refresh figures"}
          </button>
          <button type="button" disabled={!!busy || !data.current.length} onClick={() => void write()} className={button}>
            {busy === "write" ? "Writing…" : n ? "Rewrite summary" : "Write summary"}
          </button>
          {n && (
            <button type="button" disabled={!!busy} onClick={() => (editing ? void save().then(() => setEditing(false)) : setEditing(true))} className={button}>
              {editing ? "Save text" : "Edit text"}
            </button>
          )}
          <div className="flex-1" />
          {n && (
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void save(data.report?.status === "published" ? "draft" : "published")}
              className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {data.report?.status === "published" ? "Unpublish" : "Publish to client"}
            </button>
          )}
        </div>
        {!data.platforms.length && <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">None of this calendar&apos;s platforms are connected yet. Connect them in the Settings tab.</p>}
        {note && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{note}</p>}
      </div>
      </>
      )}

      <nav className={`sticky top-0 z-10 -mx-1 mb-4 hidden gap-1.5 overflow-x-auto px-1 py-2 backdrop-blur print:hidden md:flex ${readOnly ? "bg-[#F4F3EF]/90" : "bg-[#F4EEE4]/95"}`}>
        {[
          ["overview", "Overview"],
          ["platforms", "By platform"],
          ["top", "Top posts"],
          ["delivered", "Delivered"],
          ["posts", "Posts"],
          ...(data.competitors?.some((c) => !c.is_self) ? [["competitors", "Competitors"]] : []),
          ["next", "Findings and priorities"],
        ].map(([anchor, label]) => (
          <a key={anchor} href={`#${anchor}`} onClick={(e) => { e.preventDefault(); jumpTo(anchor); }} className="whitespace-nowrap rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-brand-olive hover:text-brand-olive">
            {label}
          </a>
        ))}
      </nav>

      {data.platforms.length > 0 && (() => {
        const now = totalFigures(data.current);
        const prevShort = monthLabel(shiftMonth(month, -1)).split(" ")[0];
        const before = totalFigures(data.previous);
        const shown = TILES.filter((t) => data.current.some((r) => r.metrics?.[t.key] != null));
        const errors = data.current.filter((r) => r.error);
        const missing = data.platforms.filter((p) => !data.current.some((r) => r.platform === p));
        const topPosts = data.current
          .flatMap((r) => r.top_posts.map((p) => ({ ...p, platform: r.platform })))
          // Only posts published in the report's month.
          .filter((p) => !p.date || p.date.slice(0, 7) === month)
          .sort((a, b) => (b.views ?? -1) - (a.views ?? -1) || (b.engagement ?? 0) - (a.engagement ?? 0))
          .slice(0, 6);
        return (
          <>
            <Page id="overview" kicker={`${periodLabel(month, through)} · compared with ${monthLabel(shiftMonth(month, -1))}`} title="Overview">
              {busy === "pull" && !data.current.length && <p className="mb-3 text-sm text-slate-500">Pulling the figures…</p>}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {OVERVIEW.map((k, i) => {
                  const tone = TONES[i % TONES.length];
                  const value = k.key === "engagement_rate" ? now.engagement_rate : k.key === "profile_taps" ? sumOf(data.current, "profile_taps") : now[k.key];
                  const prev = k.key === "engagement_rate" ? before.engagement_rate : k.key === "profile_taps" ? sumOf(data.previous, "profile_taps") : before[k.key];
                  return <Kpi key={k.key} icon={k.icon} tile={tone.tile} circle={tone.circle} label={k.label} now={value} before={k.key === "followers_total" ? undefined : prev} percent={k.key === "engagement_rate"} signed={k.key === "net_followers"} prev={prevShort} note={k.key === "followers_total" ? "Across the connected accounts today" : undefined} />;
                })}
              </div>
              {!readOnly && (errors.length > 0 || missing.length > 0) && (
                <ul className="mt-3 space-y-1 text-sm text-amber-700">
                  {errors.map((r) => (
                    <li key={r.platform}>
                      {PLATFORM_NAMES[r.platform] ?? r.platform}: {r.error}
                    </li>
                  ))}
                  {missing.map((p) => (
                    <li key={p}>{PLATFORM_NAMES[p] ?? p}: no figures yet. Press Refresh figures.</li>
                  ))}
                </ul>
              )}
              <div className="mt-5 grid gap-5 lg:grid-cols-[3fr_2fr]">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Where things stand</p>
                  {n && !editing ? (
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-600">{n.summary}</p>
                  ) : n ? (
                    <textarea className={`${input} mt-2 min-h-[130px] leading-relaxed`} value={n.summary} onChange={(e) => setN({ summary: e.target.value })} />
                  ) : (
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">{busy === "write" ? "Writing…" : "Click Write summary to draft this section from the figures."}</p>
                  )}
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">The bottom line</p>
                  {n && !editing ? (
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-900">{n.bottomLine}</p>
                  ) : n ? (
                    <textarea className={`${input} mt-2 min-h-[100px] leading-relaxed`} value={n.bottomLine} onChange={(e) => setN({ bottomLine: e.target.value })} />
                  ) : (
                    <p className="mt-2 text-sm leading-relaxed text-slate-900">{busy === "write" ? "Writing…" : "Written from the figures when you click Write summary."}</p>
                  )}
                </div>
              </div>
            </Page>

            {shown.length > 0 && (
              <Page id="platforms" kicker="By platform" title="The Month by Platform">
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <th className="px-4 py-2">Figure</th>
                        {data.platforms.map((p) => (
                          <th key={p} className="px-4 py-2 text-right">
                            {PLATFORM_NAMES[p] ?? p}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((t) => (
                        <tr key={t.key} className="border-b border-slate-100 last:border-b-0">
                          <td className="px-4 py-2.5 text-slate-700">{t.label}</td>
                          {data.platforms.map((p) => {
                            const value = data.current.find((r) => r.platform === p)?.metrics?.[t.key];
                            const prev = data.previous.find((r) => r.platform === p)?.metrics?.[t.key];
                            const target = data.targets.find((x) => x.platform === p && x.key === t.key)?.target;
                            const change = value != null && prev != null && prev !== 0 && !t.signed && t.key !== "followers_total" ? ((value - prev) / Math.abs(prev)) * 100 : null;
                            return (
                              <td key={p} className="px-4 py-2.5 text-right align-top">
                                <span className="font-semibold text-slate-900">{value == null ? "—" : fmt(value, t.percent, t.signed)}</span>
                                {prev != null && t.key !== "followers_total" && (
                                  <span className="block text-xs text-slate-500">
                                    {change != null && Math.round(change) !== 0 && (
                                      <span className={`font-semibold ${change > 0 ? "text-green-700" : "text-rose-600"}`}>
                                        {change > 0 ? "▲" : "▼"} {Math.abs(change).toFixed(0)}%{" "}
                                      </span>
                                    )}
                                    {prevShort}: {fmt(prev, t.percent, t.signed)}
                                  </span>
                                )}
                                {target != null && value != null && (
                                  <span className={`block text-xs ${value >= target ? "text-green-700" : "text-amber-700"}`}>
                                    Target {fmt(target, t.percent, t.signed)}
                                    {value >= target ? " · hit" : ""}
                                  </span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Page>
            )}

            {topPosts.length > 0 && (
              <Page id="top" kicker="Best content" title="Top posts">
                <div className="space-y-2">
                  {topPosts.map((p) => (
                    <a key={`${p.platform}-${p.id}`} href={p.url ?? undefined} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 hover:bg-slate-50">
                      {p.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.image} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                      ) : (
                        <span className="h-12 w-12 shrink-0 rounded-lg bg-slate-100" />
                      )}
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center">{PLATFORM_ICONS[p.platform]}</span>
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
              </Page>
            )}
          </>
        );
      })()}

      {(() => {
        const cols = [...new Set([...data.platforms, ...data.posts.flatMap((p) => p.platforms.map((x) => x.toLowerCase()))])].filter((p) => PLATFORM_NAMES[p]);
        const livePosts = data.posts.filter((p) => p.workflow_status === "published");
        const perPlatform = Object.fromEntries(
          cols.map((c) => {
            const counts = countDeliverables(livePosts.filter((p) => p.platforms.some((x) => x.toLowerCase() === c)));
            // Stories posted straight on the app are recorded by the stories job; take whichever count is higher.
            const logged = data.stories?.[c]?.count ?? 0;
            return [c, { ...counts, stories: Math.max(counts.stories ?? 0, logged) }];
          }),
        );
        const loggedStories = Math.max(0, ...Object.values(data.stories ?? {}).map((x) => x.count));
        const published = { ...data.deliverables.done, stories: Math.max(data.deliverables.done.stories ?? 0, loggedStories) };
        return (
          <Page id="delivered" kicker="Deliverables" title={`What We Delivered in ${monthLabel(month).split(" ")[0]}`}>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-2 text-left">Type</th>
                    <th className="px-4 py-2 text-right">Planned</th>
                    {cols.map((c) => (
                      <th key={c} className="px-4 py-2 text-right">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="flex h-5 w-5 items-center justify-center">{PLATFORM_ICONS[c]}</span>
                          {PLATFORM_NAMES[c]}
                        </span>
                      </th>
                    ))}
                    <th className="px-4 py-2 text-right">Published</th>
                  </tr>
                </thead>
                <tbody>
                  {SOCIAL_DELIVERABLES.map((d) => (
                    <tr key={d.key} className="border-b border-slate-100 last:border-b-0">
                      <td className="px-4 py-2.5 text-slate-700">{d.label}</td>
                      <td className="px-4 py-2.5 text-right text-slate-600">{data.deliverables.planned[d.key] ?? "–"}</td>
                      {cols.map((c) => (
                        <td key={c} className="px-4 py-2.5 text-right text-slate-700">
                          {perPlatform[c][d.key] ?? 0}
                        </td>
                      ))}
                      <td className="px-4 py-2.5 text-right font-semibold text-slate-900">{published[d.key] ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Published counts each post once; a post that went to several platforms appears under each of them. Stories include the ones posted straight on Instagram and Facebook, recorded automatically from 28 December 2026.
              {Object.entries(data.stories ?? {}).map(([p, v]) => (v.views ? ` ${PLATFORM_NAMES[p] ?? p} stories: ${v.views.toLocaleString("en-GB")} views.` : "")).join("")}
            </p>
          </Page>
        );
      })()}

      {data.competitors?.some((c) => !c.is_self) && (
        <Page id="competitors" kicker="Competitors" title="Against Competitors">
          <div className="space-y-6">
            {(["instagram", "youtube"] as const).map((p) => {
              const list = data.competitors.filter((c) => c.platform === p);
              if (!list.some((c) => !c.is_self)) return null;
              return (
                <div key={p}>
                  <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <span className="flex h-5 w-5 items-center justify-center">{PLATFORM_ICONS[p]}</span>
                    {PLATFORM_NAMES[p]}
                  </p>
                  <CompetitorTable platform={p} accounts={list} />
                  <CompetitorTopPosts accounts={list} />
                </div>
              );
            })}
          </div>
        </Page>
      )}

      <Page id="posts" kicker="Content" title={`Posts this month (${data.posts.length})`}>
        {data.posts.length === 0 ? (
          <p className="text-sm text-slate-500">No posts on the calendar for this month.</p>
        ) : (
          <div className="space-y-3">
            {data.posts.map((post) => {
              const live = post.workflow_status === "published";
              return (
                <div key={post.id} className={`flex overflow-hidden rounded-2xl border bg-white ${live ? "border-green-200" : "border-slate-200"}`}>
                  <div className="relative h-24 w-24 shrink-0 overflow-hidden bg-slate-100">
                    {post.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={assetPreviewSrc(post.image, 256)} alt="" className="h-full w-full object-cover" onError={(e) => fallBackToFullImage(e.currentTarget, post.image ?? "")} />
                    ) : (
                      <span className="absolute inset-0 flex items-center justify-center text-[10px] font-medium text-slate-400">No image</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 p-4">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      {post.platforms.map((p) => (
                        <span key={p} className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-100 text-slate-600">
                          {PLATFORM_ICONS[p.toLowerCase()]}
                        </span>
                      ))}
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${live ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700"}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${live ? "bg-green-500" : "bg-amber-500"}`} />
                        {live ? "Live" : "Not published"}
                      </span>
                    </div>
                    <p className="mb-1 text-sm font-medium text-slate-900">{post.subject || "No subject"}</p>
                    <p className="mb-1 line-clamp-2 text-xs text-slate-600">{post.caption || "No caption"}</p>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span>{post.scheduled_date ? new Date(post.scheduled_date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "Not scheduled"}</span>
                      {post.scheduled_time && <span className="font-medium text-slate-600">{formatTime12(post.scheduled_time)}</span>}
                      {post.content_type && <span className="text-slate-400">• {post.content_type}</span>}
                      {post.links.map((l) => (
                        <a key={l.platform} href={l.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-olive hover:underline">
                          View on {PLATFORM_NAMES[l.platform] ?? l.platform}
                        </a>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Page>

      {n && (
        <>
          <Page id="next" kicker="Findings" title={`What Moved in ${monthLabel(month).split(" ")[0]}`}>
            {editing ? (
              <div className="space-y-3">
                {n.findings.map((f, i) => (
                  <div key={i} className="rounded-xl border border-slate-200 p-3">
                    <div className="flex items-center gap-2">
                      <Pill d={f.direction} />
                      <input className={input} value={f.movement} onChange={(e) => setN({ findings: n.findings.map((x, j) => (j === i ? { ...x, movement: e.target.value } : x)) })} />
                    </div>
                    <textarea className={`${input} mt-2 min-h-[50px]`} value={f.found} onChange={(e) => setN({ findings: n.findings.map((x, j) => (j === i ? { ...x, found: e.target.value } : x)) })} />
                    <textarea className={`${input} mt-2 min-h-[50px]`} value={f.impact} onChange={(e) => setN({ findings: n.findings.map((x, j) => (j === i ? { ...x, impact: e.target.value } : x)) })} />
                  </div>
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-2">Movement</th>
                      <th className="px-4 py-2">What we found</th>
                      <th className="px-4 py-2">Business impact</th>
                    </tr>
                  </thead>
                  <tbody>
                    {n.findings.map((f, i) => (
                      <tr key={i} className="border-b border-slate-100 align-top last:border-b-0">
                        <td className="px-4 py-3">
                          <strong className="text-slate-900">{f.movement}</strong>
                          <br />
                          <Pill d={f.direction} />
                        </td>
                        <td className="px-4 py-3 text-slate-700">{f.found}</td>
                        <td className="px-4 py-3 text-slate-700">{f.impact}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Page>
          <Page
            kicker="Next Steps"
            title={`Priorities for ${monthLabel(shiftMonth(month, 1)).split(" ")[0]}`}
            aside={
              readOnly ? undefined : (
                <button type="button" disabled={!!busy} onClick={() => void draftStrategy()} className={button}>
                  {busy === "strategy" ? "Drafting…" : "Draft next month's strategy"}
                </button>
              )
            }
          >
            <div className="space-y-2">
              {n.priorities.map((p, i) => (
                <div key={i} className="flex gap-4 border-b border-slate-100 pb-2">
                  <span className="text-xl font-bold text-brand-olive">{i + 1}</span>
                  {editing ? (
                    <div className="flex-1">
                      <input className={input} value={p.title} onChange={(e) => setN({ priorities: n.priorities.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} />
                      <textarea className={`${input} mt-2 min-h-[50px]`} value={p.detail} onChange={(e) => setN({ priorities: n.priorities.map((x, j) => (j === i ? { ...x, detail: e.target.value } : x)) })} />
                    </div>
                  ) : (
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{p.title}</p>
                      <p className="text-sm text-slate-600">{p.detail}</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
            {editing ? (
              <textarea className={`${input} mt-3 min-h-[50px]`} value={n.focus} onChange={(e) => setN({ focus: e.target.value })} />
            ) : (
              <p className="mt-3 text-sm text-slate-700">
                <strong className="text-slate-900">Our focus: </strong>
                {n.focus}
              </p>
            )}
          </Page>
        </>
      )}
    </div>
  );
}
