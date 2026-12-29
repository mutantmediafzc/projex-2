"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { PortalContentItem, PortalNotification, PortalStage } from "@/lib/portal";
import { availableSections, money, usePortal, type PortalOverview, type PortalSection } from "./portalData";
import { SectionIcon } from "./icons";
import { thisMonth, useAds } from "./useAds";

const SERVICE_LABEL = { social: "Social Media", seo: "SEO & GEO", email: "Email & WhatsApp" } as const;
const STAGE_PILL: Record<PortalStage, { label: string; cls: string }> = {
  production: { label: "In production", cls: "bg-[#F1F0EC] text-[#55544F]" },
  waiting: { label: "Needs you", cls: "bg-[#EEF7D8] text-[#3B6212]" },
  scheduled: { label: "Scheduled", cls: "bg-[#E8EDFD] text-[#2F5BD3]" },
  live: { label: "Live", cls: "bg-[#E6F4DF] text-[#2F7D32]" },
};
// Chart inks: the live series in green over a lime wash, the plan as a dashed grey context line.
const LIVE = "#4F7F1E";
const PLAN = "#B8B5AD";

function prevMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
const monthShort = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-GB", { month: "short" });
const pct = (now: number, before: number) => (before ? Math.round(((now - before) / before) * 100) : null);

/** Portal Home, laid out like an overview dashboard: greeting, four headline cards, delivery chart, what's coming, this month's flow, activity. */
export default function PortalHome() {
  const { token, data } = usePortal();
  const base = `/portal/${token}`;
  const month = thisMonth();
  const hasAds = Boolean(data?.ads.length);
  const ads = useAds(token, month, hasAds);
  const adsBefore = useAds(token, prevMonth(month), hasAds);
  if (!data) return null;

  const sections = availableSections(data).map((s) => s.key);
  const approvals = data.notifications.filter((n) => n.kind === "approval");
  const due = data.invoices.filter((i) => i.type === "invoice" && (i.status === "active" || i.status === "overdue"));
  const dueTotal = due.reduce((sum, i) => sum + i.total, 0);
  const nextDue = due.map((i) => i.dueDate).filter(Boolean).sort()[0] ?? null;
  const c = data.content;
  const hasContent = sections.some((s) => s === "social" || s === "seo" || s === "email");
  const liveNow = c.months[11]?.live ?? 0;
  const liveBefore = c.months[10]?.live ?? 0;
  const plannedNow = c.months[11]?.planned ?? 0;
  const reportHref = data.notifications.find((n) => n.kind === "report")?.href ?? (sections.includes("seo") ? "/seo?tab=reports" : sections.includes("ads") ? "/ads" : "");
  const currency = ads.data?.campaigns[0]?.currency ?? "AED";

  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const kicker = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).replace(/^(\w+),? /, "$1 · ");

  // Headline cards: the first four that apply to this client.
  type Kpi = { key: string; label: string; tone: string; value: string; unit?: string; delta?: number | null; deltaSuffix?: string; sub: string; href: string; spark?: number[] };
  const kpis: Kpi[] = [];
  if (hasContent)
    kpis.push({ key: "live", label: "Live this month", tone: "text-[#2F4AA8]", value: String(liveNow), delta: pct(liveNow, liveBefore), sub: `of ${plannedNow} planned`, href: sections.includes("social") ? `${base}/social` : `${base}/${sections.find((s) => s === "seo" || s === "email")}`, spark: c.months.map((m) => m.live) });
  if (hasContent)
    kpis.push({ key: "approve", label: "Waiting for you", tone: "text-[#2F4AA8]", value: String(approvals.length), sub: approvals.length ? `${approvals.length === 1 ? "item" : "items"} to approve` : "Nothing to approve", href: approvals[0] ? `${base}${approvals[0].href}` : `${base}/social` });
  if (hasAds) {
    const t = ads.data?.totals;
    const b = adsBefore.data?.totals;
    kpis.push({ key: "spend", label: `Ad spend · ${monthShort(month)}`, tone: "text-[#6B3FB8]", value: t ? money(t.spend, currency) : "…", delta: t && b ? pct(t.spend, b.spend) : null, sub: t ? `${t.leads.toLocaleString("en-GB")} leads` : "Loading", href: `${base}/ads` });
    kpis.push({ key: "leads", label: `Cost per lead · ${monthShort(month)}`, tone: "text-[#1F6B6B]", value: t && t.leads ? money(t.spend / t.leads, currency) : t ? "–" : "…", delta: t && b && t.leads && b.leads ? pct(t.spend / t.leads, b.spend / b.leads) : null, sub: b && b.leads ? `${money(b.spend / b.leads, currency)} last month` : "vs last month", href: `${base}/ads` });
  }
  if (due.length || sections.includes("invoices"))
    kpis.push({ key: "due", label: "Invoices due", tone: due.some((i) => i.status === "overdue") ? "text-[#B3261E]" : "text-[#1F6B6B]", value: money(dueTotal, due[0]?.currency ?? "AED"), sub: nextDue ? `Next due ${new Date(`${nextDue}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : due.length ? `${due.length} to pay` : "All paid", href: `${base}/invoices` });
  for (const w of data.websites)
    kpis.push({ key: `web:${w.id}`, label: "Website progress", tone: "text-[#6B3FB8]", value: w.total ? `${Math.round((w.done / w.total) * 100)}%` : "Starting", sub: w.name, href: `${base}/website` });

  return (
    <div className="w-full space-y-4 px-4 pb-4 pt-1 md:space-y-5 md:px-6 md:pt-6 lg:px-8">
      {/* Greeting */}
      <section className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#8F8D87] md:text-xs">{kicker}</p>
          <h1 className="mt-1 hidden text-[40px] font-semibold leading-[1.05] tracking-[-0.04em] md:block">
            {greeting}, {data.company.name}
          </h1>
          <p className="mt-1.5 text-[15px] text-[#55544F] md:mt-2">
            {approvals.length || due.length ? (
              <>
                You have{" "}
                {approvals.length > 0 && (
                  <b className="font-semibold text-[#111111]">
                    {approvals.length} {approvals.length === 1 ? "item" : "items"}
                  </b>
                )}
                {approvals.length > 0 && " to approve"}
                {approvals.length > 0 && due.length > 0 && " and "}
                {due.length > 0 && (
                  <b className="font-semibold text-[#111111]">
                    {due.length} {due.length === 1 ? "invoice" : "invoices"}
                  </b>
                )}
                {due.length > 0 && " to pay"}.
              </>
            ) : (
              <>You&apos;re all caught up.</>
            )}
            {c.upcoming.length > 0 && (
              <>
                {" "}
                <b className="font-semibold text-[#111111]">{c.upcoming.filter((u) => u.stage === "scheduled").length} items</b> are booked in.
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          {approvals[0] && (
            <Link href={`${base}${approvals[0].href}`} className="flex h-11 items-center rounded-full bg-[#D4F26A] px-5 text-sm font-medium text-[#111111] hover:brightness-95">
              Review approvals
            </Link>
          )}
          {reportHref && (
            <Link href={`${base}${reportHref}`} className="flex h-11 items-center rounded-full border border-[#ECEAE4] bg-white px-5 text-sm font-medium hover:bg-[#F7F6F3]">
              View reports
            </Link>
          )}
        </div>
      </section>

      {/* Headline cards */}
      {kpis.length > 0 && (
        <section className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
          {kpis.slice(0, 4).map((k) => (
            <Link key={k.key} href={k.href} className="flex min-w-0 flex-col rounded-[24px] border border-[#ECEAE4] bg-white p-4 transition-shadow hover:shadow-[0_6px_24px_rgba(17,17,17,0.06)] md:p-6">
              <p className={`truncate text-[11px] font-semibold uppercase tracking-[0.14em] ${k.tone}`}>{k.label}</p>
              <div className="mt-3 flex items-baseline gap-2">
                <p className="truncate text-[28px] font-semibold leading-none tracking-[-0.035em] md:text-[38px]">{k.value}</p>
                {k.delta != null && (
                  <span className={`shrink-0 text-xs font-medium ${k.key === "leads" ? (k.delta <= 0 ? "text-[#2F7D32]" : "text-[#B3261E]") : k.delta >= 0 ? "text-[#2F7D32]" : "text-[#B3261E]"}`}>
                    {k.delta > 0 ? "+" : ""}
                    {k.delta}%
                  </span>
                )}
              </div>
              <div className="mt-auto flex items-end justify-between gap-3 pt-4">
                <p className="min-w-0 truncate text-[13px] text-[#6B6A65]">{k.sub}</p>
                {k.spark && k.spark.some((v) => v > 0) && <Spark values={k.spark} />}
              </div>
            </Link>
          ))}
        </section>
      )}

      {/* Delivery chart + what's coming */}
      {hasContent && (
        <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <DeliveryCard data={data} base={base} />
          <ComingUp items={c.upcoming} base={base} />
        </section>
      )}

      {/* This month's flow + activity */}
      <section className="grid gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
        {hasContent && <Flow stages={c.stages} base={base} sections={sections} />}
        <Activity notifications={data.notifications} recent={c.recent} base={base} />
      </section>
    </div>
  );
}

/** A tiny trend line for a headline card. */
function Spark({ values }: { values: number[] }) {
  const w = 96;
  const h = 32;
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 2 - (v / max) * (h - 4)] as const);
  const line = smooth(pts);
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0" aria-hidden>
      <path d={`${line} L ${w} ${h} L 0 ${h} Z`} fill="#EEF6E2" />
      <path d={line} fill="none" stroke={LIVE} strokeWidth={1.5} strokeLinecap="round" />
    </svg>
  );
}

/** A monotone cubic through the points (Fritsch-Carlson), so the curve never dips below zero or overshoots a month. */
function smooth(pts: readonly (readonly [number, number])[]) {
  const n = pts.length;
  if (!n) return "";
  if (n < 3) return pts.map((p, i) => `${i ? "L" : "M"} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  const dx = pts.slice(1).map((p, i) => p[0] - pts[i][0]);
  const slope = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / dx[i]);
  const m = pts.map((_, i) => (i === 0 ? slope[0] : i === n - 1 ? slope[n - 2] : slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / slope[i];
    const b = m[i + 1] / slope[i];
    const h = a * a + b * b;
    if (h > 9) {
      const t = 3 / Math.sqrt(h);
      m[i] = t * a * slope[i];
      m[i + 1] = t * b * slope[i];
    }
  }
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C ${(pts[i][0] + h).toFixed(1)} ${(pts[i][1] + m[i] * h).toFixed(1)}, ${(pts[i + 1][0] - h).toFixed(1)} ${(pts[i + 1][1] - m[i + 1] * h).toFixed(1)}, ${pts[i + 1][0].toFixed(1)} ${pts[i + 1][1].toFixed(1)}`;
  }
  return d;
}

/** Content delivered over 12 months: live against planned, with a tile per service underneath. */
function DeliveryCard({ data, base }: { data: PortalOverview; base: string }) {
  const c = data.content;
  const [hover, setHover] = useState<number | null>(null);
  const total = c.months.reduce((s, m) => s + m.live, 0);
  const firstHalf = c.months.slice(0, 6).reduce((s, m) => s + m.live, 0);
  const secondHalf = c.months.slice(6).reduce((s, m) => s + m.live, 0);
  const trend = pct(secondHalf, firstHalf);
  const best = c.months.reduce((b, m) => (m.live > b.live ? m : b), c.months[0]);
  const ahead = c.stages.scheduled;

  const W = 640;
  const H = 260;
  const padL = 34;
  const padB = 26;
  const max = Math.max(4, ...c.months.map((m) => Math.max(m.live, m.planned)));
  const step = Math.ceil(max / 4);
  const top = step * 4;
  const x = (i: number) => padL + 10 + (i / 11) * (W - padL - 34);
  const y = (v: number) => 8 + (1 - v / top) * (H - padB - 8);
  const livePts = c.months.map((m, i) => [x(i), y(m.live)] as const);
  const planPts = c.months.map((m, i) => [x(i), y(m.planned)] as const);
  const liveLine = smooth(livePts);

  const services = (["social", "seo", "email"] as const).filter((s) => data.calendars.some((cal) => cal.service === s));

  return (
    <article className="min-w-0 rounded-[24px] border border-[#ECEAE4] bg-white p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-[-0.02em]">Content delivered</h2>
          <p className="text-[13px] text-[#6B6A65]">Posts, articles and campaigns that went live, last 12 months</p>
        </div>
        <div className="flex items-center gap-4 text-[13px] text-[#3A3A36]">
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full" style={{ background: LIVE }} /> Live
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dashed" style={{ borderColor: PLAN }} /> Planned
          </span>
        </div>
      </div>

      <div className="mt-5 grid gap-6 md:grid-cols-[180px_minmax(0,1fr)]">
        <div className="flex flex-col">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">Live · 12 months</p>
          <p className="mt-1 text-[44px] font-semibold leading-none tracking-[-0.04em]">{total.toLocaleString("en-GB")}</p>
          {trend != null && (
            <span className={`mt-3 w-fit whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${trend >= 0 ? "bg-[#EEF7D8] text-[#3B6212]" : "bg-[#FDE8E4] text-[#B3261E]"}`}>
              {trend > 0 ? "+" : ""}
              {trend}% vs prior 6 months
            </span>
          )}
          <dl className="mt-auto hidden divide-y divide-[#F1F0EC] pt-6 text-[14px] md:block">
            <div className="flex justify-between py-2.5">
              <dt className="text-[#6B6A65]">Booked in</dt>
              <dd className="font-semibold">{ahead}</dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-[#6B6A65]">With you</dt>
              <dd className="font-semibold">{c.stages.waiting}</dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-[#6B6A65]">Best month</dt>
              <dd className="font-semibold">{best && best.live ? `${monthShort(best.month)} · ${best.live}` : "–"}</dd>
            </div>
          </dl>
        </div>

        <div className="relative min-w-0">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Live content per month: ${c.months.map((m) => `${monthShort(m.month)} ${m.live} of ${m.planned}`).join(", ")}`} onMouseLeave={() => setHover(null)}>
            <defs>
              <linearGradient id="portal-live" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#D4F26A" stopOpacity="0.55" />
                <stop offset="1" stopColor="#D4F26A" stopOpacity="0.04" />
              </linearGradient>
            </defs>
            {[0, 1, 2, 3, 4].map((g) => (
              <g key={g}>
                <line x1={padL} x2={W - 8} y1={y(g * step)} y2={y(g * step)} stroke="#EFEDE8" />
                <text x={padL - 8} y={y(g * step) + 4} textAnchor="end" fontSize="11" fill="#9A9893">
                  {g * step}
                </text>
              </g>
            ))}
            <path d={`${liveLine} L ${x(11)} ${y(0)} L ${x(0)} ${y(0)} Z`} fill="url(#portal-live)" />
            <path d={smooth(planPts)} fill="none" stroke={PLAN} strokeWidth={2} strokeDasharray="5 5" strokeLinecap="round" />
            <path d={liveLine} fill="none" stroke={LIVE} strokeWidth={2.5} strokeLinecap="round" />
            {c.months.map((m, i) => (
              <text key={m.month} x={x(i)} y={H - 6} textAnchor="middle" fontSize="11" fill="#9A9893" letterSpacing="0.06em">
                {monthShort(m.month).toUpperCase()}
              </text>
            ))}
            {hover != null && (
              <g>
                <line x1={x(hover)} x2={x(hover)} y1={8} y2={y(0)} stroke="#CFCCC5" />
                <circle cx={x(hover)} cy={y(c.months[hover].planned)} r={4} fill="#fff" stroke={PLAN} strokeWidth={2} />
                <circle cx={x(hover)} cy={y(c.months[hover].live)} r={5} fill="#fff" stroke={LIVE} strokeWidth={2.5} />
              </g>
            )}
            {c.months.map((m, i) => (
              <rect key={m.month} x={x(i) - (W - padL) / 24} y={0} width={(W - padL) / 12} height={H} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />
            ))}
          </svg>
          {hover != null && (
            <div
              className="pointer-events-none absolute top-2 z-10 min-w-[150px] -translate-x-1/2 rounded-xl border border-[#ECEAE4] bg-white px-3 py-2 text-[13px] shadow-[0_8px_24px_rgba(17,17,17,0.1)]"
              style={{ left: `${Math.min(85, Math.max(15, (x(hover) / W) * 100))}%` }}
            >
              <p className="font-semibold">{new Date(`${c.months[hover].month}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</p>
              <p className="mt-1 flex justify-between gap-4">
                <span className="text-[#6B6A65]">Live</span>
                <span className="font-semibold">{c.months[hover].live}</span>
              </p>
              <p className="flex justify-between gap-4">
                <span className="text-[#6B6A65]">Planned</span>
                <span className="font-semibold">{c.months[hover].planned}</span>
              </p>
            </div>
          )}
        </div>
      </div>

      {/* A tile per service; the last one dark, as the highlight */}
      <div className={`mt-5 grid grid-cols-2 gap-3 border-t border-[#F1F0EC] pt-5 ${services.length >= 3 ? "md:grid-cols-3" : ""}`}>
        {services.map((s, i) => {
          const v = c.services[s];
          const d = pct(v.live, v.lastLive);
          const dark = i === services.length - 1;
          const share = v.planned ? Math.round((v.live / v.planned) * 100) : 0;
          return (
            <Link key={s} href={`${base}/${s}`} className={`rounded-[18px] border p-4 ${dark ? "border-[#111111] bg-[#141413] text-white" : "border-[#ECEAE4] bg-white"}`}>
              <p className={`flex items-center gap-2 text-[13px] ${dark ? "text-white/80" : "text-[#3A3A36]"}`}>
                <span className={`h-2 w-2 rounded-sm ${dark ? "bg-[#D4F26A]" : s === "social" ? "bg-[#111111]" : s === "seo" ? "bg-[#9BBF5A]" : "bg-[#CFCCC5]"}`} />
                {SERVICE_LABEL[s]}
              </p>
              <p className="mt-2 flex items-baseline gap-1.5">
                <span className="text-2xl font-semibold tracking-[-0.03em]">
                  {v.live}
                  <span className={`text-sm font-normal ${dark ? "text-white/60" : "text-[#8F8D87]"}`}> / {v.planned}</span>
                </span>
                {d != null && <span className={`text-xs font-medium ${dark ? "text-[#D4F26A]" : d >= 0 ? "text-[#2F7D32]" : "text-[#B3261E]"}`}>{`${d > 0 ? "+" : ""}${d}%`}</span>}
              </p>
              <div className={`mt-3 h-1 overflow-hidden rounded-full ${dark ? "bg-white/15" : "bg-[#EFEDE8]"}`}>
                <div className={`h-full rounded-full ${dark ? "bg-[#D4F26A]" : "bg-[#111111]"}`} style={{ width: `${share}%` }} />
              </div>
              <p className={`mt-2 text-[11px] ${dark ? "text-white/60" : "text-[#8F8D87]"}`}>live this month</p>
            </Link>
          );
        })}
      </div>
    </article>
  );
}

/** The next items booked in or waiting for the client, like a day's schedule. */
function ComingUp({ items, base }: { items: PortalContentItem[]; base: string }) {
  const fmt = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  const limit = new Date();
  limit.setDate(limit.getDate() + 14);
  const fortnight = `${limit.getFullYear()}-${String(limit.getMonth() + 1).padStart(2, "0")}-${String(limit.getDate()).padStart(2, "0")}`;
  const soon = items.filter((i) => i.date <= fortnight).length;
  return (
    <article className="flex min-w-0 flex-col rounded-[24px] border border-[#ECEAE4] bg-white p-4 md:p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-[-0.02em]">Coming up</h2>
        <Link href={`${base}/social`} className="text-[13px] font-medium text-[#3B6212]">
          Calendar
        </Link>
      </div>
      <div className="mt-4 flex-1 space-y-2.5">
        {items.length === 0 && <p className="rounded-[18px] bg-[#F7F6F3] px-4 py-8 text-center text-[13px] text-[#8F8D87]">Nothing booked in yet</p>}
        {items.slice(0, 4).map((it) => (
          <Link
            key={it.id}
            href={`${base}${it.href}`}
            className={`block rounded-[18px] border px-4 py-3.5 transition-colors ${it.stage === "waiting" ? "border-[#E3F0B8] bg-[#F2F9DC]" : "border-[#ECEAE4] bg-white hover:bg-[#F7F6F3]"}`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12px] text-[#8F8D87]">
                {fmt(it.date)}
                {it.time ? ` · ${it.time}` : ""}
              </p>
              <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${STAGE_PILL[it.stage].cls}`}>{STAGE_PILL[it.stage].label}</span>
            </div>
            <p className="mt-1.5 line-clamp-2 text-[15px] font-semibold leading-snug">{it.title}</p>
            <p className="mt-1.5 flex items-center gap-1.5 text-[12px] text-[#6B6A65]">
              <SectionIcon section={it.service} className="h-3.5 w-3.5" />
              {SERVICE_LABEL[it.service]}
            </p>
          </Link>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-[#F1F0EC] pt-4 text-[13px]">
        <span className="text-[#6B6A65]">
          {soon} {soon === 1 ? "item" : "items"} in the next 14 days
        </span>
        {items.some((i) => i.stage === "waiting") && <span className="font-medium text-[#3B6212]">{items.filter((i) => i.stage === "waiting").length} need you</span>}
      </div>
    </article>
  );
}

/** This month's content by stage, as a funnel of bars. */
function Flow({ stages, base, sections }: { stages: Record<PortalStage, number>; base: string; sections: PortalSection[] }) {
  const total = stages.production + stages.waiting + stages.scheduled + stages.live;
  const rows: { label: string; value: number; last?: boolean }[] = [
    { label: "Planned", value: total },
    { label: "In production", value: stages.production },
    { label: "With you to approve", value: stages.waiting },
    { label: "Scheduled", value: stages.scheduled },
    { label: "Live", value: stages.live, last: true },
  ];
  const first = sections.find((s) => s === "social" || s === "seo" || s === "email") ?? "social";
  return (
    <article className="flex min-w-0 flex-col rounded-[24px] border border-[#ECEAE4] bg-white p-4 md:p-6">
      <h2 className="text-lg font-semibold tracking-[-0.02em]">This month&apos;s content</h2>
      <p className="text-[13px] text-[#6B6A65]">Where everything planned for {new Date().toLocaleDateString("en-GB", { month: "long" })} is now</p>
      <div className="mt-5 flex-1 space-y-3.5">
        {rows.map((r) => (
          <div key={r.label}>
            <div className="flex justify-between text-[14px]">
              <span>{r.label}</span>
              <span className="text-[12px] text-[#6B6A65]">{r.value}</span>
            </div>
            <div className="mt-1.5 h-6 overflow-hidden rounded-lg bg-[#F1F0EC]">
              <div
                className={`h-full rounded-lg ${r.last ? "bg-gradient-to-r from-[#D4F26A] to-[#A8C95A]" : "bg-gradient-to-b from-[#2A2A27] to-[#111111]"}`}
                style={{ width: `${total ? Math.max(r.value ? 4 : 0, (r.value / total) * 100) : 0}%` }}
              />
            </div>
          </div>
        ))}
      </div>
      <Link href={`${base}/${first}`} className="mt-6 flex h-11 items-center justify-center rounded-full bg-[#111111] text-sm font-medium text-white hover:opacity-90">
        Open calendar
      </Link>
    </article>
  );
}

type ActivityRow = { id: string; icon: "approval" | "invoice" | "report" | PortalContentItem["service"]; text: string; pill: string; pillCls: string; at: string; href: string; dateOnly: boolean };

function ago(iso: string, dateOnly: boolean) {
  const t = new Date(iso).getTime();
  const diff = Date.now() - t;
  if (dateOnly || diff < 0) {
    const days = Math.round((new Date(new Date().toDateString()).getTime() - new Date(new Date(iso).toDateString()).getTime()) / 86400000);
    if (days === 0) return "Today";
    if (days === 1) return "Yesterday";
    if (days > 1 && days < 7) return `${days} days ago`;
    return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  }
  const m = Math.round(diff / 60000);
  if (m < 60) return m <= 1 ? "Just now" : `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} ${h === 1 ? "hour" : "hours"} ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "Yesterday" : d < 7 ? `${d} days ago` : new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** Approvals, invoices, reports and what went live, newest first. */
function Activity({ notifications, recent, base }: { notifications: PortalNotification[]; recent: PortalContentItem[]; base: string }) {
  const rows = useMemo(() => {
    const out: ActivityRow[] = [];
    for (const n of notifications)
      out.push({
        id: n.id,
        icon: n.kind,
        text: n.title,
        pill: n.kind === "approval" ? "Approval" : n.kind === "invoice" ? "Invoice" : "Report",
        pillCls: n.kind === "approval" ? "bg-[#EEF7D8] text-[#3B6212]" : n.kind === "invoice" ? "bg-[#FDF0E3] text-[#B4600F]" : "bg-[#F3E8FB] text-[#7A3DB8]",
        at: n.at,
        href: n.href,
        dateOnly: n.kind === "invoice",
      });
    for (const r of recent)
      out.push({
        id: `live:${r.id}`,
        icon: r.service,
        text: `${r.service === "social" ? "Post" : r.service === "seo" ? "Article" : "Campaign"} went live: ${r.title}`,
        pill: "Live",
        pillCls: "bg-[#E8EDFD] text-[#2F5BD3]",
        at: `${r.date}T${r.time ?? "09:00"}:00`,
        href: r.href,
        dateOnly: !r.time,
      });
    const today = new Date().toISOString().slice(0, 10);
    return out.filter((r) => r.at.slice(0, 10) <= today || r.icon === "approval").sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
  }, [notifications, recent]);

  const iconBg: Record<ActivityRow["icon"], string> = {
    approval: "bg-[#EEF7D8] text-[#3B6212]",
    invoice: "bg-[#FDF0E3] text-[#B4600F]",
    report: "bg-[#F3E8FB] text-[#7A3DB8]",
    social: "bg-[#E8EDFD] text-[#2F5BD3]",
    seo: "bg-[#E8EDFD] text-[#2F5BD3]",
    email: "bg-[#E8EDFD] text-[#2F5BD3]",
  };

  return (
    <article className="min-w-0 rounded-[24px] border border-[#ECEAE4] bg-white p-4 md:p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-[-0.02em]">Activity</h2>
        <span className="text-[13px] text-[#9A9893]">Tap a row to open it</span>
      </div>
      {rows.length === 0 && <p className="mt-4 rounded-[18px] bg-[#F7F6F3] px-4 py-8 text-center text-[13px] text-[#8F8D87]">No activity yet</p>}
      <div className="mt-2 divide-y divide-[#F1F0EC]">
        {rows.map((r) => (
          <Link key={r.id} href={`${base}${r.href}`} className="flex items-center gap-4 py-4 hover:bg-[#FAFAF8] md:-mx-2 md:rounded-xl md:px-2">
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconBg[r.icon]}`}>
              {r.icon === "social" || r.icon === "seo" || r.icon === "email" ? <SectionIcon section={r.icon} className="h-[18px] w-[18px]" /> : <SectionIcon section={r.icon === "invoice" ? "invoices" : r.icon === "report" ? "seo" : "social"} className="h-[18px] w-[18px]" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-[14px] font-medium leading-snug md:truncate">{r.text}</p>
              <p className="mt-1.5 flex items-center gap-2">
                <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${r.pillCls}`}>{r.pill}</span>
                <span className="text-[11px] uppercase tracking-[0.08em] text-[#9A9893]">{ago(r.at, r.dateOnly)}</span>
              </p>
            </div>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#ECEAE4] text-[#6B6A65]" aria-hidden>
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m9 6 6 6-6 6" />
              </svg>
            </span>
          </Link>
        ))}
      </div>
    </article>
  );
}
