"use client";

import { useEffect, useState } from "react";
import type { AdRow, AdsetRow, DayRow, Totals } from "@/lib/ads/types";
import { money } from "../portalData";
import { BackBar, Card, Empty, Head, Kpi, Placeholder, Stat, Table, compactNum, exact, monthName, shiftMonth } from "../ui";

type Campaign = { id: string; name: string; objective: string | null; currency: string; budget: number; totals: Totals };
export type AdReportFigures = {
  current: { totals: Totals; days: DayRow[]; ads: AdRow[]; adsets?: AdsetRow[]; platforms: { platform: string; totals: Totals }[] };
  previous: { totals: Totals };
  campaigns?: Campaign[];
} | null;
type FullReport = { month: string; title: string | null; summary: string | null; next_steps: string | null; saved_at: string | null; figures: AdReportFigures };

const PLATFORM: Record<string, string> = { meta: "Meta Ads", google: "Google Ads" };
const resultKey = (objective?: string | null): "leads" | "messages" => (objective === "messaging" ? "messages" : "leads");
const resultLabel = (objective?: string | null) => (objective === "messaging" ? "Conversations" : "Leads");
const rate = (a: number, b: number) => (b ? `${exact((a / b) * 100, 2)}%` : "–");

/** One saved Performance Marketing report, every section of the team's report in the portal design. */
export default function AdReport({ token, month, spark, onBack }: { token: string; month: string; spark: (key: keyof Totals | "cpr") => (number | null)[]; onBack: () => void }) {
  const [state, setState] = useState<{ month: string; report: FullReport | null; error: string | null } | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(`/api/portal/${encodeURIComponent(token)}/ads?report=${month}`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .then(({ ok, body }) => alive && setState({ month, report: ok ? (body as { report: FullReport }).report : null, error: ok ? null : ((body as { error?: string }).error ?? "Couldn't load this report.") }))
      .catch(() => alive && setState({ month, report: null, error: "Couldn't load this report." }));
    return () => {
      alive = false;
    };
  }, [token, month]);

  if (!state || state.month !== month) return <Placeholder cards={8} />;
  if (!state.report) return <Empty text={state.error ?? "Couldn't load this report."} />;
  const { report } = state;
  const f = report.figures;
  const campaigns = f?.campaigns ?? [];
  const objective = campaigns[0]?.objective ?? null;
  const currency = campaigns[0]?.currency ?? "AED";
  const r = resultKey(objective);
  const t = f?.current.totals;
  const p = f?.previous.totals ?? null;
  const prev = monthName(shiftMonth(month, -1));
  const label = resultLabel(objective);

  return (
    <div className="space-y-4">
      <BackBar label="All reports" onBack={onBack} />
      <Card className="bg-[#141413] text-white">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/60">Performance Marketing report</p>
        <h2 className="mt-1 text-[28px] font-semibold tracking-[-0.03em] md:text-[34px]">{monthName(month)}</h2>
        {t && (
          <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat dark value={money(t.spend, currency)} label="Spent" />
            <Stat dark value={exact(t[r])} label={label} />
            <Stat dark value={t[r] ? money(t.spend / t[r], currency) : "–"} label={`Cost per ${label === "Leads" ? "lead" : "conversation"}`} />
            <Stat dark value={exact(campaigns.length)} label={campaigns.length === 1 ? "Campaign" : "Campaigns"} />
          </div>
        )}
      </Card>

      {!t ? (
        <Empty text="No figures were saved for this month." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <Kpi label="Amount spent" tone="blue" now={t.spend} before={p?.spend} shown={money(t.spend, currency)} note={p ? `${money(p.spend, currency)} in ${prev}` : undefined} prev={prev} spark={spark("spend")} />
            <Kpi label={label} tone="purple" now={t[r]} before={p?.[r]} prev={prev} spark={spark(r)} />
            <Kpi label={`Cost per ${label === "Leads" ? "lead" : "conversation"}`} tone="teal" now={t[r] ? t.spend / t[r] : null} before={p && p[r] ? p.spend / p[r] : null} shown={t[r] ? money(t.spend / t[r], currency) : "–"} note={p && p[r] ? `${money(p.spend / p[r], currency)} in ${prev}` : undefined} prev={prev} lowerIsBetter spark={spark("cpr")} />
            <Kpi label="Link clicks" tone="amber" now={t.clicks} before={p?.clicks} prev={prev} spark={spark("clicks")} />
          </div>

          <Card>
            <Head kicker="This month" title="At a glance" sub={`Each figure against ${prev}`} />
            <Table
              head={["Figure", prev, monthName(month)]}
              align={["l", "r", "r"]}
              rows={[
                ["Amount spent", p ? money(p.spend, currency) : "–", money(t.spend, currency)],
                [label, exact(p?.[r]), exact(t[r])],
                [`Cost per ${label === "Leads" ? "lead" : "conversation"}`, p && p[r] ? money(p.spend / p[r], currency) : "–", t[r] ? money(t.spend / t[r], currency) : "–"],
                ["Impressions", exact(p?.impressions), exact(t.impressions)],
                ["Reach", exact(p?.reach), exact(t.reach)],
                ["Link clicks", exact(p?.clicks), exact(t.clicks)],
                ["Click rate", p ? rate(p.clicks, p.impressions) : "–", rate(t.clicks, t.impressions)],
                ["Cost per click", p && p.clicks ? money(p.spend / p.clicks, currency) : "–", t.clicks ? money(t.spend / t.clicks, currency) : "–"],
              ].map(([a, b, c]) => [a, <span key="b" className="text-[#8F8D87]">{b}</span>, <b key="c" className="font-semibold">{c}</b>])}
            />
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Daily days={f!.current.days} value={(d) => d.spend} title="Spend per day" format={(v) => money(v, currency)} />
            <Daily days={f!.current.days} value={(d) => d[r]} title={`${label} per day`} format={(v) => exact(v)} />
          </div>

          {campaigns.length > 0 && (
            <Card>
              <Head kicker="Campaigns" title="Campaigns this month" sub="Spend against each campaign's monthly budget" />
              <Table
                head={["Campaign", "Spent", "Budget", "Reach", "Clicks", label, "Cost per result"]}
                align={["l", "r", "r", "r", "r", "r", "r"]}
                rows={campaigns.map((c) => {
                  const res = c.totals[resultKey(c.objective)];
                  return [
                    <span key="n" className="font-medium">{c.name}</span>,
                    money(c.totals.spend, c.currency || currency),
                    <span key="b" className="text-[#8F8D87]">{c.budget ? money(c.budget, c.currency || currency) : "–"}</span>,
                    compactNum(c.totals.reach),
                    compactNum(c.totals.clicks),
                    exact(res),
                    res ? money(c.totals.spend / res, c.currency || currency) : "–",
                  ];
                })}
              />
            </Card>
          )}

          {f!.current.platforms.length > 0 && (
            <div className="grid gap-4 lg:grid-cols-2">
              {f!.current.platforms.map((pl, i) => (
                <Card key={`${pl.platform}-${i}`}>
                  <Head kicker="Platform" title={PLATFORM[pl.platform] ?? pl.platform} />
                  <div className="grid grid-cols-2 gap-3">
                    <Stat value={money(pl.totals.spend, currency)} label="Spent" />
                    <Stat value={exact(pl.totals[r])} label={label} />
                    <Stat value={pl.totals[r] ? money(pl.totals.spend / pl.totals[r], currency) : "–"} label="Cost per result" />
                    <Stat value={compactNum(pl.totals.clicks)} label="Link clicks" />
                  </div>
                </Card>
              ))}
            </div>
          )}

          {(f!.current.adsets?.length ?? 0) > 0 && (
            <Card>
              <Head kicker="Audiences" title="Ad sets" />
              <Table
                head={["Ad set", "Spent", "Impressions", "Clicks", label, "Cost per result"]}
                align={["l", "r", "r", "r", "r", "r"]}
                rows={[...f!.current.adsets!]
                  .sort((a, b) => b.spend - a.spend)
                  .map((a) => [<span key="n" className="font-medium">{a.name}</span>, money(a.spend, currency), compactNum(a.impressions), compactNum(a.clicks), exact(a[r]), a[r] ? money(a.spend / a[r], currency) : "–"])}
              />
            </Card>
          )}

          {f!.current.ads.length > 0 && (
            <Card>
              <Head kicker="Creative" title="Top ads" sub={`By ${label.toLowerCase()}, then spend`} />
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                {[...f!.current.ads]
                  .sort((a, b) => b[r] - a[r] || b.spend - a.spend)
                  .slice(0, 12)
                  .map((a) => (
                    <div key={a.id} className="overflow-hidden rounded-[18px] border border-[#ECEAE4] break-inside-avoid">
                      <div className="aspect-square bg-[#F4F3EF]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {a.image && <img src={a.image} alt="" className="h-full w-full object-cover" draggable={false} />}
                      </div>
                      <div className="p-3">
                        <p className="line-clamp-2 text-[13px] font-medium leading-snug">{a.name}</p>
                        <p className="mt-1.5 text-[12px] text-[#6B6A65]">
                          {exact(a[r])} {label.toLowerCase()} · {money(a.spend, currency)}
                        </p>
                        <p className="text-[12px] text-[#8F8D87]">{a[r] ? `${money(a.spend / a[r], currency)} each` : `${compactNum(a.clicks)} clicks`}</p>
                      </div>
                    </div>
                  ))}
              </div>
            </Card>
          )}
        </>
      )}

      {(report.summary || report.next_steps) && (
        <div className="grid gap-4 lg:grid-cols-2">
          {report.summary && (
            <Card>
              <Head kicker="From your team" title="Summary" />
              <p className="whitespace-pre-line text-[14px] leading-relaxed text-[#3A3A36]">{report.summary}</p>
            </Card>
          )}
          {report.next_steps && (
            <Card>
              <Head kicker="Coming up" title="Next steps" />
              <p className="whitespace-pre-line text-[14px] leading-relaxed text-[#3A3A36]">{report.next_steps}</p>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

/** One figure per day of the month as thin columns. */
function Daily({ days, value, title, format }: { days: DayRow[]; value: (d: DayRow) => number; title: string; format: (v: number) => string }) {
  const max = Math.max(...days.map(value), 1);
  const total = days.reduce((s, d) => s + value(d), 0);
  const best = days.reduce<DayRow | null>((b, d) => (!b || value(d) > value(b) ? d : b), null);
  const day = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return (
    <Card>
      <Head title={title} sub={best && value(best) > 0 ? `${format(total)} in total · best day ${day(best.d)}` : "Nothing this month"} />
      <div className="flex h-[160px] items-end gap-[3px]">
        {days.map((d, i) => (
          <div
            key={d.d}
            className={`portal-bar min-w-0 flex-1 rounded-t-[4px] ${best && d.d === best.d ? "bg-[color:var(--g-b5d86a)]" : "bg-[#DCDAD3]"}`}
            style={{ height: `${Math.max(value(d) ? 3 : 0, (value(d) / max) * 100)}%`, animationDelay: `${i * 15}ms` }}
            title={`${day(d.d)}: ${format(value(d))}`}
          />
        ))}
      </div>
      {days.length > 0 && (
        <div className="mt-2 flex justify-between text-[12px] text-[#8F8D87]">
          <span>{day(days[0].d)}</span>
          <span>{day(days[days.length - 1].d)}</span>
        </div>
      )}
    </Card>
  );
}
