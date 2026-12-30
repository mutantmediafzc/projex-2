"use client";

import { useEffect, useState } from "react";
import { campaignStatus, type AdCampaign } from "@/lib/campaigns";
import { creativeStatusMeta, formatCreativeDate, isCreativeOverdue, specsText, type CreativeItem } from "@/lib/creatives";
import type { Totals } from "@/lib/ads/types";
import { adsApi, compact } from "@/components/performance/adsShared";
import { dubaiToday } from "@/components/PeriodPicker";
import { formatMoney } from "@/lib/money";

/** Pieces shared by a client's campaign list and a campaign's own page. */

export function one<T>(value: unknown): T | null {
  return ((Array.isArray(value) ? value[0] : value) as T | null) ?? null;
}

export function normaliseCampaign(row: Record<string, unknown>): AdCampaign {
  const project = one<Record<string, unknown>>(row.project);
  return {
    ...(row as unknown as AdCampaign),
    platform_budgets: (row.platform_budgets as AdCampaign["platform_budgets"]) ?? [],
    ad_links: (row.ad_links as AdCampaign["ad_links"]) ?? [],
    project: project ? { id: project.id as string, name: project.name as string, company: one(project.company) } : null,
  };
}

export function dateRange(campaign: AdCampaign) {
  if (!campaign.start_date) return "No dates set";
  const start = formatCreativeDate(campaign.start_date);
  return campaign.end_date ? `${start} to ${formatCreativeDate(campaign.end_date)}` : `From ${start}`;
}

/** The campaign's run so far: start date to today, or to the end date once it has ended. */
export function campaignSoFar(campaign: AdCampaign) {
  const today = dubaiToday();
  const from = campaign.start_date && campaign.start_date <= today ? campaign.start_date : today;
  const to = campaign.end_date && campaign.end_date < today ? campaign.end_date : today;
  return { from, to: to < from ? from : to };
}

/** Leads, reach and clicks for the campaign so far, for its row in the list. */
export function CampaignPreview({ campaign }: { campaign: AdCampaign }) {
  const linked = (campaign.ad_links ?? []).some((l) => l.campaigns.length);
  const started = Boolean(campaign.start_date && campaign.start_date <= dubaiToday());
  const [totals, setTotals] = useState<Totals | null | "error">(null);

  useEffect(() => {
    if (!linked || !started) return;
    let alive = true;
    const { from, to } = campaignSoFar(campaign);
    adsApi<{ totals: Totals }>(`/api/performance-marketing/campaigns/${campaign.id}/analytics?from=${from}&to=${to}&summary=1`).then(
      (r) => alive && setTotals(r.totals),
      () => alive && setTotals("error"),
    );
    return () => {
      alive = false;
    };
  }, [campaign, linked, started]);

  if (!linked) return <span className="whitespace-nowrap text-xs text-slate-400">Not linked to ads yet</span>;
  if (!started || totals === "error") return null;
  const currency = (campaign.ad_links ?? []).find((l) => l.currency)?.currency ?? "AED";
  // Total spend so far comes first, then results.
  const items: { label: string; value: number | null; money?: boolean }[] = [
    { label: "Spend", value: totals ? totals.spend : null, money: true },
    { label: campaign.objective === "messaging" ? "Conversations" : "Leads", value: totals ? (campaign.objective === "messaging" ? totals.messages : totals.leads) : null },
    { label: "Reach", value: totals ? totals.reach : null },
    { label: "Clicks", value: totals ? totals.clicks : null },
  ];
  return (
    <span className="flex items-center gap-5">
      {items.map((item) => (
        <span key={item.label} className="min-w-[3.5rem] text-right">
          <span className={`block text-base font-semibold tabular-nums text-slate-900 ${totals ? "" : "cream-shimmer h-5 w-12 rounded text-transparent"}`}>{totals ? (item.money ? formatMoney(item.value ?? 0, currency, 0) : compact(item.value)) : "0"}</span>
          <span className="block text-[11px] text-slate-500">{item.label}</span>
        </span>
      ))}
    </span>
  );
}

export const statusOf = campaignStatus;

/** A campaign's creative assets (ad creative requests), with a button to request another. */
export function CreativeList({ items, owners, onOpen }: { items: CreativeItem[]; owners: Record<string, string>; onOpen: (item: CreativeItem | null) => void }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-900">Creative assets ({items.length})</p>
        <button type="button" onClick={() => onOpen(null)} className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50">
          + Request a creative
        </button>
      </div>
      {items.length === 0 ? (
        <p className="rounded-lg bg-slate-50 px-3 py-3 text-sm text-slate-500">No creative assets requested yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {items.map((item) => {
            const status = creativeStatusMeta(item.status);
            const overdue = isCreativeOverdue(item);
            const specs = specsText(item.brief?.spec_items) || item.brief?.specs;
            return (
              <li key={item.key}>
                <button type="button" onClick={() => onOpen(item)} className="group flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-900 group-hover:text-brand-olive group-hover:underline">{item.title}</span>
                    <span className="block truncate text-xs text-slate-500">
                      {item.reference}
                      {specs ? ` · ${specs}` : ""}
                      {item.ownerId && owners[item.ownerId] ? ` · ${owners[item.ownerId]}` : ""}
                    </span>
                  </span>
                  <span className={`shrink-0 whitespace-nowrap text-xs ${overdue ? "font-semibold text-rose-600" : "text-slate-600"}`}>
                    Due {formatCreativeDate(item.date)}
                    {overdue ? " · overdue" : ""}
                  </span>
                  <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${status.pill}`}>{status.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
