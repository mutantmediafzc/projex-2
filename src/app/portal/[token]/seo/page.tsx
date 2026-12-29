"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SharedCalendarView } from "@/app/social-media/view/[token]/SharedCalendarView";
import type { StrategyData } from "@/lib/seoStrategy";
import { usePortal } from "../portalData";
import Odometer from "../Odometer";
import SeoReport, { AiSections, Card, GoogleSection, Head, Kpi, OverviewKpis, PagesSection, SixMonths, TrackedSection, TrafficSection, useSeoReport } from "./SeoReport";

type Tab = "articles" | "analytics" | "strategy" | "reports";
const TABS: { key: Tab; label: string }[] = [
  { key: "articles", label: "Articles & PR" },
  { key: "analytics", label: "Analytics" },
  { key: "strategy", label: "Strategy" },
  { key: "reports", label: "Reports" },
];
type HubReport = { month: string; title: string | null; clicks: number | null; impressions: number | null; keywords: number | null; top10: number | null; tracked: number | null; leads: number | null };
type HubStrategy = { month: string; title: string | null; focus: string; priorities: string[]; targets: { key: string; label: string; baseline: number | null; target: number | null }[] };
type Hub = { reports: HubReport[]; strategies: HubStrategy[] };

const monthName = (m: string, year = true) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-GB", year ? { month: "long", year: "numeric" } : { month: "short" });
const exact = (n: number | null | undefined) => (n == null ? "–" : n.toLocaleString("en-GB"));

function useHub(shareToken: string) {
  const [state, setState] = useState<{ key: string; data: Hub | null; error: string | null }>({ key: "", data: null, error: null });
  useEffect(() => {
    let alive = true;
    fetch(`/api/share/calendar/${encodeURIComponent(shareToken)}/hub`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .then(({ ok, body }) => alive && setState({ key: shareToken, data: ok ? (body as Hub) : null, error: ok ? null : ((body as { error?: string }).error ?? "Couldn't load this.") }))
      .catch(() => alive && setState({ key: shareToken, data: null, error: "Couldn't load this." }));
    return () => {
      alive = false;
    };
  }, [shareToken]);
  const current = state.key === shareToken;
  return { data: current ? state.data : null, error: current ? state.error : null, loading: !current };
}

export default function PortalSeoPage() {
  return (
    <Suspense>
      <SeoSection />
    </Suspense>
  );
}

/** SEO & GEO: Articles & PR (to read and approve), Analytics, Strategy and Reports, all from the reports and plans the team generates. */
function SeoSection() {
  const { data } = usePortal();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const calendars = (data?.calendars ?? []).filter((c) => c.service === "seo");
  const picked = calendars.find((c) => c.id === params.get("calendar")) ?? calendars[0];
  const asked = params.get("tab");
  // Older links used Dashboard and Calendar: Calendar opens Articles & PR, Dashboard opens Analytics.
  const tab: Tab = params.get("open")
    ? "articles"
    : asked === "analytics" || asked === "dashboard"
      ? "analytics"
      : asked === "strategy" || asked === "reports"
        ? asked
        : "articles";

  const go = (next: { tab?: Tab; calendar?: string }) => {
    const q = new URLSearchParams();
    q.set("calendar", next.calendar ?? picked?.id ?? "");
    const t = next.tab ?? tab;
    if (t !== "articles") q.set("tab", t);
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };

  if (!picked) return <p className="m-4 rounded-[24px] border border-[#ECEAE4] bg-white p-8 text-center text-sm text-[#6B6A65] md:mx-6 lg:mx-8">No SEO & GEO work yet.</p>;

  return (
    <div className="w-full px-4 pb-4 md:px-6 md:pt-6 lg:px-8">
      <div className="flex flex-col gap-4 print:hidden md:flex-row md:items-end md:justify-between">
        <div className="hidden min-w-0 md:block">
          <h1 className="text-[40px] font-semibold leading-[1.05] tracking-[-0.04em]">SEO &amp; GEO</h1>
          <p className="mt-2 text-[15px] text-[#6B6A65]">
            {picked.waiting > 0 ? (
              <>
                <b className="font-semibold text-[#111111]">
                  {picked.waiting} {picked.waiting === 1 ? "article is" : "articles are"}
                </b>{" "}
                waiting for your approval.
              </>
            ) : (
              "Your articles and news releases, how the site is performing, the plan and your monthly reports."
            )}
          </p>
        </div>
        <nav className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0" aria-label="SEO & GEO">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => go({ tab: t.key })}
              aria-current={tab === t.key ? "page" : undefined}
              className={`flex h-11 shrink-0 items-center gap-2 rounded-full px-5 text-sm font-medium transition-colors ${tab === t.key ? "bg-[#D4F26A] text-[#111111]" : "border border-[#ECEAE4] bg-white text-[#111111] hover:bg-[#F7F6F3]"}`}
            >
              {t.label}
              {t.key === "articles" && picked.waiting > 0 && <span className={`rounded-full px-1.5 text-[11px] font-semibold ${tab === t.key ? "bg-[#111111] text-white" : "bg-[#D4F26A]"}`}>{picked.waiting}</span>}
            </button>
          ))}
        </nav>
      </div>

      {calendars.length > 1 && (
        <div className="mt-4 flex gap-2 overflow-x-auto [scrollbar-width:none] print:hidden">
          {calendars.map((c) => (
            <button key={c.id} type="button" onClick={() => go({ calendar: c.id })} className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium ${c.id === picked.id ? "bg-[#111111] text-white" : "bg-[#F4F3EF] text-[#3A3A36]"}`}>
              {c.name}
            </button>
          ))}
        </div>
      )}

      <div key={`${picked.id}:${tab}`} className="portal-rise mt-5" style={{ "--rise-delay": "60ms" } as React.CSSProperties}>
        {tab === "articles" && (
          <div className="-mx-4 md:-mx-6 lg:-mx-8 [&_main]:pt-4">
            <SharedCalendarView key={`${picked.token}:${params.get("open") ?? ""}`} token={picked.token} embedded gridOnly link={`?${params.toString()}`} />
          </div>
        )}
        {tab !== "articles" && <HubTabs tab={tab} shareToken={picked.token} />}
      </div>
    </div>
  );
}

function HubTabs({ tab, shareToken }: { tab: Exclude<Tab, "articles">; shareToken: string }) {
  const hub = useHub(shareToken);
  if (hub.error) return <Empty text={hub.error} />;
  if (hub.loading) return <Placeholder />;
  const reports = hub.data?.reports ?? [];
  if (tab === "analytics") return <Analytics shareToken={shareToken} months={reports.map((r) => r.month)} />;
  if (tab === "strategy") return <Strategies shareToken={shareToken} items={hub.data?.strategies ?? []} />;
  return <Reports shareToken={shareToken} items={reports} />;
}

function Empty({ text }: { text: string }) {
  return <Card className="py-12 text-center text-[14px] text-[#6B6A65]">{text}</Card>;
}

function Placeholder() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[140px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />
        ))}
      </div>
      <div className="h-[260px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />
    </div>
  );
}

function MonthPills({ months, value, onChange }: { months: string[]; value: string; onChange: (m: string) => void }) {
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
      {months.map((m) => (
        <button key={m} type="button" onClick={() => onChange(m)} className={`h-10 shrink-0 rounded-full px-4 text-sm font-medium ${m === value ? "bg-[#111111] text-white" : "border border-[#ECEAE4] bg-white hover:bg-[#F7F6F3]"}`}>
          {monthName(m)}
        </button>
      ))}
    </div>
  );
}

/** Analytics: the figures, charts and tables from the monthly reports the team generates, month by month. */
function Analytics({ shareToken, months }: { shareToken: string; months: string[] }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const month = chosen ?? months[0] ?? null;
  const { data, error } = useSeoReport(shareToken, month);
  if (!months.length) return <Empty text="Your figures appear here once your first monthly report is ready." />;
  return (
    <div className="space-y-4 md:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {months.length > 1 ? <MonthPills months={months} value={month!} onChange={setChosen} /> : <span />}
        <p className="text-[13px] text-[#8F8D87]">From your {monthName(month!)} report, compared with the month before</p>
      </div>
      {error && <Empty text={error} />}
      {!data && !error && <Placeholder />}
      {data && (
        <>
          <OverviewKpis m={data.model} />
          <SixMonths m={data.model} />
          <TrackedSection m={data.model} />
          <GoogleSection m={data.model} />
          <div className="grid gap-4 lg:grid-cols-2 lg:gap-5">
            <PagesSection m={data.model} />
            <AiQueries m={data.model} />
          </div>
          <TrafficSection m={data.model} />
          <AiSections m={data.model} client={data.clientName} domain={data.domain} />
        </>
      )}
    </div>
  );
}

/** The searches that showed the site in AI answers (or the questions people asked), for the Analytics grid. */
function AiQueries({ m }: { m: NonNullable<ReturnType<typeof useSeoReport>["data"]>["model"] }) {
  const rows = m.aiQueries.length ? m.aiQueries.slice(0, 10).map((t) => ({ q: t.q, i: t.i })) : m.askedSearches.slice(0, 10).map((t) => ({ q: t.q, i: t.i }));
  return (
    <Card>
      <Head kicker="AI search" title={m.aiQueries.length ? "Searches that showed the site in AI answers" : "Questions people asked that showed the site"} />
      {rows.length ? (
        <div className="divide-y divide-[#F1F0EC]">
          {rows.map((r) => (
            <div key={r.q} className="flex items-center justify-between gap-4 py-2.5 text-[14px]">
              <span className="min-w-0">{r.q}</span>
              <span className="shrink-0 font-semibold">{exact(r.i)}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[14px] text-[#6B6A65]">Nothing recorded this month.</p>
      )}
    </Card>
  );
}

function Chevron() {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#ECEAE4] text-[#6B6A65] transition-colors group-hover:bg-[#111111] group-hover:text-white" aria-hidden>
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m9 6 6 6-6 6" />
      </svg>
    </span>
  );
}

/** Reports: every generated report, newest first, with its figures; open one for the full report. */
function Reports({ shareToken, items }: { shareToken: string; items: HubReport[] }) {
  const [open, setOpen] = useState<string | null>(null);
  // Oldest first, for the sparklines.
  const series = useMemo(() => [...items].reverse(), [items]);
  if (open) return <SeoReport shareToken={shareToken} month={open} onBack={() => setOpen(null)} />;
  if (!items.length) return <Empty text="Your monthly SEO & GEO reports will appear here once the first one is ready." />;
  return (
    <div className="space-y-4">
      {items.map((r, i) => {
        const idx = series.findIndex((s) => s.month === r.month);
        const upTo = series.slice(Math.max(0, idx - 5), idx + 1);
        const before = idx > 0 ? series[idx - 1] : null;
        return (
          <button
            key={r.month}
            type="button"
            onClick={() => setOpen(r.month)}
            className="portal-rise group block w-full rounded-[26px] border border-[#ECEAE4] bg-white p-4 text-left transition-shadow hover:shadow-[0_10px_32px_rgba(17,17,17,0.07)] md:p-6"
            style={{ "--rise-delay": `${i * 70}ms` } as React.CSSProperties}
          >
            <div className="flex items-start gap-4">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em] md:text-[19px]">
                  {monthName(r.month)} Report
                  {i === 0 && <span className="rounded-md bg-[#D4F26A] px-2 py-0.5 text-[11px] font-semibold text-[#111111]">Latest</span>}
                </p>
                <p className="mt-0.5 text-[13px] text-[#8F8D87]">Google Search, AI search, website</p>
              </div>
              <Chevron />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
              <Kpi compact label="Google clicks" tone="blue" now={r.clicks} before={before?.clicks} prev={before ? monthName(before.month, false) : undefined} spark={upTo.map((s) => s.clicks)} />
              <Kpi compact label="Google impressions" tone="blue" now={r.impressions} before={before?.impressions} prev={before ? monthName(before.month, false) : undefined} spark={upTo.map((s) => s.impressions)} />
              <Kpi
                compact
                label="Tracked in the top 10"
                tone="purple"
                now={r.top10}
                before={before?.top10}
                shown={r.tracked && r.top10 != null ? `${r.top10}/${r.tracked}` : undefined}
                prev={before ? monthName(before.month, false) : undefined}
                spark={upTo.map((s) => s.top10)}
              />
              <Kpi compact label="Leads" tone="teal" now={r.leads} before={before?.leads} prev={before ? monthName(before.month, false) : undefined} spark={upTo.map((s) => s.leads)} />
            </div>
          </button>
        );
      })}
    </div>
  );
}

/** Strategy: every published plan, newest first; open one to read it in full. */
function Strategies({ shareToken, items }: { shareToken: string; items: HubStrategy[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (open) return <StrategyDetail shareToken={shareToken} month={open} onBack={() => setOpen(null)} />;
  if (!items.length) return <Empty text="Your SEO & GEO strategy will appear here once it's published." />;
  return (
    <div className="space-y-3">
      {items.map((s, i) => (
        <button
          key={s.month}
          type="button"
          onClick={() => setOpen(s.month)}
          className="portal-rise group flex w-full items-center gap-4 rounded-[24px] border border-[#ECEAE4] bg-white p-4 text-left transition-shadow hover:shadow-[0_8px_28px_rgba(17,17,17,0.06)] md:gap-6 md:p-6"
          style={{ "--rise-delay": `${i * 60}ms` } as React.CSSProperties}
        >
          <span className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-[#F4F3EF] leading-none">
            <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#8F8D87]">{monthName(s.month, false)}</span>
            <span className="mt-1 text-[15px] font-semibold">{s.month.slice(0, 4)}</span>
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em]">
              {monthName(s.month)} Strategy
              {i === 0 && <span className="rounded-md bg-[#D4F26A] px-2 py-0.5 text-[11px] font-semibold text-[#111111]">Latest</span>}
            </p>
            {s.focus && <p className="mt-0.5 line-clamp-2 text-[14px] text-[#6B6A65]">{s.focus}</p>}
          </div>
          <Chevron />
        </button>
      ))}
    </div>
  );
}

type StrategyPayload = {
  strategy: { month: string; title: string | null; data: StrategyData };
  clientName: string;
  articles: { id: string; title: string | null; scheduled_date: string | null; content_type: string | null; status: string }[];
};

const DELIVERABLES: { key: keyof StrategyData["deliverables"]; label: string }[] = [
  { key: "on_page", label: "Website articles" },
  { key: "pr", label: "News releases" },
  { key: "linkedin", label: "LinkedIn articles" },
  { key: "gmb", label: "Google Business posts" },
];
const ARTICLE_STATUS: Record<string, { label: string; cls: string }> = {
  live: { label: "Live", cls: "bg-[#E6F4DF] text-[#2F7D32]" },
  scheduled: { label: "Scheduled", cls: "bg-[#E8EDFD] text-[#2F5BD3]" },
  client_approval: { label: "Needs you", cls: "bg-[#D4F26A] text-[#111111]" },
};

function StrategyDetail({ shareToken, month, onBack }: { shareToken: string; month: string; onBack: () => void }) {
  const [state, setState] = useState<{ data: StrategyPayload | null; error: string | null }>({ data: null, error: null });
  useEffect(() => {
    let alive = true;
    fetch(`/api/share/calendar/${encodeURIComponent(shareToken)}/strategy?month=${month}`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .then(({ ok, body }) => alive && setState(ok ? { data: body as StrategyPayload, error: null } : { data: null, error: (body as { error?: string }).error ?? "This strategy isn't available." }))
      .catch(() => alive && setState({ data: null, error: "This strategy isn't available." }));
    return () => {
      alive = false;
    };
  }, [shareToken, month]);

  const back = (
    <button type="button" onClick={onBack} className="flex h-10 w-fit items-center gap-2 rounded-full border border-[#ECEAE4] bg-white pl-3 pr-4 text-sm font-medium hover:bg-[#F7F6F3] print:hidden">
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="m15 5-7 7 7 7" />
      </svg>
      All strategies
    </button>
  );
  if (state.error)
    return (
      <div className="space-y-4">
        {back}
        <Empty text={state.error} />
      </div>
    );
  if (!state.data)
    return (
      <div className="space-y-4">
        {back}
        <Placeholder />
      </div>
    );
  const s = state.data.strategy;
  const d = s.data;
  const made = DELIVERABLES.filter((x) => (d.deliverables?.[x.key] ?? 0) > 0);
  return (
    <div className="space-y-4 md:space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        {back}
        <div className="flex-1" />
        <button type="button" onClick={() => window.print()} className="flex h-10 items-center gap-2 rounded-full bg-[#111111] px-5 text-sm font-medium text-white hover:opacity-90 print:hidden">
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" />
          </svg>
          Download PDF
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-5">
        <Card className="bg-[#141413] text-white [border-color:#141413]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#D4F26A]">{monthName(month)} · Focus</p>
          <h1 className="mt-3 text-[24px] font-semibold leading-tight tracking-[-0.02em] md:text-[28px]">{s.title || `${state.data.clientName} ${monthName(month)} SEO & GEO Strategy`}</h1>
          {d.focus && <p className="mt-3 text-[15px] leading-relaxed text-white/75">{d.focus}</p>}
        </Card>
        <Card>
          <Head title="What we'll publish" sub={`Planned for ${monthName(month)}`} />
          {made.length ? (
            <div className="grid grid-cols-2 gap-3">
              {made.map((x) => (
                <div key={x.key} className="rounded-2xl bg-[#F7F6F3] px-4 py-3">
                  <p className="text-[26px] font-semibold leading-none tracking-[-0.03em]">
                    <Odometer value={String(d.deliverables[x.key])} />
                  </p>
                  <p className="mt-1 text-[13px] text-[#6B6A65]">{x.label}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[14px] text-[#6B6A65]">To be confirmed.</p>
          )}
        </Card>
      </div>

      {(d.targets?.length ?? 0) > 0 && (
        <section>
          <h3 className="mb-3 px-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8F8D87]">Targets for {monthName(month)}</h3>
          <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-3">
            {d.targets.map((t) => (
              <div key={t.key} className="rounded-[22px] border border-[#ECEAE4] bg-white px-5 py-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2F4AA8]">{t.label}</p>
                <p className="mt-2 text-[28px] font-semibold leading-none tracking-[-0.035em]">{t.target == null ? "–" : <Odometer value={exact(t.target)} />}</p>
                <p className="mt-1.5 text-[12px] text-[#8F8D87]">{t.baseline == null ? "Target" : `From ${exact(t.baseline)} last month`}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {(d.priorities?.length ?? 0) > 0 && (
        <section>
          <h3 className="mb-3 px-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8F8D87]">Priorities</h3>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {d.priorities.map((p, i) => (
              <Card key={i}>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#D4F26A] text-sm font-semibold">{i + 1}</span>
                <p className="mt-3 text-[16px] font-semibold leading-snug">{p.title}</p>
                <p className="mt-1.5 text-[14px] leading-relaxed text-[#55544F]">{p.detail}</p>
              </Card>
            ))}
          </div>
        </section>
      )}

      {d.ai && (d.ai.targets.length > 0 || d.ai.questions.length > 0 || d.ai.actions.length > 0) && (
        <Card>
          <Head kicker="AI search" title="Getting named by AI assistants" />
          {d.ai.targets.length > 0 && (
            <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
              {d.ai.targets.map((t) => (
                <div key={t.key} className="rounded-[18px] bg-[#F7F6F3] p-4">
                  <p className="text-[24px] font-semibold leading-none tracking-[-0.03em]">
                    {t.target == null ? "–" : exact(t.target)}
                    {t.outOf ? <span className="text-[14px] font-normal text-[#8F8D87]"> / {t.outOf}</span> : null}
                  </p>
                  <p className="mt-1.5 text-[12px] leading-snug text-[#6B6A65]">{t.label}</p>
                  {t.baseline != null && <p className="mt-0.5 text-[11px] text-[#9A9893]">From {exact(t.baseline)}</p>}
                </div>
              ))}
            </div>
          )}
          <div className="grid gap-5 lg:grid-cols-2">
            {d.ai.questions.length > 0 && (
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">Questions we track in AI assistants</p>
                <div className="divide-y divide-[#F1F0EC]">
                  {d.ai.questions.map((q, i) => (
                    <div key={i} className="flex items-start justify-between gap-4 py-2.5">
                      <p className="text-[14px] leading-snug">{q.prompt}</p>
                      <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${q.named ? "bg-[#E6F4DF] text-[#2F7D32]" : "bg-[#FDF0E3] text-[#B4600F]"}`}>{q.named ? "Named" : "Not yet"}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {d.ai.actions.length > 0 && (
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">What we&apos;ll do</p>
                <ol className="space-y-3">
                  {d.ai.actions.map((a, i) => (
                    <li key={i} className="flex gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#D4F26A] text-[12px] font-semibold">{i + 1}</span>
                      <div>
                        <p className="text-[14px] font-semibold leading-snug">{a.title}</p>
                        <p className="mt-0.5 text-[13px] leading-relaxed text-[#6B6A65]">{a.detail}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </Card>
      )}

      {state.data.articles.length > 0 && (
        <Card>
          <Head title={`Articles and news releases for ${monthName(month)}`} />
          <div className="divide-y divide-[#F1F0EC]">
            {state.data.articles.map((a) => {
              const st = ARTICLE_STATUS[a.status] ?? { label: "In progress", cls: "bg-[#F1F0EC] text-[#55544F]" };
              return (
                <div key={a.id} className="flex items-center gap-4 py-3">
                  <span className="w-16 shrink-0 text-[12px] text-[#8F8D87]">{a.scheduled_date ? new Date(`${a.scheduled_date.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "–"}</span>
                  <p className="min-w-0 flex-1 text-[14px] font-medium leading-snug">{a.title || "Untitled"}</p>
                  <span className="hidden shrink-0 text-[12px] text-[#8F8D87] sm:inline">{a.content_type === "press_release" ? "PR" : "Article"}</span>
                  <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}>{st.label}</span>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
