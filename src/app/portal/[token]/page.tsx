"use client";

import { normaliseProjectStatus } from "@/lib/projectStatus";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { PortalResults } from "@/app/api/portal/[token]/results/route";
import type { PortalApproval, PortalContentItem, PortalNotification, PortalPerson } from "@/lib/portal";
import { SECTIONS, SERVICE_KEYS, availableSections, money, usePortal, waitingFor, type PortalOverview } from "./portalData";
import { SectionIcon } from "./icons";
import Odometer from "./Odometer";
import { OpenApproval } from "./OpenApproval";
import { invoicePill, invoiceStage } from "@/lib/invoiceStage";
import { thisMonth, useAds } from "./useAds";

const SERVICE_LABEL = { social: "Social Media", seo: "SEO & GEO", email: "Email & WhatsApp" } as const;

function prevMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
const monthLong = (m: string) => new Date(`${m.slice(0, 7)}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long" });
const dayShort = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const n = (v: number | null | undefined) => (v == null ? "–" : Math.round(v).toLocaleString("en-GB"));
const compact = (v: number | null | undefined) =>
  v == null ? "–" : v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 10_000 ? `${Math.round(v / 1000)}K` : v >= 1000 ? `${(v / 1000).toFixed(1)}K` : Math.round(v).toLocaleString("en-GB");
const pct = (now: number | null | undefined, before: number | null | undefined) => (now == null || !before ? null : Math.round(((now - before) / before) * 100));

const STEP = 110;
/** Props that make a block float up, the given number of rows after the first. */
function rise(animate: boolean, row: number) {
  return animate ? { className: "portal-rise", style: { "--rise-delay": `${180 + row * STEP}ms` } as React.CSSProperties } : { className: "", style: undefined };
}

/** The client's results, loaded after the page so Home opens straight away. */
function useResults(token: string) {
  const [state, setState] = useState<{ data: PortalResults | null; loading: boolean }>({ data: null, loading: true });
  useEffect(() => {
    let alive = true;
    fetch(`/api/portal/${encodeURIComponent(token)}/results`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => alive && setState({ data, loading: false }))
      .catch(() => alive && setState({ data: null, loading: false }));
    return () => {
      alive = false;
    };
  }, [token]);
  return state;
}

/**
 * Portal Home, built around what a client comes for: what needs them, whether it's working, the work itself,
 * their reports, and their account.
 */
export default function PortalHome() {
  const { token, data } = usePortal();
  const base = `/portal/${token}`;
  const results = useResults(token);
  // Home floats in every time the client arrives on it (the shell remounts it per page).
  const animate = true;
  if (!data) return null;
  const r = (row: number) => rise(animate, row);
  const waiting = data.approvals.length > 0;

  const approvals = data.approvals;
  // Invoices only count as "due" from two days before their due date.
  const due = data.invoices.filter((i) => ["soon", "due", "overdue"].includes(invoiceStage(i).stage));
  const dueStages = due.map((i) => invoiceStage(i));
  const dueWords = dueStages.some((x) => x.stage === "overdue")
    ? "overdue"
    : dueStages.some((x) => x.stage === "due")
      ? "due"
      : dueStages.length && dueStages.every((x) => x.days === 1)
        ? "due tomorrow"
        : "due in 2 days";
  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const kicker = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).replace(/^(\w+),? /, "$1 · ");
  const reports = data.notifications.filter((x) => x.kind === "report" || x.kind === "strategy");

  return (
    <div className="w-full px-4 pb-4 pt-1 md:px-6 md:pt-6 lg:px-8">
      <section className={`mb-4 md:mb-6 ${r(0).className}`} style={r(0).style}>
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#8F8D87] md:text-xs">{kicker}</p>
        <h1 className="mt-1 hidden text-[40px] font-semibold leading-[1.05] tracking-[-0.04em] md:block">
          {greeting}, {data.company.name}
        </h1>
        <p className="mt-1.5 text-[15px] text-[#55544F] md:mt-2">
          {approvals.length || due.length ? (
            <>
              {approvals.length > 0 && (
                <>
                  <b className="font-semibold text-[#111111]">
                    {approvals.length} {approvals.length === 1 ? "item is" : "items are"}
                  </b>{" "}
                  waiting for your approval
                </>
              )}
              {approvals.length > 0 && due.length > 0 && " and "}
              {due.length > 0 && (
                <>
                  <b className="font-semibold text-[#111111]">
                    {due.length} {due.length === 1 ? "invoice is" : "invoices are"}
                  </b>{" "}
                  {dueWords}
                </>
              )}
              .
            </>
          ) : (
            <>Nothing needs you right now. Here&apos;s how things are going.</>
          )}
        </p>
      </section>

      {/* Phone order follows the DOM; desktop places each block on a three-column grid. With nothing to
          approve, the approvals card steps aside and the results take its place next to the account column. */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3 lg:gap-5">
        {/* Phones: "Nothing to approve" comes first; on desktop it sits at the top of the account column. */}
        {!approvals.length && (
          <div className={`lg:hidden ${r(1).className}`} style={r(1).style}>
            <NothingToApprove />
          </div>
        )}
        {approvals.length > 0 && (
          <div className={`lg:col-span-2 lg:row-start-1 ${r(1).className}`} style={r(1).style}>
            <Approvals items={approvals} base={base} />
          </div>
        )}
        {/* Phones: a shortcut to each service and to Invoices, three to a row */}
        <div className={`md:hidden ${r(1).className}`} style={r(1).style}>
          <Shortcuts data={data} base={base} />
        </div>
        <div className={approvals.length ? "lg:col-span-3 lg:row-start-2" : "lg:col-span-2 lg:row-start-1"}>
          <Results data={data} token={token} base={base} results={results.data} loading={results.loading} wide={approvals.length > 0} animate={animate} firstRow={waiting ? 2 : 1} />
        </div>
        <div className={`min-w-0 lg:col-span-2 ${approvals.length ? "lg:row-start-3" : "lg:row-start-2"} ${r(waiting ? 5 : 4).className}`} style={r(waiting ? 5 : 4).style}>
          <Published items={data.content.recent} base={base} />
        </div>
        <div className={`lg:col-start-3 ${approvals.length ? "lg:row-start-3" : "lg:row-start-2"} ${r(waiting ? 5 : 4).className}`} style={r(waiting ? 5 : 4).style}>
          <Reports items={reports} base={base} />
        </div>
        <div className={`lg:col-start-3 lg:row-start-1 ${r(1).className}`} style={r(1).style}>
          {!approvals.length && (
            <div className="mb-4 hidden lg:block">
              <NothingToApprove />
            </div>
          )}
          <Account data={data} base={base} />
        </div>
      </div>
    </div>
  );
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <article className={`min-w-0 rounded-[24px] border border-[#ECEAE4] bg-white p-4 md:p-6 ${className}`}>{children}</article>;
}

function Thumb({ src, service, className = "h-14 w-14" }: { src: string | null; service: PortalApproval["service"]; className?: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" loading="lazy" className={`${className} shrink-0 rounded-xl bg-[#F1F0EC] object-cover`} />
  ) : (
    <span className={`${className} flex shrink-0 items-center justify-center rounded-xl bg-[#F4F3EF] text-[#8F8D87]`}>
      <SectionIcon section={service} className="h-5 w-5" />
    </span>
  );
}

function NothingToApprove() {
  return (
    <div className="flex items-center gap-3 rounded-[24px] border border-[color:var(--g-e3f0b8)] bg-[color:var(--g-f2f9dc)] px-4 py-3.5 md:px-5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[color:var(--g-3b6212)]">
        <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m5 12 5 5 9-10" />
        </svg>
      </span>
      <div className="min-w-0">
        <p className="text-[14px] font-semibold">Nothing to approve</p>
        <p className="text-[12px] text-[#55544F]">We&apos;ll let you know when something is ready.</p>
      </div>
    </div>
  );
}

/** 1. What's waiting for the client. */
function Approvals({ items }: { items: PortalApproval[]; base: string }) {
  // Review opens the item's window right here on Home, rather than moving to its section.
  const [open, setOpen] = useState<PortalApproval | null>(null);
  return (
    <Card className="h-full">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-[-0.02em]">Needs your approval</h2>
          <p className="text-[13px] text-[#6B6A65]">Open each one to approve it or ask for changes</p>
        </div>
        <span className="rounded-full bg-[color:var(--g-d4f26a)] px-2.5 py-0.5 text-sm font-semibold">{items.length}</span>
      </div>
      <div className="mt-4 divide-y divide-[#F1F0EC]">
        {items.slice(0, 5).map((a) => (
          <button key={a.id} type="button" onClick={() => setOpen(a)} className="flex w-full items-center gap-4 py-3 text-left md:-mx-2 md:w-[calc(100%+1rem)] md:rounded-xl md:px-2 md:hover:bg-[#FAFAF8]">
            <Thumb src={a.thumb} service={a.service} />
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-[15px] font-medium leading-snug">{a.title}</p>
              <p className="mt-1 truncate text-[12px] text-[#8F8D87]">
                {a.noun} · {SERVICE_LABEL[a.service]}
                {a.date ? ` · goes out ${dayShort(a.date)}` : ""}
              </p>
            </div>
            <span className="hidden h-9 shrink-0 items-center rounded-full bg-[#111111] px-4 text-[13px] font-medium text-white sm:flex">Review</span>
          </button>
        ))}
      </div>
      {items.length > 5 && <p className="pt-3 text-center text-[13px] text-[#6B6A65]">+ {items.length - 5} more in your calendars</p>}
      {open && <OpenApproval approval={open} onClose={() => setOpen(null)} />}
    </Card>
  );
}

type Metric = { label: string; value: string; note?: string; delta?: number | null; lowerIsBetter?: boolean };

function CardHead({ section, title, period }: { section: "social" | "seo" | "ads" | "website"; title: string; period?: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F4F3EF]">
        <SectionIcon section={section} className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0">
        <h3 className="truncate text-[15px] font-semibold leading-tight">{title}</h3>
        {period && <p className="truncate text-[12px] text-[#8F8D87]">{period}</p>}
      </div>
    </div>
  );
}

function ResultCard({ section, title, period, metrics, sentence, href, cta }: { section: "social" | "seo" | "ads"; title: string; period: string; metrics: Metric[]; sentence?: string | null; href: string; cta: string }) {
  return (
    <Card className="flex flex-col">
      <CardHead section={section} title={title} period={period} />
      <div className="mt-5 grid grid-cols-3 gap-x-3 gap-y-5">
        {metrics.map((m) => (
          <div key={m.label} className="min-w-0">
            <p className="text-[11px] font-semibold uppercase leading-tight tracking-[0.1em] text-[#8F8D87]">{m.label}</p>
            <p className="mt-1 truncate text-[24px] font-semibold leading-tight tracking-[-0.03em] md:text-[26px]">
              <Odometer value={m.value} />
            </p>
            {m.delta != null ? (
              <p className={`text-[12px] font-medium leading-snug ${(m.lowerIsBetter ? m.delta <= 0 : m.delta >= 0) ? "text-[color:var(--g-8db33a)]" : "text-[#B3261E]"}`}>
                {m.delta > 0 ? "▲" : m.delta < 0 ? "▼" : ""} {Math.abs(m.delta)}%{m.note ? <span className="font-normal text-[#8F8D87]"> {m.note}</span> : null}
              </p>
            ) : (
              m.note && <p className="text-[12px] leading-snug text-[#8F8D87]">{m.note}</p>
            )}
          </div>
        ))}
      </div>
      {sentence && <p className="mt-4 rounded-2xl bg-[#F7F6F3] px-4 py-3 text-[13px] leading-relaxed text-[#3A3A36]">{sentence}</p>}
      <Link href={href} className="mt-auto pt-4 text-[13px] font-medium text-[color:var(--g-3b6212)]">
        {cta} →
      </Link>
    </Card>
  );
}

function Pending({ section, title, text, href, cta }: { section: "social" | "seo" | "ads"; title: string; text: string; href?: string; cta?: string }) {
  return (
    <Card className="flex flex-col">
      <CardHead section={section} title={title} />
      <p className="mt-5 text-[14px] text-[#6B6A65]">{text}</p>
      {href && cta && (
        <Link href={href} className="mt-auto pt-4 text-[13px] font-medium text-[color:var(--g-3b6212)]">
          {cta} →
        </Link>
      )}
    </Card>
  );
}

/** 2. Whether it's working: one card per service the client has. */
function Results({
  data,
  token,
  base,
  results,
  loading,
  wide,
  animate,
  firstRow,
}: {
  data: PortalOverview;
  token: string;
  base: string;
  results: PortalResults | null;
  loading: boolean;
  wide: boolean;
  animate: boolean;
  firstRow: number;
}) {
  const sections = availableSections(data).map((s) => s.key);
  const month = thisMonth();
  const hasAds = sections.includes("ads");
  const ads = useAds(token, month, hasAds);
  const adsBefore = useAds(token, prevMonth(month), hasAds);
  const cards: React.ReactNode[] = [];

  if (sections.includes("social")) {
    const social = results?.social;
    if (social && (social.reach[1] != null || social.reach[0] != null))
      cards.push(
        <ResultCard
          key="social"
          section="social"
          title="Social Media"
          period={`${monthLong(social.month)} so far`}
          metrics={[
            { label: "Reach", value: compact(social.reach[1]), note: `${compact(social.reach[0])} in ${monthLong(social.previousMonth)}` },
            { label: "Engagement", value: compact(social.engagement[1]), note: `${compact(social.engagement[0])} in ${monthLong(social.previousMonth)}` },
            {
              label: "New followers",
              value: social.newFollowers[1] == null ? "–" : `${social.newFollowers[1] > 0 ? "+" : ""}${n(social.newFollowers[1])}`,
              note: social.followers != null ? `${compact(social.followers)} in total` : undefined,
            },
          ]}
          sentence="Reach is how many people saw your content. Engagement counts the likes, comments, shares and saves."
          href={`${base}/social`}
          cta="See your content"
        />,
      );
    else if (!loading) cards.push(<Pending key="social" section="social" title="Social Media" text="Your figures will appear here once your accounts are connected." />);
  }

  if (sections.includes("seo")) {
    const seo = results?.seo[0];
    if (seo)
      cards.push(
        <ResultCard
          key="seo"
          section="seo"
          title="SEO & GEO"
          period={`From your ${monthLong(seo.month)} report`}
          metrics={[
            // AI first, then Google search, like the report.
            { label: "AI impressions", value: compact(seo.aiImpressions[1]), delta: pct(seo.aiImpressions[1], seo.aiImpressions[0]), note: "Google AI features" },
            { label: "Pages in AI", value: n(seo.aiPages[1]), delta: pct(seo.aiPages[1], seo.aiPages[0]) },
            { label: "AI citations", value: compact(seo.citations[1]), delta: pct(seo.citations[1], seo.citations[0]) },
            { label: "Google top 10", value: seo.tracked ? `${n(seo.trackedTop10[1])}/${seo.tracked}` : n(seo.trackedTop10[1]), delta: pct(seo.trackedTop10[1], seo.trackedTop10[0]), note: seo.tracked ? "key searches" : undefined },
            { label: "Google top 3", value: n(seo.trackedTop3[1]), delta: pct(seo.trackedTop3[1], seo.trackedTop3[0]) },
            { label: "Google clicks", value: compact(seo.clicks[1]), delta: pct(seo.clicks[1], seo.clicks[0]) },
          ]}
          href={`${base}/seo?calendar=${seo.calendarId}&tab=reports`}
          cta="Open the full report"
        />,
      );
    else if (!loading) cards.push(<Pending key="seo" section="seo" title="SEO & GEO" text="Your first monthly report will appear here once it's ready." />);
  }

  if (hasAds) {
    const t = ads.data?.totals;
    const b = adsBefore.data?.totals;
    const currency = ads.data?.campaigns[0]?.currency ?? adsBefore.data?.campaigns[0]?.currency ?? "AED";
    const cpl = t && t.leads ? t.spend / t.leads : null;
    const cplBefore = b && b.leads ? b.spend / b.leads : null;
    if (ads.loading) cards.push(<Pending key="ads" section="ads" title="Performance Marketing" text="Loading this month's figures…" />);
    else if (t && t.spend > 0)
      cards.push(
        <ResultCard
          key="ads"
          section="ads"
          title="Performance Marketing"
          period={`${monthLong(month)} so far`}
          metrics={[
            { label: "Leads", value: n(t.leads), note: b ? `${n(b.leads)} in ${monthLong(prevMonth(month))}` : undefined },
            { label: "Cost per lead", value: cpl ? money(cpl, currency) : "–", delta: pct(cpl, cplBefore), lowerIsBetter: true, note: "vs last month" },
            { label: "Spent", value: money(t.spend, currency) },
          ]}
          sentence={cpl && cplBefore ? (cpl <= cplBefore ? "Each lead is costing less than last month." : "Each lead is costing more than last month.") : null}
          href={`${base}/ads`}
          cta="See every campaign"
        />,
      );
    else cards.push(<Pending key="ads" section="ads" title="Performance Marketing" text={`No campaigns are running in ${monthLong(month)}.`} href={`${base}/ads`} cta="See past months" />);
  }

  // Finished (or cancelled) website projects drop off the Home; they stay on the Website tab.
  for (const w of data.websites.filter((p) => { const st = normaliseProjectStatus(p.status); return st !== "Completed" && st !== "Cancelled"; })) {
    const share = w.total ? Math.round((w.done / w.total) * 100) : 0;
    cards.push(
      <Card key={w.id} className="flex flex-col">
        <CardHead section="website" title={w.name} period="Website project" />
        <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#8F8D87]">Complete</p>
        <p className="mt-1 text-[26px] font-semibold leading-tight tracking-[-0.03em]">{w.total ? <Odometer value={`${share}%`} /> : "Starting"}</p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#EFEDE8]">
          <div className="portal-grow h-full rounded-full bg-gradient-to-r from-[color:var(--g-c9e66b)] to-[color:var(--g-8db33a)]" style={{ width: `${share}%` }} />
        </div>
        <Link href={`${base}/website?project=${w.id}`} className="mt-auto pt-4 text-[13px] font-medium text-[color:var(--g-3b6212)]">
          See the timeline →
        </Link>
      </Card>,
    );
  }

  if (!cards.length && !loading) return null;
  // Social and SEO wait on the results call and ads on Meta/Google, while the website card is ready at once.
  // Hold every card until all of them are ready, so they float up together, top row first.
  const ready = !loading && !(hasAds && (ads.loading || adsBefore.loading));
  // One placeholder per card that will appear, so nothing below jumps when they arrive.
  const expected = ["social", "seo", "ads"].filter((k) => sections.includes(k as (typeof sections)[number])).length + data.websites.length;
  return (
    <section>
      <h2 className={`mb-3 px-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8F8D87] ${rise(animate, firstRow).className}`} style={rise(animate, firstRow).style}>
        How it&apos;s going
      </h2>
      <div className={`grid gap-4 md:grid-cols-2 ${wide && cards.length === 3 ? "xl:grid-cols-3" : ""}`}>
        {/* Each card floats up with its row: two to a row, three when the results run full width. */}
        {!ready && Array.from({ length: expected }, (_, i) => <div key={`wait${i}`} className="h-[230px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />)}
        {ready && cards.map((card, i) => {
          const per = wide && cards.length === 3 ? 3 : 2;
          const a = rise(animate, firstRow + Math.floor(i / per));
          return (
            <div key={(card as React.ReactElement).key ?? i} className={`flex ${a.className}`} style={a.style}>
              <div className="flex min-w-0 flex-1 [&>article]:flex-1">{card}</div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** 3. The work itself: what went live most recently, social posts first, then articles, then emails.
 *  Each service is its own row of 4:5 cards that swipes sideways. */
const PUBLISHED_ROWS: { service: PortalContentItem["service"]; title: string; noun: string }[] = [
  { service: "social", title: "Social media", noun: "Post" },
  { service: "seo", title: "Articles", noun: "Article" },
  { service: "email", title: "Email campaigns", noun: "Campaign" },
];

function Published({ items, base }: { items: PortalContentItem[]; base: string }) {
  const rows = PUBLISHED_ROWS.map((r) => ({ ...r, items: items.filter((it) => it.service === r.service) })).filter((r) => r.items.length);
  if (!rows.length) return null;
  return (
    <Card>
      <h2 className="text-lg font-semibold tracking-[-0.02em]">Recently published</h2>
      <p className="text-[13px] text-[#6B6A65]">Tap one to see it live</p>
      {rows.map((row) => (
        <div key={row.service} className="mt-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#8F8D87]">{row.title}</p>
          {/* Bleeds to the card edge so the next card peeks in, telling people they can swipe. */}
          <div className="-mx-4 mt-2 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-1 [scrollbar-width:none] md:-mx-6 md:scroll-px-6 md:px-6 [&::-webkit-scrollbar]:hidden">
            {row.items.map((it) => {
              const inner = (
                <>
                  <div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-[#F4F3EF]">
                    <span className="absolute inset-0 flex items-center justify-center text-[#8F8D87]">
                      <SectionIcon section={it.service} className="h-7 w-7" />
                    </span>
                    {it.thumb && (
                      // A picture that fails to load hides itself, leaving the icon underneath.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={it.thumb}
                        alt=""
                        loading="lazy"
                        onError={(e) => (e.currentTarget.style.display = "none")}
                        className="relative h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    )}
                    <span className="absolute left-2 top-2 z-10 rounded-md bg-white/90 px-1.5 py-0.5 text-[11px] font-medium backdrop-blur">{row.noun}</span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-[13px] font-medium leading-snug">{it.title}</p>
                  <p className="mt-0.5 text-[12px] text-[#8F8D87]">{dayShort(it.date)}</p>
                </>
              );
              const cls = "group w-[42%] min-w-0 shrink-0 snap-start sm:w-[30%] lg:w-[22%]";
              return it.url ? (
                <a key={it.id} href={it.url} target="_blank" rel="noopener noreferrer" className={cls}>
                  {inner}
                </a>
              ) : (
                <Link key={it.id} href={`${base}${it.href}`} className={cls}>
                  {inner}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </Card>
  );
}

/** 4. Reference: the latest reports and strategies. */
function Reports({ items, base }: { items: PortalNotification[]; base: string }) {
  if (!items.length) return null;
  return (
    <Card>
      <h2 className="text-lg font-semibold tracking-[-0.02em]">Reports &amp; strategy</h2>
      <p className="text-[13px] text-[#6B6A65]">Your latest monthly reports</p>
      <div className="mt-3 divide-y divide-[#F1F0EC]">
        {items.slice(0, 5).map((r) => (
          <Link key={r.id} href={`${base}${r.href}`} className="flex items-center gap-3 py-3">
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${r.kind === "strategy" ? "bg-[#E3F1F1] text-[#1F6B6B]" : "bg-[#F3E8FB] text-[#7A3DB8]"}`}>
              <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                {r.kind === "strategy" ? (
                  <>
                    <circle cx="12" cy="12" r="8" />
                    <circle cx="12" cy="12" r="4" />
                    <circle cx="12" cy="12" r="0.6" fill="currentColor" />
                  </>
                ) : (
                  <>
                    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                    <path d="M14 3v5h5M9 13h6M9 17h4" />
                  </>
                )}
              </svg>
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-medium">{r.title.replace(/ is ready$/, "")}</p>
              <p className="truncate text-[12px] text-[#8F8D87]">{r.detail}</p>
            </div>
            <span className="text-[#9A9893]" aria-hidden>
              ›
            </span>
          </Link>
        ))}
      </div>
    </Card>
  );
}

/** 5. The account: invoices to pay and who to talk to. */
function Account({ data, base }: { data: PortalOverview; base: string }) {
  // Unpaid invoices, most urgent first: overdue, due today, due in 2 days, then upcoming.
  const ORDER = { overdue: 0, due: 1, soon: 2, upcoming: 3, done: 4 } as const;
  const open = data.invoices
    .map((i) => ({ i, ...invoiceStage(i) }))
    .filter((x) => x.stage !== "done")
    .sort((a, b) => ORDER[a.stage] - ORDER[b.stage] || (a.i.dueDate ?? "").localeCompare(b.i.dueDate ?? ""));
  const heading = open.some((x) => x.stage === "due" || x.stage === "overdue") ? "To pay" : open.some((x) => x.stage === "soon") ? "Due soon" : "Upcoming";
  const team: PortalPerson[] = data.team.slice(0, 2);
  return (
    <div className="flex flex-col gap-4">
      {open.length > 0 && (
        <Card>
          <h2 className="text-lg font-semibold tracking-[-0.02em]">{heading}</h2>
          <div className="mt-3 space-y-2.5">
            {open.slice(0, 3).map(({ i, stage, days }) => {
              const pill = invoicePill(stage, days);
              const pay = stage === "due" || stage === "overdue";
              return (
                <Link key={i.token} href={`${base}/invoices/${i.token}`} className={`flex items-center gap-3 rounded-2xl border px-4 py-3 ${stage === "overdue" ? "border-[#F5C9C0] bg-[#FDF3F1]" : "border-[#ECEAE4]"}`}>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-[18px] font-semibold tracking-[-0.02em]">
                      <Odometer value={money(i.total, i.currency)} />
                      {pill && <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold tracking-normal ${pill.tone}`}>{pill.label}</span>}
                    </p>
                    <p className="truncate text-[12px] text-[#8F8D87]">
                      {i.number} · {i.dueDate ? `Due ${dayShort(i.dueDate)}` : "Due"}
                    </p>
                  </div>
                  <span className={`flex h-9 items-center rounded-full px-4 text-[13px] font-medium ${pay ? "bg-[#111111] text-white" : "border border-[#ECEAE4] text-[#111111]"}`}>{pay ? "Pay" : "View"}</span>
                </Link>
              );
            })}
          </div>
        </Card>
      )}
      {team.length > 0 && (
        <Card>
          <h2 className="text-lg font-semibold tracking-[-0.02em]">Your team</h2>
          <div className="mt-3 space-y-3">
            {team.map((p) => (
              <div key={p.name} className="flex items-center gap-3">
                {p.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.avatar} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover" />
                ) : (
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[color:var(--g-eef6e2)] text-sm font-semibold text-[color:var(--g-3b6212)]">
                    {p.name
                      .split(" ")
                      .map((x) => x[0])
                      .slice(0, 2)
                      .join("")}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold">{p.name}</p>
                  <p className="truncate text-[12px] text-[#8F8D87]">{p.title || "Account manager"}</p>
                </div>
                {p.email && (
                  <a href={`mailto:${p.email}`} className="flex h-9 items-center rounded-full border border-[#ECEAE4] px-3.5 text-[13px] font-medium hover:bg-[#F7F6F3]">
                    Email
                  </a>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}
      {!open.length && !team.length && (
        <Card>
          <h2 className="text-lg font-semibold tracking-[-0.02em]">Invoices</h2>
          <p className="mt-1 text-[13px] text-[#6B6A65]">Nothing to pay right now.</p>
          <Link href={`${base}/invoices`} className="mt-3 inline-block text-[13px] font-medium text-[color:var(--g-3b6212)]">
            See all invoices →
          </Link>
        </Card>
      )}
    </div>
  );
}

/** Phone shortcuts: the client's services and Invoices as icon tiles, three to a row. */
function Shortcuts({ data, base }: { data: PortalOverview; base: string }) {
  const have = new Set(availableSections(data).map((s) => s.key));
  const items = SECTIONS.filter((s) => [...SERVICE_KEYS, "invoices"].includes(s.key) && (s.key === "invoices" || have.has(s.key)));
  return (
    <div className="grid grid-cols-3 gap-3">
      {items.map((s) => {
        const waiting = waitingFor(data, s.key);
        // A payment due (from two days before its due date) or overdue puts a red dot on Invoices.
        const paymentDue = s.key === "invoices" && data.invoices.some((i) => ["soon", "due", "overdue"].includes(invoiceStage(i).stage));
        return (
          <Link
            key={s.key}
            href={`${base}${s.path}`}
            style={{ backgroundColor: (TILE[s.key] ?? TILE.invoices).tint }}
            className="relative flex flex-col items-center gap-2.5 rounded-[22px] px-2 py-4 text-center active:opacity-80"
          >
            <TileIcon section={s.key} />
            <span className="text-[12px] font-medium leading-tight text-[#3A3A36]">{SHORT_LABEL[s.key] ?? s.label}</span>
            {waiting > 0 && <span className="absolute right-2.5 top-2.5 min-w-[18px] rounded-full bg-[color:var(--g-d4f26a)] px-1 text-center text-[10px] font-bold leading-[18px]">{waiting}</span>}
            {paymentDue && <span aria-label="Payment due" className="absolute right-3 top-3 h-2.5 w-2.5 rounded-full bg-rose-600 ring-2 ring-white" />}
          </Link>
        );
      })}
    </div>
  );
}

/** Each shortcut in its own colour, like the dashboard cards in Cream: a pale card and a coloured icon circle. */
const TILE: Record<string, { tint: string; circle: string; ink: string }> = {
  social: { tint: "var(--g-f2f8ea)", circle: "var(--g-e2efcf)", ink: "var(--g-3b6e1f)" },
  seo: { tint: "#EFF2FB", circle: "#DCE4F7", ink: "#2F4AA8" },
  email: { tint: "#FCF7E6", circle: "#F8EBC0", ink: "#8A5A00" },
  ads: { tint: "#FCF4F1", circle: "#F7E1D8", ink: "#B4471F" },
  website: { tint: "#F4F0FB", circle: "#E6DCF7", ink: "#5B3FA8" },
  invoices: { tint: "#FBF0F3", circle: "#F5D9E1", ink: "#A8324F" },
};

const TILE_PATHS: Record<string, string[]> = {
  social: ["M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z", "M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z", "M17.5 6.5h.01"],
  seo: ["M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13z", "m20 20-4.5-4.5"],
  email: ["M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z", "m3 7 9 6 9-6"],
  ads: ["M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z", "M15.5 8.5a5 5 0 0 1 0 7", "M18.5 5.5a9 9 0 0 1 0 13"],
  website: ["M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z", "M8 21h8", "M12 17v4", "m9 9-2 2 2 2", "m15 9 2 2-2 2"],
  invoices: ["M6 2h12v20l-3-2-3 2-3-2-3 2z", "M9 7h6", "M9 11h6", "M9 15h3"],
};

function TileIcon({ section }: { section: string }) {
  const tone = TILE[section] ?? TILE.invoices;
  return (
    <span className="flex h-12 w-12 items-center justify-center rounded-full" style={{ backgroundColor: tone.circle, color: tone.ink }}>
      <svg className="h-[22px] w-[22px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {(TILE_PATHS[section] ?? TILE_PATHS.invoices).map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    </span>
  );
}

const SHORT_LABEL: Partial<Record<string, string>> = { social: "Social Media", seo: "SEO & GEO", email: "Email & WhatsApp", ads: "Ads", website: "Website", invoices: "Invoices" };

