"use client";

import Link from "next/link";
import { availableSections, money, usePortal, waitingFor } from "./portalData";
import { SectionIcon } from "./icons";
import { thisMonth, useAds } from "./useAds";

// Column tints, after the pipeline board look: a pale panel, a coloured title, a soft pill and a dashed button.
const TONES = {
  blue: { panel: "border-[#E3E6F5] bg-[#F8F9FD]", text: "text-[#1F3A8A]", pill: "bg-[#E8EDFD] text-[#2F5BD3]", button: "border-[#B9C6F2] text-[#2F5BD3]" },
  lilac: { panel: "border-[#EFE3F5] bg-[#FBF8FD]", text: "text-[#5B2A86]", pill: "bg-[#F3E8FB] text-[#7A3DB8]", button: "border-[#D9C2EE] text-[#7A3DB8]" },
  yellow: { panel: "border-[#F2E7BF] bg-[#FCF7E6]", text: "text-[#6B4E00]", pill: "bg-[#FBEFD0] text-[#9A6A00]", button: "border-[#EBD68E] text-[#9A6A00]" },
  peach: { panel: "border-[#F5E1DC] bg-[#FDF8F6]", text: "text-[#8A2A1E]", pill: "bg-[#FDE8E4] text-[#C2412D]", button: "border-[#F0B9AE] text-[#C2412D]" },
  green: { panel: "border-[#DCEBD6] bg-[#F6FAF3]", text: "text-[#2F5D1E]", pill: "bg-[#E6F4DF] text-[#3B7A22]", button: "border-[#BFDDB0] text-[#3B7A22]" },
};

/** Portal Home: what's waiting for the client, this month at a glance, and every section. */
export default function PortalHome() {
  const { token, data } = usePortal();
  const base = `/portal/${token}`;
  const month = thisMonth();
  const ads = useAds(token, month, Boolean(data?.ads.length));
  if (!data) return null;

  const due = data.invoices.filter((i) => i.type === "invoice" && (i.status === "active" || i.status === "overdue"));
  const dueTotal = due.reduce((sum, i) => sum + i.total, 0);
  const t = ads.data?.totals;
  const currency = ads.data?.campaigns[0]?.currency ?? "AED";
  const approvals = data.notifications.filter((n) => n.kind === "approval");
  const pick = (path: string) => approvals.filter((n) => n.href.startsWith(path));
  const has = (k: string) => availableSections(data).some((x) => x.key === k);
  const columns = [
    has("social") && { key: "social", label: "Social Media", items: pick("/social"), unit: ["to approve", "to approve"], pill: "Approve", href: "/social", cta: "Open calendar", empty: "Nothing waiting", tone: TONES.blue },
    has("seo") && { key: "seo", label: "SEO & GEO", items: pick("/seo"), unit: ["to approve", "to approve"], pill: "Approve", href: "/seo", cta: "Open articles", empty: "Nothing waiting", tone: TONES.lilac },
    has("email") && { key: "email", label: "Email & WhatsApp", items: pick("/email"), unit: ["to approve", "to approve"], pill: "Approve", href: "/email", cta: "Open campaigns", empty: "Nothing waiting", tone: TONES.yellow },
    has("invoices") && { key: "invoices", label: "Invoices", items: data.notifications.filter((n) => n.kind === "invoice"), unit: ["to pay", "to pay"], pill: "Due", href: "/invoices", cta: "All invoices", empty: "All paid", total: dueTotal ? money(dueTotal, due[0]?.currency ?? "AED") : undefined, tone: TONES.peach },
    { key: "reports", label: "Reports", items: data.notifications.filter((n) => n.kind === "report"), unit: ["ready", "ready"], pill: "New", href: has("seo") ? "/seo?tab=reports" : has("ads") ? "/ads" : "", cta: "View reports", empty: "No new reports", tone: TONES.green },
  ].filter(Boolean) as { key: string; label: string; items: typeof approvals; unit: string[]; pill: string; href: string; cta: string; empty: string; total?: string; tone: (typeof TONES)["blue"] }[];
  const monthName = new Date(`${month}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long" });

  return (
    <div className="w-full space-y-5 px-4 py-4 md:px-6 lg:px-8">
      {/* Board: what's waiting, laid out as columns (scroll sideways on phones) */}
      <section className="-mx-4 overflow-x-auto px-4 pb-1 md:-mx-6 md:px-6 lg:-mx-8 lg:px-8">
        <div className="flex gap-3 md:gap-4">
          {columns.map((col) => (
            <div key={col.key} className={`flex w-[82%] shrink-0 flex-col rounded-[22px] border border-dashed p-3 sm:w-[300px] md:w-auto md:min-w-[200px] md:flex-1 ${col.tone.panel}`}>
              <div className="flex items-start justify-between px-2 pb-3 pt-1">
                <div className="min-w-0">
                  <p className={`truncate text-[15px] font-semibold ${col.tone.text}`}>{col.label}</p>
                  <p className="text-[13px] text-[#8F8D87]">
                    {col.items.length} {col.items.length === 1 ? col.unit[0] : col.unit[1]}
                  </p>
                </div>
                {col.total && <p className="shrink-0 pl-2 text-sm font-semibold">{col.total}</p>}
              </div>
              <div className="space-y-2.5">
                {col.items.slice(0, 4).map((n) => (
                  <Link key={n.id} href={`${base}${n.href}`} className="block rounded-[18px] border border-[#ECEAE4] bg-white p-4 shadow-[0_1px_2px_rgba(17,17,17,0.04)] active:scale-[0.98]">
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 text-[14px] font-medium leading-snug">{n.title.replace(/^[^:]+ to approve: /, "").replace(/ to pay$/, "")}</p>
                      <span className={`shrink-0 rounded-md px-2 py-0.5 text-[12px] font-medium ${col.tone.pill}`}>{col.pill}</span>
                    </div>
                    <p className="mt-1 truncate text-[13px] text-[#8F8D87]">{n.detail}</p>
                  </Link>
                ))}
                {col.items.length === 0 && <p className="rounded-[18px] bg-white/70 px-4 py-6 text-center text-[13px] text-[#8F8D87]">{col.empty}</p>}
              </div>
              <Link href={`${base}${col.href}`} className={`mt-3 rounded-xl border border-dashed py-2 text-center text-[13px] font-medium ${col.tone.button}`}>
                {col.items.length > 4 ? `+ ${col.items.length - 4} more` : col.cta}
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* This month */}
      {(data.ads.length > 0 || due.length > 0 || data.websites.length > 0) && (
        <section>
          <h3 className="mb-2 px-1 text-[11px] font-medium uppercase tracking-[0.14em] text-[#8F8D87]">At a glance</h3>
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

      {/* Sections (phones only: the sidebar lists them on desktop) */}
      <section className="md:hidden">
        <h3 className="mb-2 px-1 text-[11px] font-medium uppercase tracking-[0.14em] text-[#8F8D87]">Everything we do for you</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {availableSections(data)
            .filter((s) => s.key !== "home")
            .map((s) => {
              const count = waitingFor(data, s.key);
              return (
                <Link key={s.key} href={`${base}${s.path}`} className="relative flex flex-col gap-3 rounded-[20px] border border-[#ECEAE4] bg-white p-4 active:scale-[0.98] md:p-5">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F4F3EF] text-[#111111]">
                    <SectionIcon section={s.key} className="h-5 w-5" />
                  </span>
                  <span className="text-sm font-semibold leading-tight">{s.label}</span>
                  {count > 0 && <span className="absolute right-4 top-4 rounded-full bg-[#A3D65C] px-2 py-0.5 text-[11px] font-bold text-[#111111]">{count}</span>}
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
    <Link href={href} className="rounded-[20px] border border-[#ECEAE4] bg-white p-4 active:scale-[0.98] md:p-5">
      <p className="truncate text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1 truncate text-[26px] font-semibold tracking-[-0.03em] ${tone === "warn" ? "text-rose-600" : "text-slate-900"}`}>{value}</p>
      {sub && <p className="mt-0.5 truncate text-xs text-slate-500">{sub}</p>}
    </Link>
  );
}
