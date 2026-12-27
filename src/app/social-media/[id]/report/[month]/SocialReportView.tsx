"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import { PLATFORM_ICONS } from "../../socialMediaUtils";
import { PLATFORM_NAMES, SOCIAL_DELIVERABLES, monthLabel, socialReportTitle, type SocialDeliverables, type SocialNarrative, type SocialTarget } from "@/lib/socialStrategy";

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
const DIRECTION: Record<string, string> = { UP: "bg-green-50 text-green-700", DOWN: "bg-rose-50 text-rose-700", NEW: "bg-blue-50 text-blue-700", LEVEL: "bg-slate-100 text-slate-600", CHECK: "bg-amber-50 text-amber-700" };
const fmt = (v: number, percent?: boolean, signed?: boolean) => (percent ? `${v.toFixed(2)}%` : `${signed && v > 0 ? "+" : ""}${Math.round(v).toLocaleString("en-GB")}`);
const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";

async function api<T>(url: string, init: RequestInit = {}) {
  const { data } = await supabaseClient.auth.getSession();
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}`, ...(init.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? "Something went wrong");
  return body as T;
}

function Page({ kicker, title, children, aside }: { kicker: string; title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-6">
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

/** One month's social media report: figures per platform, targets, deliverables, top posts and the write-up. */
export default function SocialReportView({ id, month }: { id: string; month: string }) {
  const router = useRouter();
  const [data, setData] = useState<Loaded | null>(null);
  const [narrative, setNarrative] = useState<SocialNarrative | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    const loaded = await api<Loaded>(`/api/social-media/${id}/report?month=${month}`);
    setData(loaded);
    setNarrative(loaded.report?.narrative ?? null);
    return loaded;
  }, [id, month]);

  useEffect(() => {
    void (async () => {
      try {
        const loaded = await load();
        // First visit with connected accounts and nothing pulled: pull the figures now.
        if (loaded.platforms.length && !loaded.current.length) {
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
  }, [id, month, load]);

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

  const pull = () => run("pull", () => api(`/api/social-media/${id}/metrics`, { method: "POST", body: JSON.stringify({ month }) }), "Figures pulled.");
  const write = () => run("write", () => api(`/api/social-media/${id}/report-narrative`, { method: "POST", body: JSON.stringify({ month }) }), "Summary written. Check it, edit, then save.");
  const save = (status?: "draft" | "published") =>
    run(
      "save",
      async () => {
        const { error } = await supabaseClient.from("social_monthly_reports").upsert(
          {
            project_id: id,
            month: `${month}-01`,
            title: data?.report?.title ?? socialReportTitle(data?.clientName ?? "", month),
            narrative,
            status: status ?? data?.report?.status ?? "draft",
            generated_at: data?.report?.generated_at ?? new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "project_id,month" },
        );
        if (error) throw new Error(error.message);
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

  if (!data) return <div className="mx-auto mt-8 h-64 max-w-5xl animate-pulse rounded-2xl bg-slate-100" />;
  const n = narrative;
  const setN = (patch: Partial<SocialNarrative>) => setNarrative((x) => ({ summary: "", bottomLine: "", findings: [], priorities: [], focus: "", notes: {}, ...(x ?? {}), ...patch }));
  const lastPulled = data.current.map((r) => r.fetched_at).sort().pop();
  const button = "rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50";

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Link href={`/social-media/${id}?tab=quarterly`} className="text-sm font-semibold text-brand-olive hover:underline">
          ← Reports
        </Link>
        <span className="flex-1" />
        {note && <span className="text-sm text-slate-600">{note}</span>}
        <button type="button" disabled={!!busy || !data.platforms.length} onClick={() => void pull()} className={button}>
          {busy === "pull" ? "Pulling…" : "Refresh figures"}
        </button>
        <button type="button" disabled={!!busy || !data.current.length} onClick={() => void write()} className={button}>
          {busy === "write" ? "Writing…" : n ? "Rewrite summary" : "Write summary"}
        </button>
        {n && (
          <>
            <button type="button" disabled={!!busy} onClick={() => void save()} className={button}>
              Save
            </button>
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void save(data.report?.status === "published" ? "draft" : "published")}
              className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {data.report?.status === "published" ? "Unpublish" : "Save and publish"}
            </button>
          </>
        )}
      </div>

      <Page kicker={monthLabel(month)} title={data.report?.title || socialReportTitle(data.clientName, month)}>
        <p className="text-xs text-slate-500">
          <span className={`rounded-full px-2 py-0.5 font-semibold ${data.report?.status === "published" ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700"}`}>
            {data.report?.status === "published" ? "Published to client" : "Draft"}
          </span>
          {lastPulled && <span className="ml-2">Figures pulled {new Date(lastPulled).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>}
        </p>
        {!data.platforms.length && <p className="mt-4 text-sm text-slate-600">None of this calendar&apos;s platforms are connected yet. Connect them in the Settings tab.</p>}
        {n ? (
          <div className="mt-4 space-y-3">
            <label className="block text-xs font-medium text-slate-600">Summary</label>
            <textarea className={`${input} min-h-[110px]`} value={n.summary} onChange={(e) => setN({ summary: e.target.value })} />
            <label className="block text-xs font-medium text-slate-600">Bottom line</label>
            <textarea className={`${input} min-h-[70px]`} value={n.bottomLine} onChange={(e) => setN({ bottomLine: e.target.value })} />
          </div>
        ) : (
          data.current.length > 0 && <p className="mt-4 text-sm text-slate-600">Press Write summary for Claude to draft the summary, findings and next month&apos;s priorities from these figures.</p>
        )}
      </Page>

      {data.platforms.map((platform) => {
        const row = data.current.find((r) => r.platform === platform);
        const prev = data.previous.find((r) => r.platform === platform);
        const targets = data.targets.filter((t) => t.platform === platform);
        const tiles = TILES.filter((t) => row?.metrics?.[t.key] != null);
        return (
          <Page
            key={platform}
            kicker="Platform"
            title={PLATFORM_NAMES[platform] ?? platform}
            aside={<span className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white">{PLATFORM_ICONS[platform]}</span>}
          >
            {!row && <p className="text-sm text-slate-500">{busy === "pull" ? "Pulling the figures…" : "No figures yet. Press Refresh figures."}</p>}
            {row?.error && <p className="mb-3 text-sm text-rose-600">{row.error}</p>}
            {tiles.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {tiles.map((t) => {
                  const value = row!.metrics[t.key] as number;
                  const before = prev?.metrics?.[t.key];
                  const change = before != null && before !== 0 && !t.signed ? ((value - before) / Math.abs(before)) * 100 : null;
                  const target = targets.find((x) => x.key === t.key)?.target;
                  return (
                    <div key={t.key} className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t.label}</p>
                      <p className="mt-1 text-2xl font-bold text-slate-900">{fmt(value, t.percent, t.signed)}</p>
                      {before != null && (
                        <p className="mt-0.5 text-xs text-slate-500">
                          {change != null && <span className={change >= 0 ? "font-semibold text-green-700" : "font-semibold text-rose-600"}>{change >= 0 ? "▲" : "▼"} {Math.abs(change).toFixed(0)}% </span>}
                          vs {fmt(before, t.percent, t.signed)} last month
                        </p>
                      )}
                      {target != null && (
                        <p className={`mt-0.5 text-xs font-semibold ${value >= target ? "text-green-700" : "text-amber-700"}`}>
                          Target {fmt(target, t.percent, t.signed)} {value >= target ? "· hit" : "· not yet"}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {row && row.top_posts.length > 0 && (
              <div className="mt-5 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Top posts</p>
                {row.top_posts.map((p) => (
                  <a key={p.id} href={p.url ?? undefined} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 hover:bg-slate-50">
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
          </Page>
        );
      })}

      <Page kicker="Deliverables" title="Content published">
        <div className="overflow-hidden rounded-xl border border-slate-200">
          <div className="flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <span className="flex-1">Type</span>
            <span className="w-24 text-right">Planned</span>
            <span className="w-24 text-right">Published</span>
          </div>
          {SOCIAL_DELIVERABLES.map((d) => (
            <div key={d.key} className="flex items-center gap-3 border-b border-slate-100 px-4 py-2 text-sm last:border-b-0">
              <span className="flex-1 text-slate-700">{d.label}</span>
              <span className="w-24 text-right text-slate-600">{data.deliverables.planned[d.key] ?? "–"}</span>
              <span className="w-24 text-right font-semibold text-slate-900">{data.deliverables.done[d.key] ?? 0}</span>
            </div>
          ))}
        </div>
      </Page>

      {n && (
        <>
          <Page kicker="What changed" title="Findings">
            <div className="space-y-3">
              {n.findings.map((f, i) => (
                <div key={i} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${DIRECTION[f.direction] ?? DIRECTION.LEVEL}`}>{f.direction}</span>
                    <input className={input} value={f.movement} onChange={(e) => setN({ findings: n.findings.map((x, j) => (j === i ? { ...x, movement: e.target.value } : x)) })} />
                  </div>
                  <textarea className={`${input} mt-2 min-h-[50px]`} value={f.found} onChange={(e) => setN({ findings: n.findings.map((x, j) => (j === i ? { ...x, found: e.target.value } : x)) })} />
                  <textarea className={`${input} mt-2 min-h-[50px]`} value={f.impact} onChange={(e) => setN({ findings: n.findings.map((x, j) => (j === i ? { ...x, impact: e.target.value } : x)) })} />
                </div>
              ))}
            </div>
          </Page>
          <Page
            kicker="Next month"
            title="Priorities"
            aside={
              <button type="button" disabled={!!busy} onClick={() => void draftStrategy()} className={button}>
                {busy === "strategy" ? "Drafting…" : "Draft next month's strategy"}
              </button>
            }
          >
            <label className="mb-1.5 block text-xs font-medium text-slate-600">Focus</label>
            <textarea className={`${input} mb-4 min-h-[50px]`} value={n.focus} onChange={(e) => setN({ focus: e.target.value })} />
            <div className="space-y-3">
              {n.priorities.map((p, i) => (
                <div key={i} className="rounded-xl border border-slate-200 p-3">
                  <input className={input} value={p.title} onChange={(e) => setN({ priorities: n.priorities.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} />
                  <textarea className={`${input} mt-2 min-h-[50px]`} value={p.detail} onChange={(e) => setN({ priorities: n.priorities.map((x, j) => (j === i ? { ...x, detail: e.target.value } : x)) })} />
                </div>
              ))}
            </div>
          </Page>
        </>
      )}
    </div>
  );
}
