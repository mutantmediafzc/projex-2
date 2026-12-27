"use client";

import { useEffect, useState } from "react";

type Strategy = {
  month: string;
  title: string | null;
  focus: string;
  priorities: string[];
  targets: { key: string; label: string; baseline: number | null; target: number | null }[];
};

type SharedReport = { month: string; title: string | null; clicks: number | null; impressions: number | null; keywords: number | null; top10: number | null; tracked: number | null; leads: number | null };

type Hub = { strategies: Strategy[]; reports: SharedReport[] };

const fmt = (n: number | null) => (n === null || n === undefined ? "–" : n.toLocaleString("en-GB"));
const monthLabel = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
};

function useHub(token: string) {
  const [hub, setHub] = useState<Hub | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(`/api/share/calendar/${encodeURIComponent(token)}/hub`)
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error((body as { error?: string }).error ?? "Could not load");
        if (alive) setHub(body as Hub);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Could not load"));
    return () => {
      alive = false;
    };
  }, [token]);
  return { hub, error };
}

function Empty({ text }: { text: string }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">{text}</div>;
}

/** Every monthly strategy the team has published, newest first, each opening the full strategy with Download PDF. */
export function StrategyTab({ token }: { token: string }) {
  const { hub, error } = useHub(token);
  if (error) return <Empty text={error} />;
  if (!hub) return <div className="h-40 animate-pulse rounded-2xl bg-white" />;
  if (!hub.strategies.length) return <Empty text="Your monthly strategy will appear here once it is published." />;
  return (
    <div className="space-y-3">
      {hub.strategies.map((s) => (
        <a key={s.month} href={`/seo/view/${token}/strategy/${s.month}`} className="block rounded-2xl border border-slate-200 bg-white p-5 transition-colors hover:border-brand-olive">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-base font-semibold text-slate-900">{s.title || `${monthLabel(s.month)} SEO & GEO Strategy`}</p>
              <p className="text-xs text-slate-500">{monthLabel(s.month)}</p>
            </div>
            <span className="rounded-full bg-brand-brown px-4 py-1.5 text-sm font-semibold text-white">Open strategy</span>
          </div>
          {s.focus && <p className="mt-3 text-sm leading-relaxed text-slate-700">{s.focus}</p>}
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {s.targets.map((t) => (
              <div key={t.key} className="min-w-0 rounded-xl border border-slate-200 p-3">
                <p className="text-lg font-bold text-slate-900">{fmt(t.target)}</p>
                <p className="text-[11px] leading-tight text-slate-600">{t.label} target</p>
              </div>
            ))}
          </div>
        </a>
      ))}
    </div>
  );
}

/** Every monthly report the team has generated, newest first, each opening the online report with Download PDF. */
export function ReportsTab({ token }: { token: string }) {
  const { hub, error } = useHub(token);
  if (error) return <Empty text={error} />;
  if (!hub) return <div className="h-40 animate-pulse rounded-2xl bg-white" />;
  if (!hub.reports.length) return <Empty text="Your monthly reports will appear here." />;
  return (
    <div className="space-y-3">
      {hub.reports.map((r) => (
        <a key={r.month} href={`/seo/view/${token}/report/${r.month}`} className="block rounded-2xl border border-slate-200 bg-white p-5 transition-colors hover:border-brand-olive">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-base font-semibold text-slate-900">{r.title || `${monthLabel(r.month)} SEO & GEO Report`}</p>
              <p className="text-xs text-slate-500">{monthLabel(r.month)}</p>
            </div>
            <span className="rounded-full bg-brand-brown px-4 py-1.5 text-sm font-semibold text-white">Open report</span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[
              ["Google clicks", fmt(r.clicks)],
              ["Google impressions", fmt(r.impressions)],
              ["Keywords showing the site", fmt(r.keywords)],
              ["Tracked keywords in the top 10", r.tracked ? `${fmt(r.top10)} of ${fmt(r.tracked)}` : fmt(r.top10)],
              ["Leads", fmt(r.leads)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-slate-200 p-3">
                <p className="text-lg font-bold text-slate-900">{value}</p>
                <p className="text-[11px] leading-tight text-slate-600">{label}</p>
              </div>
            ))}
          </div>
        </a>
      ))}
    </div>
  );
}

type DashboardArticle = { id: string; scheduled_date: string | null; title: string | null; status: string };

const changeOf = (cur: number | null, prev: number | null) => {
  if (cur === null || cur === undefined || prev === null || prev === undefined) return null;
  const diff = cur - prev;
  const pct = prev ? Math.round((diff / prev) * 100) : null;
  return { diff, pct };
};

function articleStatus(status: string) {
  if (status === "live") return { label: "Live", tone: "bg-green-100 text-green-800" };
  if (status === "scheduled") return { label: "Scheduled", tone: "bg-blue-100 text-blue-800" };
  if (status === "client_approval") return { label: "Ready for your review", tone: "bg-amber-100 text-amber-800" };
  return { label: "In progress", tone: "bg-slate-100 text-slate-700" };
}


/** The first view of an SEO & GEO link: latest results, this month's articles and the current strategy, each opening its tab. */
export function DashboardTab({
  token,
  articles,
  monthName,
  loadingArticles,
  onOpen,
}: {
  token: string;
  articles: DashboardArticle[];
  monthName: string;
  loadingArticles: boolean;
  onOpen: (tab: "strategy" | "calendar" | "reports") => void;
}) {
  const { hub, error } = useHub(token);
  if (error) return <Empty text={error} />;
  if (!hub) return <div className="h-40 animate-pulse rounded-2xl bg-white" />;

  const [latest, previous] = hub.reports;
  const strategy = hub.strategies[0];
  const today = new Date().toISOString().slice(0, 10);
  const count = (status: string) => articles.filter((a) => a.status === status).length;
  const upcoming = articles
    .filter((a) => a.scheduled_date && a.scheduled_date.slice(0, 10) >= today && a.status !== "live")
    .sort((a, b) => (a.scheduled_date ?? "").localeCompare(b.scheduled_date ?? ""))
    .slice(0, 4);

  const tiles: [string, number | null, number | null, string?][] = latest
    ? [
        ["Google clicks", latest.clicks, previous?.clicks ?? null],
        ["Google impressions", latest.impressions, previous?.impressions ?? null],
        ["Keywords showing the site", latest.keywords, previous?.keywords ?? null],
        ["Tracked keywords in the top 10", latest.top10, previous?.top10 ?? null, latest.tracked ? `of ${fmt(latest.tracked)}` : undefined],
        ["Leads", latest.leads, previous?.leads ?? null],
      ]
    : [];

  return (
    <div className="space-y-4">
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Latest results</p>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">{latest ? latest.title || `${monthLabel(latest.month)} SEO & GEO Report` : "Your first report is on its way"}</h2>
            {latest && previous && <p className="text-xs text-slate-500">Compared with {monthLabel(previous.month)}</p>}
          </div>
          {latest && (
            <a href={`/seo/view/${token}/report/${latest.month}`} className="rounded-full bg-brand-brown px-4 py-1.5 text-sm font-semibold text-white">
              Open report
            </a>
          )}
        </div>
        {latest ? (
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {tiles.map(([label, cur, prev, suffix], i) => {
              const change = changeOf(cur, prev);
              return (
                <div key={label} className={`min-w-0 rounded-xl border border-slate-200 p-3 ${i === tiles.length - 1 && tiles.length % 2 ? "col-span-2 sm:col-span-1" : ""}`}>
                  <p className="text-lg font-bold text-slate-900">
                    {fmt(cur)}
                    {suffix && <span className="ml-1 text-xs font-medium text-slate-500">{suffix}</span>}
                  </p>
                  <p className="text-[11px] leading-tight text-slate-600">{label}</p>
                  {change && change.diff !== 0 && (
                    <p className={`mt-1 text-[11px] font-semibold ${change.diff > 0 ? "text-green-700" : "text-red-700"}`}>
                      {change.diff > 0 ? "▲" : "▼"} {fmt(Math.abs(change.diff))}
                      {change.pct !== null && ` (${change.diff > 0 ? "+" : ""}${change.pct}%)`}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="mt-3 text-sm text-slate-600">Each month&apos;s report will appear here with your Google, AI and lead results.</p>
        )}
        {hub.reports.length > 1 && (
          <button type="button" onClick={() => onOpen("reports")} className="mt-3 text-sm font-semibold text-brand-brown hover:underline">
            See all {hub.reports.length} reports
          </button>
        )}
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Articles</p>
              <h2 className="mt-1 text-lg font-semibold text-slate-900">{monthName}</h2>
            </div>
            <button type="button" onClick={() => onOpen("calendar")} className="rounded-full bg-brand-brown px-4 py-1.5 text-sm font-semibold text-white">
              Open calendar
            </button>
          </div>
          {loadingArticles ? (
            <div className="mt-4 h-24 animate-pulse rounded-xl bg-slate-50" />
          ) : (
            <>
              <div className="mt-4 grid grid-cols-3 gap-2">
                {(
                  [
                    ["Live", count("live")],
                    ["Scheduled", count("scheduled")],
                    ["For your review", count("client_approval")],
                  ] as const
                ).map(([label, n]) => (
                  <div key={label} className="min-w-0 rounded-xl border border-slate-200 p-3">
                    <p className="text-lg font-bold text-slate-900">{n}</p>
                    <p className="text-[11px] leading-tight text-slate-600">{label}</p>
                  </div>
                ))}
              </div>
              {upcoming.length ? (
                <ul className="mt-4 divide-y divide-slate-100">
                  {upcoming.map((a) => {
                    const s = articleStatus(a.status);
                    return (
                      <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">{a.title || "Untitled article"}</p>
                          <p className="text-xs text-slate-500">
                            {new Date(`${a.scheduled_date!.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}
                          </p>
                        </div>
                        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${s.tone}`}>{s.label}</span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-4 text-sm text-slate-600">{articles.length ? "Every article for this month is live." : "No articles planned for this month yet."}</p>
              )}
            </>
          )}
        </section>

        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Strategy{strategy ? ` · ${monthLabel(strategy.month)}` : ""}</p>
              <h2 className="mt-1 text-lg font-semibold text-slate-900">{strategy ? strategy.title || `${monthLabel(strategy.month)} SEO & GEO Strategy` : "Your strategy is being prepared"}</h2>
            </div>
            {strategy && (
              <a href={`/seo/view/${token}/strategy/${strategy.month}`} className="rounded-full bg-brand-brown px-4 py-1.5 text-sm font-semibold text-white">
                Read strategy
              </a>
            )}
          </div>
          {strategy ? (
            <div className="mt-4 space-y-3">
              {strategy.focus && <p className="line-clamp-3 text-sm leading-relaxed text-slate-700">{strategy.focus}</p>}
              {strategy.priorities.length > 0 && (
                <ol className="space-y-1.5">
                  {strategy.priorities.slice(0, 3).map((p, i) => (
                    <li key={i} className="flex gap-2 text-sm text-slate-800">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-brown text-[11px] font-bold text-white">{i + 1}</span>
                      <span className="min-w-0 truncate">{p}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-600">It will appear here once it is published.</p>
          )}
        </section>
      </div>
    </div>
  );
}
