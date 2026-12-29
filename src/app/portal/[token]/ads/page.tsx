"use client";

import { Suspense, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Totals } from "@/lib/ads/types";
import { money, usePortal } from "../portalData";
import { thisMonth, useAds, type PortalAdReport, type PortalAds } from "../useAds";
import Odometer from "../Odometer";
import { Card, Columns, Empty, Head, Kpi, ListCard, MonthStepper, Placeholder, SectionHeader, TabBody, compactNum, exact, monthName, shiftMonth } from "../ui";
import AdReport from "./AdReport";

type Tab = "campaigns" | "analytics" | "reports";
const TABS: { key: Tab; label: string }[] = [
  { key: "campaigns", label: "Campaigns" },
  { key: "analytics", label: "Analytics" },
  { key: "reports", label: "Reports" },
];
const OBJECTIVE: Record<string, string> = { brand_awareness: "Brand awareness", lead_generation: "Lead generation", messaging: "Messaging", website_traffic: "Website traffic" };
const PLATFORM: Record<string, string> = { meta: "Meta", google: "Google", tiktok: "TikTok", linkedin: "LinkedIn", snapchat: "Snapchat", youtube: "YouTube", chatgpt: "ChatGPT", x: "X" };
const day = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");
type SparkKey = keyof Totals | "cpr";
const pick = (t: Totals | null | undefined, k: SparkKey) => (!t ? null : k === "cpr" ? (t.leads ? t.spend / t.leads : null) : (t[k] as number | null));

/** Six months of a figure from the saved monthly reports, ending at `month`. */
const series = (reports: PortalAdReport[], month: string, k: SparkKey, live?: Totals | null) =>
  Array.from({ length: 6 }, (_, i) => {
    const m = shiftMonth(month, i - 5);
    const saved = reports.find((r) => r.month === m)?.totals;
    return { month: m, v: pick(saved ?? (m === month ? live : null), k) };
  });

export default function PortalAdsPage() {
  return (
    <Suspense>
      <AdsSection />
    </Suspense>
  );
}

/** Performance Marketing: the campaigns running, Analytics, and the monthly Reports. */
function AdsSection() {
  const { token } = usePortal();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const asked = params.get("tab");
  const tab: Tab = asked === "analytics" || asked === "reports" ? asked : "campaigns";
  const [month, setMonth] = useState(thisMonth);
  const go = (t: Tab) => router.replace(t === "campaigns" ? pathname : `${pathname}?tab=${t}`, { scroll: false });
  const ads = useAds(token, month);

  return (
    <div className="w-full px-4 pb-4 md:px-6 md:pt-6 lg:px-8">
      <SectionHeader title="Performance Marketing" subtitle="Your campaigns, what they're delivering and your monthly reports." tabs={TABS} active={tab} onTab={go} />
      <TabBody id={tab}>
        {tab === "campaigns" && <Campaigns month={month} setMonth={setMonth} {...ads} />}
        {tab === "analytics" && <Analytics token={token} month={month} setMonth={setMonth} {...ads} />}
        {tab === "reports" && <Reports token={token} {...ads} />}
      </TabBody>
    </div>
  );
}

type AdsState = { data: PortalAds | null; error: string | null; loading: boolean };

function Campaigns({ month, setMonth, data, error, loading }: AdsState & { month: string; setMonth: (m: string) => void }) {
  return (
    <div className="space-y-4">
      <MonthStepper month={month} onChange={setMonth} max={thisMonth()} />
      {loading ? (
        <Placeholder cards={2} block={false} />
      ) : error ? (
        <Empty text={error} />
      ) : !data?.campaigns.length ? (
        <Empty text={`No campaigns ran in ${monthName(month)}.`} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.campaigns.map((c, i) => {
            const spent = c.totals?.spend ?? 0;
            const pct = c.budget ? Math.min(100, Math.round((spent / c.budget) * 100)) : 0;
            const res = c.objective === "messaging" ? c.totals?.messages : c.totals?.leads;
            const label = c.objective === "messaging" ? "Conversations" : "Leads";
            return (
              <div key={c.id} className="portal-rise" style={{ "--rise-delay": `${Math.floor(i / 2) * 90}ms` } as React.CSSProperties}>
                <Card className="h-full">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-[17px] font-semibold leading-snug tracking-[-0.01em]">{c.name}</h3>
                      <p className="mt-0.5 text-[13px] text-[#8F8D87]">
                        {[c.objective ? OBJECTIVE[c.objective] ?? c.objective : null, c.start_date ? `${day(c.start_date)}${c.end_date ? ` to ${day(c.end_date)}` : " onwards"}` : null].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap justify-end gap-1">
                      {c.platforms.map((p) => (
                        <span key={p} className="rounded-md bg-[#F4F3EF] px-2 py-0.5 text-[11px] font-semibold">{PLATFORM[p] ?? p}</span>
                      ))}
                    </div>
                  </div>
                  {c.budget > 0 && (
                    <div className="mt-5">
                      <div className="flex items-baseline justify-between text-[13px]">
                        <span className="text-[22px] font-semibold tracking-[-0.03em]">
                          <Odometer value={money(spent, c.currency)} />
                        </span>
                        <span className="text-[#8F8D87]">of {money(c.budget, c.currency)} this month</span>
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#EFEDE8]">
                        <div className="portal-grow h-full rounded-full bg-[#D4F26A]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )}
                  {c.totals ? (
                    <div className="mt-4 grid grid-cols-3 gap-2">
                      {[
                        [label, exact(res)],
                        ["Cost per result", res ? money(c.totals.spend / res, c.currency) : "–"],
                        ["Link clicks", compactNum(c.totals.clicks)],
                      ].map(([l, v]) => (
                        <div key={l} className="rounded-[16px] bg-[#F7F6F3] px-3 py-2.5">
                          <p className="truncate text-[17px] font-semibold tracking-[-0.02em]">{v}</p>
                          <p className="truncate text-[11px] text-[#6B6A65]">{l}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-4 text-[13px] text-[#8F8D87]">Results appear once the campaign starts running.</p>
                  )}
                </Card>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Analytics({ token, month, setMonth, data, error, loading }: AdsState & { token: string; month: string; setMonth: (m: string) => void }) {
  const before = useAds(token, shiftMonth(month, -1));
  const reports = data?.reports ?? [];
  const t = data?.totals;
  const p = before.data?.totals ?? reports.find((r) => r.month === shiftMonth(month, -1))?.totals ?? null;
  const currency = data?.campaigns[0]?.currency ?? "AED";
  const prev = monthName(shiftMonth(month, -1));
  const sp = (k: SparkKey) => series(reports, month, k, t).map((x) => x.v);
  return (
    <div className="space-y-4">
      <MonthStepper month={month} onChange={setMonth} max={thisMonth()} />
      {loading || before.loading ? (
        <Placeholder cards={8} />
      ) : error ? (
        <Empty text={error} />
      ) : !t ? (
        <Empty text="No figures for this month." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            {[
              <Kpi key="s" compact label="Amount spent" tone="blue" now={t.spend} before={p?.spend} shown={money(t.spend, currency)} prev={prev} spark={sp("spend")} />,
              <Kpi key="l" compact label="Leads" tone="purple" now={t.leads} before={p?.leads} prev={prev} spark={sp("leads")} />,
              <Kpi key="c" compact label="Cost per lead" tone="teal" now={t.leads ? t.spend / t.leads : null} before={p && p.leads ? p.spend / p.leads : null} shown={t.leads ? money(t.spend / t.leads, currency) : "–"} prev={prev} lowerIsBetter spark={sp("cpr")} />,
              <Kpi key="k" compact label="Link clicks" tone="amber" now={t.clicks} before={p?.clicks} prev={prev} spark={sp("clicks")} />,
              <Kpi key="i" compact label="Impressions" tone="blue" now={t.impressions} before={p?.impressions} prev={prev} spark={sp("impressions")} />,
              <Kpi key="m" compact label="Conversations" tone="purple" now={t.messages} before={p?.messages} prev={prev} spark={sp("messages")} />,
              <Kpi key="r" compact label="Click rate" tone="teal" now={t.impressions ? (t.clicks / t.impressions) * 100 : null} before={p && p.impressions ? (p.clicks / p.impressions) * 100 : null} shown={t.impressions ? `${exact((t.clicks / t.impressions) * 100, 2)}%` : "–"} prev={prev} />,
              <Kpi key="p" compact label="Cost per click" tone="amber" now={t.clicks ? t.spend / t.clicks : null} before={p && p.clicks ? p.spend / p.clicks : null} shown={t.clicks ? money(t.spend / t.clicks, currency) : "–"} prev={prev} lowerIsBetter />,
            ].map((k, i) => (
              <div key={i} className="portal-rise" style={{ "--rise-delay": `${Math.floor(i / 4) * 90}ms` } as React.CSSProperties}>
                {k}
              </div>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Columns points={series(reports, month, "spend", t)} month={month} title="Amount spent" sub="The last six months" />
            <Columns points={series(reports, month, "leads", t)} month={month} title="Leads" sub="The last six months" />
          </div>
          {data!.campaigns.some((c) => c.totals) && (
            <Card>
              <Head kicker="This month" title="Spend by campaign" />
              <div className="space-y-3">
                {[...data!.campaigns]
                  .filter((c) => c.totals)
                  .sort((a, b) => b.totals!.spend - a.totals!.spend)
                  .map((c) => {
                    const share = t.spend ? (c.totals!.spend / t.spend) * 100 : 0;
                    return (
                      <div key={c.id}>
                        <div className="flex justify-between gap-3 text-[13px]">
                          <span className="truncate font-medium">{c.name}</span>
                          <span className="shrink-0 text-[#6B6A65]">
                            {money(c.totals!.spend, c.currency)} · {Math.round(share)}%
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#EFEDE8]">
                          <div className="portal-grow h-full rounded-full bg-[#1F1F1C]" style={{ width: `${share}%` }} />
                        </div>
                      </div>
                    );
                  })}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function Reports({ token, data, error, loading }: AdsState & { token: string }) {
  const [open, setOpen] = useState<string | null>(null);
  if (loading) return <Placeholder cards={4} />;
  if (error) return <Empty text={error} />;
  const reports = data?.reports ?? [];
  if (!reports.length) return <Empty text="Your monthly reports will appear here." />;
  if (open) return <AdReport token={token} month={open} spark={(k) => series(reports, open, k).map((x) => x.v)} onBack={() => setOpen(null)} />;
  const currency = data?.campaigns[0]?.currency ?? "AED";
  return (
    <div className="space-y-4">
      {reports.map((r, i) => {
        const t = r.totals;
        const p = r.previous ?? reports.find((x) => x.month === shiftMonth(r.month, -1))?.totals ?? null;
        const prev = monthName(shiftMonth(r.month, -1), false);
        return (
          <ListCard key={r.month} index={i} title={`${monthName(r.month)} Report`} latest={i === 0} onOpen={() => setOpen(r.month)}>
            {t && (
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                <Kpi compact label="Amount spent" tone="blue" now={t.spend} before={p?.spend} shown={money(t.spend, currency)} prev={prev} spark={series(reports, r.month, "spend").map((x) => x.v)} />
                <Kpi compact label="Leads" tone="purple" now={t.leads} before={p?.leads} prev={prev} spark={series(reports, r.month, "leads").map((x) => x.v)} />
                <Kpi compact label="Cost per lead" tone="teal" now={t.leads ? t.spend / t.leads : null} before={p && p.leads ? p.spend / p.leads : null} shown={t.leads ? money(t.spend / t.leads, currency) : "–"} prev={prev} lowerIsBetter spark={series(reports, r.month, "cpr").map((x) => x.v)} />
                <Kpi compact label="Link clicks" tone="amber" now={t.clicks} before={p?.clicks} prev={prev} spark={series(reports, r.month, "clicks").map((x) => x.v)} />
              </div>
            )}
          </ListCard>
        );
      })}
    </div>
  );
}
