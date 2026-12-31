"use client";

import { FocusCountriesOnDark } from "@/components/strategy/FocusCountries";

import { Suspense, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SharedCalendarView } from "@/app/social-media/view/[token]/SharedCalendarView";
import type { SocialPoint, SocialReportItem, SocialStrategyItem, SocialTotals } from "@/app/api/portal/[token]/social/route";
import { SOCIAL_DELIVERABLES, normalisePillars } from "@/lib/socialStrategy";
import { usePortal } from "../portalData";
import Odometer from "../Odometer";
import SocialReport from "./SocialReport";
import LiveAnalytics from "./LiveAnalytics";

type Tab = "content" | "analytics" | "strategy" | "reports";
const TABS: { key: Tab; label: string }[] = [
  { key: "content", label: "Content" },
  { key: "analytics", label: "Analytics" },
  { key: "strategy", label: "Strategy" },
  { key: "reports", label: "Reports" },
];
const PLATFORM: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", youtube: "YouTube", linkedin: "LinkedIn" };

const monthName = (m: string, year = true) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-GB", year ? { month: "long", year: "numeric" } : { month: "short" });
const compact = (v: number | null | undefined) =>
  v == null ? "–" : Math.abs(v) >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : Math.abs(v) >= 10_000 ? `${Math.round(v / 1000)}K` : Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}K` : Math.round(v).toLocaleString("en-GB");
const pct = (now?: number | null, before?: number | null) => (now == null || !before ? null : Math.round(((now - before) / Math.abs(before)) * 100));
const shift = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

function useSocial<T>(token: string, calendar: string, query: string) {
  const key = `${calendar}:${query}`;
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null }>({ key: "", data: null, error: null });
  useEffect(() => {
    let alive = true;
    fetch(`/api/portal/${encodeURIComponent(token)}/social?calendar=${calendar}&${query}`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .then(({ ok, body }) => alive && setState({ key, data: ok ? (body as T) : null, error: ok ? null : ((body as { error?: string }).error ?? "Couldn't load this.") }))
      .catch(() => alive && setState({ key, data: null, error: "Couldn't load this." }));
    return () => {
      alive = false;
    };
  }, [token, calendar, query, key]);
  const current = state.key === key;
  return { data: current ? state.data : null, error: current ? state.error : null, loading: !current };
}

export default function PortalSocialPage() {
  return (
    <Suspense>
      <SocialSection />
    </Suspense>
  );
}

/** Social Media: Content (the posts, to review and approve), Analytics, Strategy and Reports. */
function SocialSection() {
  const { token, data } = usePortal();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const calendars = (data?.calendars ?? []).filter((c) => c.service === "social");
  const picked = calendars.find((c) => c.id === params.get("calendar")) ?? calendars[0];
  const asked = params.get("tab");
  const tab: Tab = params.get("open") ? "content" : asked === "analytics" || asked === "strategy" || asked === "reports" ? asked : "content";

  const go = (next: { tab?: Tab; calendar?: string }) => {
    const q = new URLSearchParams();
    q.set("calendar", next.calendar ?? picked?.id ?? "");
    const t = next.tab ?? tab;
    if (t !== "content") q.set("tab", t);
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };

  if (!picked) return <p className="m-4 rounded-[24px] border border-[#ECEAE4] bg-white p-8 text-center text-sm text-[#6B6A65] md:mx-6 lg:mx-8">No social media calendar yet.</p>;

  return (
    <div className="w-full px-4 pb-4 md:px-6 md:pt-6 lg:px-8">
      {/* Title on the left, the tabs on the right */}
      <div className="flex flex-col gap-4 print:hidden md:flex-row md:items-end md:justify-between">
        <div className="hidden min-w-0 md:block">
          <h1 className="text-[40px] font-semibold leading-[1.05] tracking-[-0.04em]">Social Media</h1>
          <p className="mt-2 text-[15px] text-[#6B6A65]">
            {picked.waiting > 0 ? (
              <>
                <b className="font-semibold text-[#111111]">{picked.waiting} {picked.waiting === 1 ? "post is" : "posts are"}</b> waiting for your approval.
              </>
            ) : (
              "Your posts, how they're performing, the plan and your monthly reports."
            )}
          </p>
        </div>
        <nav className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0" aria-label="Social Media">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => go({ tab: t.key })}
              aria-current={tab === t.key ? "page" : undefined}
              className={`flex h-11 shrink-0 items-center gap-2 rounded-full px-5 text-sm font-medium transition-colors ${tab === t.key ? "bg-[color:var(--g-d4f26a)] text-[#111111]" : "border border-[#ECEAE4] bg-white text-[#111111] hover:bg-[#F7F6F3]"}`}
            >
              {t.label}
              {t.key === "content" && picked.waiting > 0 && <span className={`rounded-full px-1.5 text-[11px] font-semibold ${tab === t.key ? "bg-[#111111] text-white" : "bg-[color:var(--g-d4f26a)]"}`}>{picked.waiting}</span>}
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
        {tab === "content" && (
          <div className="-mx-4 md:-mx-6 lg:-mx-8 [&_main]:pt-4">
            <SharedCalendarView key={`${picked.token}:${params.get("open") ?? ""}`} token={picked.token} embedded gridOnly link={`?${params.toString()}`} />
          </div>
        )}
        {tab === "analytics" && <LiveAnalytics shareToken={picked.token} />}
        {tab === "strategy" && <Strategy token={token} calendar={picked.id} />}
        {tab === "reports" && <Reports token={token} calendar={picked.id} shareToken={picked.token} />}
      </div>
    </div>
  );
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <article className={`min-w-0 rounded-[24px] border border-[#ECEAE4] p-4 md:p-6 ${/\bbg-/.test(className) ? "" : "bg-white"} ${className}`}>{children}</article>;
}

function Empty({ text }: { text: string }) {
  return <Card className="py-12 text-center text-[14px] text-[#6B6A65]">{text}</Card>;
}

const KPIS: { key: "views" | "reach" | "engagement" | "net_followers"; label: string; tone: string; ink: string; explain: string }[] = [
  { key: "views", label: "Views", tone: "text-[#2F4AA8]", ink: "#2F4AA8", explain: "Times your content was seen" },
  { key: "reach", label: "Reach", tone: "text-[#2F4AA8]", ink: "#2F4AA8", explain: "People who saw it" },
  { key: "engagement", label: "Engagement", tone: "text-[#6B3FB8]", ink: "#6B3FB8", explain: "Likes, comments, shares, saves" },
  { key: "net_followers", label: "New followers", tone: "text-[#1F6B6B]", ink: "#1F6B6B", explain: "Gained, minus anyone who left" },
];

/** A small trend line with a soft wash under it, drawn in from the left. */
function Spark({ values, ink }: { values: (number | null)[]; ink: string }) {
  const pts = values.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] != null);
  if (pts.length < 2) return null;
  const w = 112;
  const h = 30;
  const lo = Math.min(...pts.map((p) => p[1]));
  const hi = Math.max(...pts.map((p) => p[1]));
  const span = hi - lo || 1;
  const xy = pts.map(([i, v]) => [(i / (values.length - 1)) * w, h - 3 - ((v - lo) / span) * (h - 8)] as const);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"} ${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const id = `spark-${ink.slice(1)}`;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0 overflow-visible" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={ink} stopOpacity="0.18" />
          <stop offset="1" stopColor={ink} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L ${xy[xy.length - 1][0].toFixed(1)} ${h} L ${xy[0][0].toFixed(1)} ${h} Z`} fill={`url(#${id})`} className="portal-fade" />
      <path d={line} fill="none" stroke={ink} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" pathLength={100} className="portal-draw" />
      <circle cx={xy[xy.length - 1][0]} cy={xy[xy.length - 1][1]} r="2.6" fill={ink} className="portal-fade" />
    </svg>
  );
}

/** A headline figure: label, value with its change beside it, a note and a sparkline underneath. */
function KpiCard({ k, now, before, series, note, compare, small = false }: { k: (typeof KPIS)[number]; now: SocialTotals; before: SocialTotals; series: SocialPoint[]; note: string; compare: string; small?: boolean }) {
  const v = now[k.key];
  const followers = k.key === "net_followers";
  const d = followers ? null : pct(v, before[k.key]);
  return (
    <div className={`flex min-w-0 flex-col rounded-[22px] border border-[#ECEAE4] bg-white ${small ? "px-4 py-3.5" : "p-5"}`}>
      <p className={`truncate text-[11px] font-semibold uppercase tracking-[0.14em] ${k.tone}`}>{k.label}</p>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-2">
        <span className={`font-semibold leading-none tracking-[-0.035em] ${small ? "text-[26px]" : "text-[32px] md:text-[38px]"}`}>
          <Odometer value={followers && (v ?? 0) > 0 ? `+${compact(v)}` : compact(v)} />
        </span>
        {d != null && <span className={`text-[12px] font-semibold ${d >= 0 ? "text-[color:var(--g-8db33a)]" : "text-[#B3261E]"}`}>{`${d > 0 ? "+" : ""}${d}%`}</span>}
      </div>
      <div className="mt-1.5 flex items-end justify-between gap-3">
        <p className="min-w-0 text-[12px] leading-snug text-[#8F8D87]">
          {followers ? (before.net_followers == null ? note : `${before.net_followers > 0 ? "+" : ""}${compact(before.net_followers)} ${compare}`) : d == null ? note : `vs ${compare.replace(/^in /, "")}`}
        </p>
        <Spark values={series.map((p) => p[k.key])} ink={k.ink} />
      </div>
    </div>
  );
}

function BackPill({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} className="flex h-10 w-fit items-center gap-2 rounded-full border border-[#ECEAE4] bg-white pl-3 pr-4 text-sm font-medium hover:bg-[#F7F6F3]">
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="m15 5-7 7 7 7" />
      </svg>
      {label}
    </button>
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

/** Strategy: every published plan, newest first; open one to read it in full. */
function Strategy({ token, calendar }: { token: string; calendar: string }) {
  const { data, error, loading } = useSocial<{ items: SocialStrategyItem[] }>(token, calendar, "view=strategy");
  const [open, setOpen] = useState<string | null>(null);
  const items = data?.items ?? [];
  if (error) return <Empty text={error} />;
  if (loading) return <div className="h-[200px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />;
  if (!items.length) return <Empty text="Your social media strategy will appear here once it's ready." />;
  const s = items.find((i) => i.month === open);
  if (s) return <StrategyDetail s={s} onBack={() => setOpen(null)} />;
  return (
    <div className="space-y-3">
      {items.map((it, i) => {
        const made = SOCIAL_DELIVERABLES.filter((x) => (it.data.deliverables?.[x.key] ?? 0) > 0);
        return (
          <button
            key={it.month}
            type="button"
            onClick={() => setOpen(it.month)}
            className="portal-rise group flex w-full items-center gap-4 rounded-[24px] border border-[#ECEAE4] bg-white p-4 text-left transition-shadow hover:shadow-[0_8px_28px_rgba(17,17,17,0.06)] md:gap-6 md:p-6"
            style={{ "--rise-delay": `${i * 60}ms` } as React.CSSProperties}
          >
            <span className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-[#F4F3EF] leading-none">
              <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#8F8D87]">{monthName(it.month, false)}</span>
              <span className="mt-1 text-[15px] font-semibold">{it.month.slice(0, 4)}</span>
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">
                {monthName(it.month)} strategy {i === 0 && <span className="rounded-md bg-[color:var(--g-d4f26a)] px-1.5 py-0.5 text-[10px] tracking-normal text-[#111111]">Latest</span>}
              </p>
              <p className="mt-1 line-clamp-1 text-[17px] font-semibold tracking-[-0.01em]">{it.title || it.data.focus || "Monthly plan"}</p>
              {it.data.focus && it.title && <p className="mt-0.5 line-clamp-2 text-[14px] text-[#6B6A65]">{it.data.focus}</p>}
              {made.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {made.map((x) => (
                    <span key={x.key} className="rounded-md bg-[#F4F3EF] px-2 py-0.5 text-[12px] text-[#3A3A36]">
                      {it.data.deliverables[x.key]} {x.label.toLowerCase()}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <Chevron />
          </button>
        );
      })}
    </div>
  );
}

function StrategyDetail({ s, onBack }: { s: SocialStrategyItem; onBack: () => void }) {
  const d = s.data;
  const deliverables = SOCIAL_DELIVERABLES.filter((x) => (d.deliverables?.[x.key] ?? 0) > 0);
  return (
    <div className="space-y-4 md:space-y-5">
      <BackPill onClick={onBack} label="All strategies" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-5">
        <Card className="bg-[#141413] text-white">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--g-d4f26a)]">{monthName(s.month)} · Focus</p>
          <h2 className="mt-3 text-[24px] font-semibold leading-tight tracking-[-0.02em] md:text-[28px]">{s.title || "This month's plan"}</h2>
          {d.focus && <p className="mt-3 text-[15px] leading-relaxed text-white/75">{d.focus}</p>}
          <FocusCountriesOnDark value={d.countries} />
          {normalisePillars(d.pillars).length > 0 && (
            <div className="mt-5 flex flex-wrap gap-2">
              {normalisePillars(d.pillars).map((p) => (
                <span key={p.title} className="rounded-full bg-white/10 px-3 py-1.5 text-[13px]">
                  {p.title}
                </span>
              ))}
            </div>
          )}
        </Card>
        <Card>
          <h3 className="text-lg font-semibold tracking-[-0.02em]">What we&apos;ll make</h3>
          <p className="text-[13px] text-[#6B6A65]">Content planned for {monthName(s.month)}</p>
          {deliverables.length ? (
            <div className="mt-4 grid grid-cols-2 gap-3">
              {deliverables.map((x) => (
                <div key={x.key} className="rounded-2xl bg-[#F7F6F3] px-4 py-3">
                  <p className="text-[26px] font-semibold leading-none tracking-[-0.03em]">
                    <Odometer value={String(d.deliverables[x.key])} />
                  </p>
                  <p className="mt-1 text-[13px] text-[#6B6A65]">{x.label}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-[14px] text-[#6B6A65]">To be confirmed.</p>
          )}
        </Card>
      </div>

      {(d.priorities?.length ?? 0) > 0 && (
        <section>
          <h3 className="mb-3 px-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8F8D87]">Priorities</h3>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {d.priorities.map((p, i) => (
              <Card key={p.title}>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[color:var(--g-d4f26a)] text-sm font-semibold">{i + 1}</span>
                <p className="mt-3 text-[16px] font-semibold leading-snug">{p.title}</p>
                <p className="mt-1.5 text-[14px] leading-relaxed text-[#55544F]">{p.detail}</p>
              </Card>
            ))}
          </div>
        </section>
      )}

      {normalisePillars(d.pillars).some((p) => p.detail) && (
        <section>
          <h3 className="mb-3 px-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8F8D87]">Content pillars</h3>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {normalisePillars(d.pillars).map((p) => (
              <Card key={p.title}>
                <span className="inline-block h-2 w-8 rounded-full bg-[color:var(--g-d4f26a)]" />
                <p className="mt-3 text-[16px] font-semibold leading-snug">{p.title}</p>
                {p.detail && <p className="mt-1.5 text-[14px] leading-relaxed text-[#55544F]">{p.detail}</p>}
              </Card>
            ))}
          </div>
        </section>
      )}

      {(d.targets?.length ?? 0) > 0 && (
        <Card>
          <h3 className="text-lg font-semibold tracking-[-0.02em]">Targets</h3>
          <p className="text-[13px] text-[#6B6A65]">Where we&apos;re aiming by the end of {monthName(s.month)}</p>
          <div className="mt-4 space-y-4">
            {d.targets.map((t) => {
              const progress = t.baseline != null && t.target ? Math.min(100, Math.round((t.baseline / t.target) * 100)) : 0;
              return (
                <div key={`${t.platform}:${t.key}`}>
                  <div className="flex items-baseline justify-between gap-3 text-[14px]">
                    <span>
                      <span className="font-medium">{PLATFORM[t.platform] ?? t.platform}</span> <span className="text-[#6B6A65]">· {t.label}</span>
                    </span>
                    <span className="shrink-0 text-[13px] text-[#6B6A65]">
                      {compact(t.baseline)} → <b className="font-semibold text-[#111111]">{compact(t.target)}</b>
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#EFEDE8]">
                    <div className="portal-grow h-full rounded-full bg-gradient-to-r from-[color:var(--g-c9e66b)] to-[color:var(--g-8db33a)]" style={{ width: `${progress}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-[12px] text-[#9A9893]">The bar shows where we started against the target.</p>
        </Card>
      )}
    </div>
  );
}

/** Reports: every published monthly report as a list, newest first, each with its figures; open one for the full report. */
function Reports({ token, calendar, shareToken }: { token: string; calendar: string; shareToken: string }) {
  const { data, error, loading } = useSocial<{ items: SocialReportItem[] }>(token, calendar, "view=reports");
  const [open, setOpen] = useState<string | null>(null);
  const items = useMemo(() => data?.items ?? [], [data]);
  if (error) return <Empty text={error} />;
  if (loading) return <div className="h-[260px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />;
  if (!items.length) return <Empty text="Your monthly social media reports will appear here once the first one is ready." />;
  // The full report: every section and exact figure of the one the team generates in Cream, in the portal design.
  if (open) return <SocialReport month={open} shareToken={shareToken} series={items.find((i) => i.month === open)?.series ?? []} onBack={() => setOpen(null)} />;
  return (
    <div className="space-y-4">
      {items.map((it, i) => (
        <button
          key={it.month}
          type="button"
          onClick={() => setOpen(it.month)}
          className="portal-rise group block w-full rounded-[26px] border border-[#ECEAE4] bg-white p-4 text-left transition-shadow hover:shadow-[0_10px_32px_rgba(17,17,17,0.07)] md:p-6"
          style={{ "--rise-delay": `${i * 70}ms` } as React.CSSProperties}
        >
          <div className="flex items-start gap-4">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em] md:text-[19px]">
                {monthName(it.month)} Report
                {i === 0 && <span className="rounded-md bg-[color:var(--g-d4f26a)] px-2 py-0.5 text-[11px] font-semibold text-[#111111]">Latest</span>}
              </p>
              {it.platforms.length > 0 && <p className="mt-0.5 text-[13px] text-[#8F8D87]">{it.platforms.map((p) => PLATFORM[p] ?? p).join(", ")}</p>}
            </div>
            <Chevron />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
            {KPIS.map((k) => (
              <KpiCard key={k.key} k={k} now={it.now} before={it.before} series={it.series} note={k.explain} compare={`in ${monthName(shift(it.month, -1), false)}`} small />
            ))}
          </div>
        </button>
      ))}
    </div>
  );
}
