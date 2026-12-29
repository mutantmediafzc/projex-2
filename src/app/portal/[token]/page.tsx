"use client";

import Link from "next/link";
import { availableSections, money, usePortal, waitingFor } from "./portalData";
import { SectionIcon } from "./icons";
import { thisMonth, useAds } from "./useAds";

const SERVICE_LABEL = { social: "Social Media", seo: "SEO & GEO", email: "Email & WhatsApp" } as const;
const SERVICE_PATH = { social: "/social", seo: "/seo", email: "/email" } as const;

/** Portal Home: what's waiting for the client, this month at a glance, and every section. */
export default function PortalHome() {
  const { token, data } = usePortal();
  const base = `/portal/${token}`;
  const month = thisMonth();
  const ads = useAds(token, month, Boolean(data?.ads.length));
  if (!data) return null;

  const waiting = waitingFor(data, "home");
  const due = data.invoices.filter((i) => i.type === "invoice" && (i.status === "active" || i.status === "overdue"));
  const dueTotal = due.reduce((sum, i) => sum + i.total, 0);
  const t = ads.data?.totals;
  const currency = ads.data?.campaigns[0]?.currency ?? "AED";
  const monthName = new Date(`${month}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long" });

  return (
    <div className="w-full space-y-5 px-4 py-4 md:px-6 lg:px-8">
      {/* Approvals */}
      <section className="rounded-3xl bg-[#0E2338] p-5 text-white md:p-7">
        <p className="text-sm text-white/70">Welcome, {data.company.name}</p>
        <h2 className="mt-1 text-2xl font-semibold leading-tight md:text-3xl">
          {waiting > 0 ? `${waiting} ${waiting === 1 ? "item needs" : "items need"} your approval` : "You're all caught up"}
        </h2>
        {waiting > 0 && (
          <div className="mt-4 space-y-2">
            {data.calendars
              .filter((c) => c.waiting > 0)
              .map((c) => (
                <Link key={c.id} href={`${base}${SERVICE_PATH[c.service]}?calendar=${c.id}`} className="flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-3 active:bg-white/20">
                  <SectionIcon section={c.service} className="h-5 w-5 shrink-0" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">
                    {SERVICE_LABEL[c.service]}
                    {data.calendars.filter((x) => x.service === c.service).length > 1 ? ` · ${c.name}` : ""}
                  </span>
                  <span className="rounded-full bg-[#22C1E1] px-2.5 py-0.5 text-xs font-bold text-[#0E2338]">{c.waiting}</span>
                  <span aria-hidden>›</span>
                </Link>
              ))}
          </div>
        )}
      </section>

      {/* This month */}
      {(data.ads.length > 0 || due.length > 0 || data.websites.length > 0) && (
        <section>
          <h3 className="mb-2 px-1 text-sm font-semibold text-slate-500">At a glance</h3>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {data.ads.length > 0 && (
              <>
                <Tile href={`${base}/ads`} label={`Ad spend, ${monthName}`} value={t ? money(t.spend, currency) : ads.loading ? "…" : "–"} />
                <Tile href={`${base}/ads`} label={`Leads, ${monthName}`} value={t ? t.leads.toLocaleString("en-GB") : ads.loading ? "…" : "–"} sub={t && t.leads ? `${money(t.spend / t.leads, currency)} per lead` : undefined} />
              </>
            )}
            {due.length > 0 && <Tile href={`${base}/invoices`} label="Invoices to pay" value={money(dueTotal, due[0].currency)} sub={`${due.length} ${due.length === 1 ? "invoice" : "invoices"}`} tone={due.some((i) => i.status === "overdue") ? "warn" : undefined} />}
            {data.websites.slice(0, 2).map((w) => (
              <Tile key={w.id} href={`${base}/website`} label={w.name} value={w.total ? `${Math.round((w.done / w.total) * 100)}%` : "Starting"} sub="Website progress" />
            ))}
          </div>
        </section>
      )}

      {/* Sections */}
      <section>
        <h3 className="mb-2 px-1 text-sm font-semibold text-slate-500">Everything we do for you</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {availableSections(data)
            .filter((s) => s.key !== "home")
            .map((s) => {
              const count = waitingFor(data, s.key);
              return (
                <Link key={s.key} href={`${base}${s.path}`} className="relative flex flex-col gap-3 rounded-[28px] bg-[#F3F6F9] p-4 active:scale-[0.98] md:p-5">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-[#0E2338]">
                    <SectionIcon section={s.key} className="h-5 w-5" />
                  </span>
                  <span className="text-sm font-semibold leading-tight">{s.label}</span>
                  {count > 0 && <span className="absolute right-4 top-4 rounded-full bg-[#22C1E1] px-2 py-0.5 text-[11px] font-bold text-[#0E2338]">{count}</span>}
                </Link>
              );
            })}
        </div>
      </section>
    </div>
  );
}

function Tile({ href, label, value, sub, tone }: { href: string; label: string; value: string; sub?: string; tone?: "warn" }) {
  return (
    <Link href={href} className="rounded-[28px] bg-[#F3F6F9] p-4 active:scale-[0.98] md:p-5">
      <p className="truncate text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1 truncate text-2xl font-extrabold tracking-[-0.02em] ${tone === "warn" ? "text-rose-600" : "text-slate-900"}`}>{value}</p>
      {sub && <p className="mt-0.5 truncate text-xs text-slate-500">{sub}</p>}
    </Link>
  );
}
