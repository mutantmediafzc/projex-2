"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SharedCalendarView } from "@/app/social-media/view/[token]/SharedCalendarView";
import LiveAnalytics from "./LiveAnalytics";
import { usePortal } from "../portalData";
import SeoReport, { Card, Kpi } from "./SeoReport";
import SeoStrategyDetail, { CHIP, DELIVERABLES } from "./SeoStrategyDetail";

type Tab = "articles" | "analytics" | "strategy" | "reports";
const TABS: { key: Tab; label: string }[] = [
  { key: "articles", label: "Articles & PR" },
  { key: "analytics", label: "Analytics" },
  { key: "strategy", label: "Strategy" },
  { key: "reports", label: "Reports" },
];
type Point = { month: string; clicks: number | null; impressions: number | null; citations: number | null; leads: number | null };
type HubReport = {
  month: string;
  title: string | null;
  clicks: number | null;
  impressions: number | null;
  keywords: number | null;
  top10: number | null;
  tracked: number | null;
  leads: number | null;
  citations: number | null;
  before: Point;
  series: Point[];
};
type HubStrategy = { month: string; title: string | null; focus: string; priorities: string[]; targets: { key: string; label: string; baseline: number | null; target: number | null }[]; deliverables?: Partial<Record<string, number | null>> };
type Hub = { reports: HubReport[]; strategies: HubStrategy[] };

const monthName = (m: string, year = true) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-GB", year ? { month: "long", year: "numeric" } : { month: "short" });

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
              className={`flex h-11 shrink-0 items-center gap-2 rounded-full px-5 text-sm font-medium transition-colors ${tab === t.key ? "bg-[color:var(--g-d4f26a)] text-[#111111]" : "border border-[#ECEAE4] bg-white text-[#111111] hover:bg-[#F7F6F3]"}`}
            >
              {t.label}
              {t.key === "articles" && picked.waiting > 0 && <span className={`rounded-full px-1.5 text-[11px] font-semibold ${tab === t.key ? "bg-[#111111] text-white" : "bg-[color:var(--g-d4f26a)]"}`}>{picked.waiting}</span>}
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
  if (tab === "analytics") return <LiveAnalytics shareToken={shareToken} />;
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
  if (open) return <SeoReport shareToken={shareToken} month={open} onBack={() => setOpen(null)} />;
  if (!items.length) return <Empty text="Your monthly SEO & GEO reports will appear here once the first one is ready." />;
  return (
    <div className="space-y-4">
      {items.map((r, i) => {
        const prev = monthName(r.before.month, false);
        const card = (label: string, tone: "purple" | "blue" | "teal", key: "citations" | "clicks" | "impressions" | "leads") => (
          <Kpi compact label={label} tone={tone} now={r[key]} before={r.before[key]} prev={prev} spark={r.series.map((p) => p[key])} />
        );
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
                  {i === 0 && <span className="rounded-md bg-[color:var(--g-d4f26a)] px-2 py-0.5 text-[11px] font-semibold text-[#111111]">Latest</span>}
                </p>
                <p className="mt-0.5 text-[13px] text-[#8F8D87]">AI search, Google Search, website</p>
              </div>
              <Chevron />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
              {card("AI citations", "purple", "citations")}
              {card("Google clicks", "blue", "clicks")}
              {card("Google impressions", "blue", "impressions")}
              {card("Leads", "teal", "leads")}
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
  if (open) return <SeoStrategyDetail shareToken={shareToken} month={open} onBack={() => setOpen(null)} />;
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
            <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">
              {monthName(s.month)} strategy {i === 0 && <span className="rounded-md bg-[color:var(--g-d4f26a)] px-1.5 py-0.5 text-[10px] tracking-normal text-[#111111]">Latest</span>}
            </p>
            <p className="mt-1 line-clamp-1 text-[17px] font-semibold tracking-[-0.01em]">{s.title || s.focus || "Monthly plan"}</p>
            {s.focus && s.title && <p className="mt-0.5 line-clamp-2 text-[14px] text-[#6B6A65]">{s.focus}</p>}
            {DELIVERABLES.some((x) => (s.deliverables?.[x.key] ?? 0) > 0) && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {DELIVERABLES.filter((x) => (s.deliverables?.[x.key] ?? 0) > 0).map((x) => (
                  <span key={x.key} className="rounded-md bg-[#F4F3EF] px-2 py-0.5 text-[12px] text-[#3A3A36]">
                    {s.deliverables![x.key]} {CHIP[x.key]}
                  </span>
                ))}
              </div>
            )}
          </div>
          <Chevron />
        </button>
      ))}
    </div>
  );
}
