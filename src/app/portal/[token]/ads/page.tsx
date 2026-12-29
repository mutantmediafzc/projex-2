"use client";

import { useState } from "react";
import { money, usePortal } from "../portalData";
import { thisMonth, useAds, type PortalAdReport } from "../useAds";
import Odometer from "../Odometer";

const OBJECTIVE: Record<string, string> = { brand_awareness: "Brand awareness", lead_generation: "Lead generation", messaging: "Messaging", website_traffic: "Website traffic" };
const PLATFORM: Record<string, string> = { meta: "Meta", google: "Google", tiktok: "TikTok", linkedin: "LinkedIn", snapchat: "Snapchat", youtube: "YouTube", chatgpt: "ChatGPT", x: "X" };

const shiftMonth = (month: string, delta: number) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const monthLabel = (month: string) => new Date(`${month}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
const num = (n: number) => n.toLocaleString("en-GB");
const day = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");

/** Performance Marketing: the month's spend and results, each campaign against its budget, and the monthly reports. */
export default function PortalAds() {
  const { token } = usePortal();
  const [month, setMonth] = useState(thisMonth);
  const { data, error, loading } = useAds(token, month);
  const t = data?.totals;
  const currency = data?.campaigns[0]?.currency ?? "AED";

  return (
    <div className="w-full space-y-5 px-4 py-4 md:px-6 lg:px-8">
      <div className="flex items-center justify-between rounded-full bg-[#F3F2EE] p-1.5">
        <button type="button" onClick={() => setMonth((m) => shiftMonth(m, -1))} aria-label="Previous month" className="flex h-10 w-10 items-center justify-center rounded-full text-lg text-slate-600 active:bg-slate-100">‹</button>
        <span className="text-sm font-semibold">{monthLabel(month)}</span>
        <button type="button" onClick={() => setMonth((m) => shiftMonth(m, 1))} disabled={month >= thisMonth()} aria-label="Next month" className="flex h-10 w-10 items-center justify-center rounded-full text-lg text-slate-600 active:bg-slate-100 disabled:opacity-30">›</button>
      </div>

      {error && <p className="rounded-[20px] border border-[#ECEAE4] bg-white p-5 text-sm text-rose-600">{error}</p>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Spend" value={t ? money(t.spend, currency) : null} loading={loading} />
        <Stat label="Leads" value={t ? num(t.leads) : null} loading={loading} />
        <Stat label="Cost per lead" value={t ? (t.leads ? money(t.spend / t.leads, currency) : "–") : null} loading={loading} />
        <Stat label="Clicks" value={t ? num(t.clicks) : null} loading={loading} />
        <Stat label="Impressions" value={t ? num(t.impressions) : null} loading={loading} />
        {t && t.messages > 0 && <Stat label="Messages" value={num(t.messages)} loading={false} />}
        {t && t.clicks > 0 && <Stat label="Cost per click" value={money(t.spend / t.clicks, currency)} loading={false} />}
        {t && t.impressions > 0 && <Stat label="Click rate" value={`${((t.clicks / t.impressions) * 100).toFixed(2)}%`} loading={false} />}
      </div>

      <section>
        <h3 className="mb-2 px-1 text-sm font-semibold text-slate-500">Campaigns</h3>
        {loading ? (
          <div className="h-32 animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />
        ) : data?.campaigns.length ? (
          <div className="space-y-3">
            {data.campaigns.map((c) => {
              const spent = c.totals?.spend ?? 0;
              const pct = c.budget ? Math.min(100, Math.round((spent / c.budget) * 100)) : 0;
              return (
                <article key={c.id} className="rounded-[20px] border border-[#ECEAE4] bg-white p-4 md:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h4 className="font-semibold leading-snug">{c.name}</h4>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {[c.objective ? OBJECTIVE[c.objective] ?? c.objective : null, c.start_date ? `${day(c.start_date)}${c.end_date ? ` to ${day(c.end_date)}` : " onwards"}` : null].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap justify-end gap-1">
                      {c.platforms.map((p) => (
                        <span key={p} className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-[#111111]">{PLATFORM[p] ?? p}</span>
                      ))}
                    </div>
                  </div>
                  {c.budget > 0 && (
                    <div className="mt-4">
                      <div className="flex justify-between text-xs text-slate-500">
                        <span>{money(spent, c.currency)} spent</span>
                        <span>{money(c.budget, c.currency)} monthly budget</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#EFEDE8]">
                        <div className="portal-grow h-full rounded-full bg-[#A3D65C]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )}
                  {c.totals ? (
                    <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                      <Mini label="Leads" value={num(c.totals.leads)} />
                      <Mini label="Per lead" value={c.totals.leads ? money(c.totals.spend / c.totals.leads, c.currency) : "–"} />
                      <Mini label="Clicks" value={num(c.totals.clicks)} />
                    </div>
                  ) : (
                    <p className="mt-3 text-xs text-slate-400">Results appear once the campaign starts running.</p>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <p className="rounded-[20px] border border-[#ECEAE4] bg-white p-6 text-center text-sm text-slate-500">No campaigns ran in {monthLabel(month)}.</p>
        )}
      </section>

      {(data?.reports.length ?? 0) > 0 && (
        <section>
          <h3 className="mb-2 px-1 text-sm font-semibold text-slate-500">Monthly reports</h3>
          <div className="space-y-3">
            {data!.reports.map((r) => (
              <Report key={r.month} report={r} currency={currency} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Stat({ label, value, loading }: { label: string; value: string | null; loading: boolean }) {
  return (
    <div className="rounded-[20px] border border-[#ECEAE4] bg-white p-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      {loading ? <span className="mt-2 block h-6 w-20 animate-pulse rounded bg-slate-100" /> : <p className="mt-1 truncate text-2xl font-semibold tracking-[-0.02em]">{value ? <Odometer value={value} /> : "–"}</p>}
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white px-2 py-2.5">
      <p className="truncate text-sm font-semibold">{value}</p>
      <p className="text-[11px] text-slate-500">{label}</p>
    </div>
  );
}

function Report({ report, currency }: { report: PortalAdReport; currency: string }) {
  const [open, setOpen] = useState(false);
  const t = report.totals;
  return (
    <article className="rounded-[20px] border border-[#ECEAE4] bg-white">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-3 p-4 text-left md:p-5">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{report.title || monthLabel(report.month)}</p>
          {t && <p className="mt-0.5 text-xs text-slate-500">{money(t.spend, currency)} spend · {num(t.leads)} leads</p>}
        </div>
        <span className={`text-slate-400 transition-transform ${open ? "rotate-90" : ""}`}>›</span>
      </button>
      {open && (
        <div className="space-y-4 border-t border-slate-100 px-4 pb-5 pt-4 text-sm leading-relaxed text-slate-700 md:px-5">
          {report.summary && (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Summary</p>
              <p className="whitespace-pre-line">{report.summary}</p>
            </div>
          )}
          {report.next_steps && (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Next steps</p>
              <p className="whitespace-pre-line">{report.next_steps}</p>
            </div>
          )}
          {!report.summary && !report.next_steps && <p className="text-slate-500">No written summary for this month.</p>}
        </div>
      )}
    </article>
  );
}
