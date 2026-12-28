"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import LoadingBlock from "@/components/LoadingBlock";
import { dubaiToday } from "@/components/PeriodPicker";
import { money, platformMeta, type AdCampaign } from "@/lib/campaigns";
import type {
  AdRow,
  AdsetRow,
  DayRow,
  LinkFigures,
  Totals,
} from "@/lib/ads/types";
import {
  AdsPerformance,
  AdsTable,
  AdsetsTable,
  adsApi,
  compact,
  platformLogo,
  resultKey,
  resultLabel,
} from "@/components/performance/adsShared";

type CampaignTotals = {
  id: string;
  name: string;
  objective: string | null;
  start_date: string | null;
  end_date: string | null;
  currency: string;
  budget: number;
  totals: Totals;
};
type ReportFigures = {
  month: string;
  from: string;
  to: string;
  current: {
    links: LinkFigures[];
    totals: Totals;
    days: DayRow[];
    ads: AdRow[];
    adsets?: AdsetRow[];
  };
  previous: { totals: Totals };
  campaigns?: CampaignTotals[];
} | null;
type Report = {
  month: string;
  title: string | null;
  figures: ReportFigures;
  summary: string;
  next_steps: string;
  saved_at: string | null;
};

export const adReportTitle = (clientName: string, month: string) =>
  `${clientName} · Performance Marketing · ${monthLabel(month)}`;
export const monthLabel = (month: string, short = false) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", {
    month: short ? "short" : "long",
    year: "numeric",
    timeZone: "UTC",
  });

/**
 * A client's monthly Performance Marketing report: every campaign that ran in the month together, from their
 * linked Meta and Google Ads campaigns. Figures are frozen once saved, with the team's summary and next steps.
 */
export default function ClientReport({
  projectId,
  clientName,
  campaigns,
  month,
}: {
  projectId: string;
  clientName: string;
  campaigns: AdCampaign[];
  month: string;
}) {
  const [report, setReport] = useState<Report | null>(null);
  const [live, setLive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"save" | "refresh" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [summary, setSummary] = useState("");
  const [nextSteps, setNextSteps] = useState("");
  const linked = campaigns.some((c) =>
    (c.ad_links ?? []).some((l) => l.campaigns.length),
  );
  // Results are conversations only when every campaign is a messaging one.
  const objective =
    campaigns.length && campaigns.every((c) => c.objective === "messaging")
      ? "messaging"
      : "lead_generation";
  const base = `/api/performance-marketing/projects/${projectId}/report`;

  useEffect(() => {
    if (!linked) return;
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- show the loading state while the month is fetched
    setLoading(true);
    setError(null);
    setNote(null);
    adsApi<{ report: Report; live: boolean }>(`${base}?month=${month}`)
      .then((r) => {
        if (!alive) return;
        setReport(r.report);
        setLive(r.live);
        setSummary(r.report.summary ?? "");
        setNextSteps(r.report.next_steps ?? "");
      })
      .catch(
        (e: unknown) =>
          alive &&
          setError(
            e instanceof Error ? e.message : "Couldn't load the report.",
          ),
      )
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [base, month, linked]);

  async function save(refresh: boolean) {
    setBusy(refresh ? "refresh" : "save");
    setError(null);
    try {
      const r = await adsApi<{ report: Report }>(base, {
        method: "PUT",
        body: JSON.stringify({
          month,
          summary,
          next_steps: nextSteps,
          refresh,
        }),
      });
      setReport(r.report);
      setLive(false);
      setNote(
        refresh
          ? "Figures updated and saved"
          : live
            ? "Report generated"
            : "Report saved",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the report.");
    } finally {
      setBusy(null);
    }
  }

  if (!linked)
    return (
      <p className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-sm text-slate-600">
        Link the campaigns to their Meta and Google Ads campaigns first: open a
        campaign, then its Analytics tab.
      </p>
    );

  const f = report?.figures;
  const currency =
    campaigns.flatMap((c) => c.ad_links ?? []).find((l) => l.currency)
      ?.currency ??
    campaigns[0]?.currency ??
    "AED";
  const r = resultKey(objective);
  const prevMonth = (() => {
    const [y, m] = month.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 2, 1));
    return monthLabel(
      `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`,
    );
  })();

  return (
    <div className="space-y-4">
      {error && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      )}

      {loading ? (
        <LoadingBlock
          className="h-[420px]"
          label={`Loading the ${monthLabel(month)} report`}
        />
      ) : report ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-semibold text-slate-900">
                {report.title || adReportTitle(clientName, month)}
              </h3>
              <p className="text-sm text-slate-500">
                {live
                  ? "Live figures, not generated yet. Generating saves this month's figures into the report."
                  : `Generated ${report.saved_at ? new Date(report.saved_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : ""}. Figures as they were when saved.`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {note && <span className="text-sm text-brand-olive">{note}</span>}
              {!live && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void save(true)}
                  className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                >
                  {busy === "refresh" ? "Updating…" : "Update figures"}
                </button>
              )}
              {live &&
              month >=
                dubaiToday().slice(0, 7) ? (
                <span className="text-sm text-slate-500">
                  This month is still running. Generate it once it has finished.
                </span>
              ) : (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void save(false)}
                  className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  {busy === "save"
                    ? live
                      ? "Generating…"
                      : "Saving…"
                    : live
                      ? "Generate report"
                      : "Save report"}
                </button>
              )}
            </div>
          </div>

          {f ? (
            <>
              <AdsPerformance
                totals={f.current.totals}
                prev={f.previous.totals}
                days={f.current.days}
                currency={currency}
                objective={objective}
                prevLabel={prevMonth}
              />
              {(f.campaigns?.length ?? 0) > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white">
                  <h4 className="border-b border-slate-200 px-5 py-3 font-semibold text-slate-900">
                    Campaigns this month
                  </h4>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
                          <th className="px-5 py-3">Campaign</th>
                          <th className="px-3 py-3 text-right">Spent</th>
                          <th className="px-3 py-3 text-right">Budget</th>
                          <th className="px-3 py-3 text-right">Reach</th>
                          <th className="px-3 py-3 text-right">Clicks</th>
                          <th className="px-3 py-3 text-right">
                            {resultLabel(objective)}
                          </th>
                          <th className="px-5 py-3 text-right">
                            Cost per result
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {f.campaigns!.map((c) => {
                          const res =
                            c.objective === "messaging"
                              ? c.totals.messages
                              : c.totals.leads;
                          return (
                            <tr
                              key={c.id}
                              className="border-b border-slate-100 last:border-0"
                            >
                              <td className="px-5 py-2.5">
                                <Link
                                  href={`/performance-marketing/${projectId}/campaigns/${c.id}?tab=analytics`}
                                  className="font-medium text-slate-900 hover:text-brand-olive hover:underline"
                                >
                                  {c.name}
                                </Link>
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums">
                                {money(c.totals.spend, currency)}
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">
                                {c.budget ? money(c.budget, c.currency) : "–"}
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums">
                                {compact(c.totals.reach)}
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums">
                                {compact(c.totals.clicks)}
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums">
                                {compact(res)}
                              </td>
                              <td className="px-5 py-2.5 text-right tabular-nums">
                                {res
                                  ? money(c.totals.spend / res, currency)
                                  : "–"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              <div className="grid gap-4 lg:grid-cols-2">
                {f.current.links
                  .filter((l) => l.figures)
                  .map((l) => {
                    const t = l.figures!.totals;
                    const ran = new Set((f.campaigns ?? []).map((c) => c.id));
                    const budget = campaigns
                      .filter((c) => ran.has(c.id))
                      .reduce(
                        (sum, c) =>
                          sum +
                          (Number(
                            c.platform_budgets.find(
                              (b) => b.platform === l.link.platform,
                            )?.amount,
                          ) || 0),
                        0,
                      );
                    return (
                      <div
                        key={`${l.link.platform}-${l.link.account_id}`}
                        className="rounded-2xl border border-slate-200 bg-white p-5"
                      >
                        <p className="flex items-center gap-2 font-semibold text-slate-900">
                          {platformLogo(l.link.platform)}{" "}
                          {platformMeta(l.link.platform).label}
                        </p>
                        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                          <div>
                            <dt className="text-xs text-slate-500">Spent</dt>
                            <dd className="font-semibold tabular-nums text-slate-900">
                              {money(t.spend, l.link.currency ?? currency)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-xs text-slate-500">Budget</dt>
                            <dd className="font-semibold tabular-nums text-slate-900">
                              {budget
                                ? money(
                                    budget,
                                    campaigns[0]?.currency ?? currency,
                                  )
                                : "–"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-xs text-slate-500">
                              {resultLabel(objective)}
                            </dt>
                            <dd className="font-semibold tabular-nums text-slate-900">
                              {compact(t[r])}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-xs text-slate-500">
                              Cost per result
                            </dt>
                            <dd className="font-semibold tabular-nums text-slate-900">
                              {t[r]
                                ? money(
                                    t.spend / t[r],
                                    l.link.currency ?? currency,
                                  )
                                : "–"}
                            </dd>
                          </div>
                        </dl>
                      </div>
                    );
                  })}
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white">
                <h4 className="border-b border-slate-200 px-5 py-3 font-semibold text-slate-900">
                  Ad sets
                </h4>
                <AdsetsTable
                  rows={f.current.adsets ?? []}
                  currency={currency}
                  objective={objective}
                />
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white">
                <h4 className="border-b border-slate-200 px-5 py-3 font-semibold text-slate-900">
                  Top ads
                </h4>
                <AdsTable
                  ads={f.current.ads}
                  currency={currency}
                  objective={objective}
                  limit={12}
                />
              </div>
            </>
          ) : (
            <p className="rounded-xl bg-slate-50 px-4 py-6 text-sm text-slate-500">
              No figures for this month.
            </p>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <label className="block rounded-2xl border border-slate-200 bg-white p-5">
              <span className="mb-2 block font-semibold text-slate-900">
                Summary
              </span>
              <textarea
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                rows={6}
                placeholder="What happened this month: what worked, what didn't, and why."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-olive"
              />
            </label>
            <label className="block rounded-2xl border border-slate-200 bg-white p-5">
              <span className="mb-2 block font-semibold text-slate-900">
                Next steps
              </span>
              <textarea
                value={nextSteps}
                onChange={(e) => setNextSteps(e.target.value)}
                rows={6}
                placeholder="What we change next month: budgets, audiences, new creatives."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-olive"
              />
            </label>
          </div>
        </div>
      ) : null}
    </div>
  );
}
