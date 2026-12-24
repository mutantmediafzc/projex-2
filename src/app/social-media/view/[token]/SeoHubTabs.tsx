"use client";

import { useEffect, useState } from "react";

type Strategy = {
  id: string;
  title: string;
  quarter: string;
  objectives: string | null;
  core_goals: string | null;
  target_audience: string | null;
  content_pillars: string | null;
  platform_specific_strategy: string | null;
  kpi_description: string | null;
};

type SharedReport = { month: string; title: string | null; clicks: number | null; impressions: number | null; keywords: number | null; top10: number | null; tracked: number | null; leads: number | null };

type Hub = { strategies: Strategy[]; reports: SharedReport[] };

const SECTIONS: { key: keyof Strategy; label: string }[] = [
  { key: "objectives", label: "Objectives" },
  { key: "core_goals", label: "Core goals" },
  { key: "target_audience", label: "Target audience" },
  { key: "content_pillars", label: "Content pillars" },
  { key: "platform_specific_strategy", label: "Channel strategy" },
  { key: "kpi_description", label: "KPIs" },
];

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

/** The client's published SEO & GEO strategy (the newest first; earlier quarters one click away). */
export function StrategyTab({ token }: { token: string }) {
  const { hub, error } = useHub(token);
  const [openId, setOpenId] = useState<string | null>(null);
  if (error) return <Empty text={error} />;
  if (!hub) return <div className="h-40 animate-pulse rounded-2xl bg-white" />;
  if (!hub.strategies.length) return <Empty text="Your strategy will appear here once it is published." />;
  const current = hub.strategies.find((s) => s.id === openId) ?? hub.strategies[0];
  return (
    <div className="space-y-4">
      {hub.strategies.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {hub.strategies.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setOpenId(s.id)}
              className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${s.id === current.id ? "border-brand-olive bg-brand-olive text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
            >
              {s.quarter.replace("-", " ")}
            </button>
          ))}
        </div>
      )}
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{current.quarter.replace("-", " ")}</p>
        <h2 className="mt-1 text-xl font-semibold text-slate-900">{current.title}</h2>
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          {SECTIONS.filter((section) => (current[section.key] as string | null)?.replace(/<[^>]+>/g, "").trim()).map((section) => (
            <section key={section.key} className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              <h3 className="mb-2 text-sm font-semibold text-slate-900">{section.label}</h3>
              <div
                className="space-y-2 text-sm leading-relaxed text-slate-700 [&_li]:ml-5 [&_ol]:list-decimal [&_ul]:list-disc [&_strong]:text-slate-900"
                dangerouslySetInnerHTML={{ __html: current[section.key] as string }}
              />
            </section>
          ))}
        </div>
      </div>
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
