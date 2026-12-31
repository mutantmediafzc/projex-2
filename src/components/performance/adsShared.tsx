"use client";

import { useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { money } from "@/lib/campaigns";
import { formatMoney } from "@/lib/money";
import TrendChart, { type TrendMetric } from "@/components/charts/TrendChart";
import type { AdRow, AdsetRow, DayRow, Totals } from "@/lib/ads/types";

/** Shared pieces for a campaign's Analytics and Report tabs. */

export async function adsApi<T>(path: string, init?: RequestInit): Promise<T> {
  const { data } = await supabaseClient.auth.getSession();
  const res = await fetch(path, {
    ...init,
    headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${data.session?.access_token ?? ""}`, ...(init?.body ? { "Content-Type": "application/json" } : {}) },
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error || `Cream answered ${res.status}.`);
  return body;
}

export const META_LOGO = (
  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
    <circle cx="12" cy="12" r="12" fill="#0866FF" />
    <path fill="#fff" d="M15.12 15.47l.53-3.47h-3.33V9.75c0-.95.47-1.87 1.96-1.87h1.51V4.93s-1.37-.24-2.69-.24c-2.74 0-4.53 1.66-4.53 4.67V12H5.53v3.47h3.04V24c.61.1 1.24.15 1.88.15s1.27-.05 1.88-.15v-8.53h2.79z" />
  </svg>
);
export const GOOGLE_ADS_LOGO = (
  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
    <path fill="#FBBC04" d="M3.3 16.6 9.6 5.7a3.6 3.6 0 0 1 6.2 3.6L9.5 20.2a3.6 3.6 0 1 1-6.2-3.6z" />
    <path fill="#4285F4" d="M20.7 16.6 14.4 5.7a3.6 3.6 0 0 0-6.2 3.6l6.3 10.9a3.6 3.6 0 0 0 6.2-3.6z" />
    <circle cx="6.4" cy="18.4" r="3.6" fill="#34A853" />
  </svg>
);
export const INSTAGRAM_LOGO = (
  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
    <defs>
      <radialGradient id="ads-ig" cx="30%" cy="107%" r="150%">
        <stop offset="0" stopColor="#fdf497" />
        <stop offset="0.05" stopColor="#fdf497" />
        <stop offset="0.45" stopColor="#fd5949" />
        <stop offset="0.6" stopColor="#d6249f" />
        <stop offset="0.9" stopColor="#285AEB" />
      </radialGradient>
    </defs>
    <rect width="24" height="24" rx="6" fill="url(#ads-ig)" />
    <rect x="5" y="5" width="14" height="14" rx="4" fill="none" stroke="#fff" strokeWidth="1.8" />
    <circle cx="12" cy="12" r="3.3" fill="none" stroke="#fff" strokeWidth="1.8" />
    <circle cx="16.3" cy="7.7" r="1.05" fill="#fff" />
  </svg>
);
/** Meta ads run on Facebook and Instagram, so Meta shows both logos. */
export const META_ADS_LOGOS = (
  <span className="flex shrink-0 items-center -space-x-1.5">
    <span className="rounded-full ring-2 ring-white">{META_LOGO}</span>
    <span className="rounded-md ring-2 ring-white">{INSTAGRAM_LOGO}</span>
  </span>
);
export const platformLogo = (platform: string) => (platform === "google" ? GOOGLE_ADS_LOGO : META_ADS_LOGOS);

export const compact = (v: number | null | undefined) => {
  if (v == null || Number.isNaN(v)) return "–";
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (Math.abs(v) >= 10_000) return `${(v / 1000).toFixed(1)}K`;
  return Math.round(v).toLocaleString("en-GB");
};
/** Money with pence/fils, in the same style as the rest of Cream (the dirham sign for AED). */
const moneyPrecise = (v: number, currency: string) => formatMoney(v, currency, 2);

/** Results are leads, except for messaging campaigns, where they are conversations started. */
export const resultKey = (objective: string | null | undefined): "leads" | "messages" => (objective === "messaging" ? "messages" : "leads");
export const resultLabel = (objective: string | null | undefined) => (objective === "messaging" ? "Conversations" : "Leads");

export type Kpi = { key: string; label: string; now: number | null; was: number | null; show: (v: number | null) => string; lowerIsBetter?: boolean; hint: string };

export function kpis(t: Totals, p: Totals | null, currency: string, objective: string | null | undefined): Kpi[] {
  const r = resultKey(objective);
  const ratio = (a: number, b: number) => (b ? a / b : null);
  const m = (v: number | null) => (v == null ? "–" : money(v, currency));
  const mp = (v: number | null) => (v == null ? "–" : moneyPrecise(v, currency));
  const pct = (v: number | null) => (v == null ? "–" : `${v.toFixed(2)}%`);
  return [
    { key: "spend", label: "Amount spent", now: t.spend, was: p?.spend ?? null, show: m, hint: "What the ad platforms charged in this period" },
    { key: "impressions", label: "Impressions", now: t.impressions, was: p?.impressions ?? null, show: compact, hint: "Times the ads were shown" },
    ...(t.reach != null ? [{ key: "reach", label: "Reach (Meta)", now: t.reach, was: p?.reach ?? null, show: compact, hint: "People who saw the Meta ads at least once" }] : []),
    { key: "clicks", label: "Link clicks", now: t.clicks, was: p?.clicks ?? null, show: compact, hint: "Clicks to the website, form or WhatsApp" },
    { key: "ctr", label: "CTR", now: ratio(t.clicks * 100, t.impressions), was: p ? ratio(p.clicks * 100, p.impressions) : null, show: pct, hint: "Link clicks per 100 impressions" },
    { key: "cpc", label: "Cost per click", now: ratio(t.spend, t.clicks), was: p ? ratio(p.spend, p.clicks) : null, show: mp, lowerIsBetter: true, hint: "Amount spent per link click" },
    { key: "results", label: resultLabel(objective), now: t[r], was: p ? p[r] : null, show: compact, hint: r === "messages" ? "Conversations started from the ads" : "Lead forms and website leads (Meta), conversions (Google Ads)" },
    { key: "cpr", label: `Cost per ${r === "messages" ? "conversation" : "lead"}`, now: ratio(t.spend, t[r]), was: p ? ratio(p.spend, p[r]) : null, show: mp, lowerIsBetter: true, hint: "Amount spent per result" },
  ];
}

export function Change({ now, was, lowerIsBetter }: { now: number | null; was: number | null; lowerIsBetter?: boolean }) {
  if (now == null || was == null || was === 0) return null;
  const change = ((now - was) / Math.abs(was)) * 100;
  if (!Number.isFinite(change) || Math.abs(change) < 0.05) return <span className="text-xs text-[#8F8D87]">0%</span>;
  const good = lowerIsBetter ? change < 0 : change > 0;
  return (
    <span className={`text-xs font-semibold ${good ? "text-[color:var(--g-8db33a)]" : "text-[#B3261E]"}`}>
      {change > 0 ? "↑" : "↓"} {Math.abs(change).toFixed(1)}%
    </span>
  );
}

export function KpiGrid({ items, prevLabel }: { items: Kpi[]; prevLabel: string }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map((k) => (
        <div key={k.key} className="rounded-[24px] border border-[#ECEAE4] bg-white px-5 py-4" title={k.hint}>
          <p className="text-[13px] font-medium text-[#55544F]">{k.label}</p>
          <p className="mt-2 text-[26px] font-semibold leading-none tracking-[-0.035em] tabular-nums text-[#111111]">{k.show(k.now)}</p>
          <p className="mt-2 flex items-center gap-1.5">
            <Change now={k.now} was={k.was} lowerIsBetter={k.lowerIsBetter} />
            {k.was != null && <span className="text-[11px] text-[#8F8D87]">vs {prevLabel}</span>}
          </p>
        </div>
      ))}
    </div>
  );
}

/** The ads ranked by spend, with their results. */
export function AdsTable({ ads, currency, objective, limit }: { ads: AdRow[]; currency: string; objective: string | null | undefined; limit?: number }) {
  const r = resultKey(objective);
  const list = limit ? ads.slice(0, limit) : ads;
  if (!list.length) return <p className="px-5 py-8 text-center text-sm text-slate-500">No ads delivered in this period.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
            <th className="px-5 py-3">Ad</th>
            <th className="px-3 py-3 text-right">Spent</th>
            <th className="px-3 py-3 text-right">Impressions</th>
            <th className="px-3 py-3 text-right">Clicks</th>
            <th className="px-3 py-3 text-right">CTR</th>
            <th className="px-3 py-3 text-right">{resultLabel(objective)}</th>
            <th className="px-5 py-3 text-right">Cost per result</th>
          </tr>
        </thead>
        <tbody>
          {list.map((ad) => (
            <tr key={`${ad.platform}-${ad.id}`} className="border-b border-slate-100 last:border-0">
              <td className="px-5 py-2.5">
                <span className="flex items-center gap-3">
                  <span className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100">
                    {ad.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={ad.image} alt="" className="h-full w-full object-cover" />
                    ) : (
                      platformLogo(ad.platform)
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block max-w-[22rem] truncate font-medium text-slate-900" title={ad.name}>
                      {ad.name || "Untitled ad"}
                    </span>
                    <span className="block max-w-[22rem] truncate text-xs text-slate-500">
                      {ad.platform === "google" ? "Google Ads" : "Meta Ads"}
                      {ad.adset ? ` · ${ad.adset}` : ""}
                    </span>
                  </span>
                </span>
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">{money(ad.spend, currency)}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{compact(ad.impressions)}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{compact(ad.clicks)}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{ad.impressions ? `${((ad.clicks / ad.impressions) * 100).toFixed(2)}%` : "–"}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{compact(ad[r])}</td>
              <td className="px-5 py-2.5 text-right tabular-nums">{ad[r] ? moneyPrecise(ad.spend / ad[r], currency) : "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Ad sets (Meta) and ad groups (Google Ads), ranked by spend. */
export function AdsetsTable({ rows, currency, objective }: { rows: AdsetRow[]; currency: string; objective: string | null | undefined }) {
  const r = resultKey(objective);
  if (!rows.length) return <p className="px-5 py-8 text-center text-sm text-slate-500">No ad sets delivered in this period.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
            <th className="px-5 py-3">Ad set</th>
            <th className="px-3 py-3 text-right">Spent</th>
            <th className="px-3 py-3 text-right">Impressions</th>
            <th className="px-3 py-3 text-right">Clicks</th>
            <th className="px-3 py-3 text-right">CTR</th>
            <th className="px-3 py-3 text-right">{resultLabel(objective)}</th>
            <th className="px-5 py-3 text-right">Cost per result</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.platform}-${row.id}`} className="border-b border-slate-100 last:border-0">
              <td className="px-5 py-2.5">
                <span className="flex items-center gap-3">
                  {platformLogo(row.platform)}
                  <span className="min-w-0">
                    <span className="block max-w-[24rem] truncate font-medium text-slate-900" title={row.name}>
                      {row.name || "Untitled ad set"}
                    </span>
                    <span className="block max-w-[24rem] truncate text-xs text-slate-500">
                      {row.platform === "google" ? "Ad group" : "Ad set"}
                      {row.campaign ? ` · ${row.campaign}` : ""}
                    </span>
                  </span>
                </span>
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">{money(row.spend, currency)}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{compact(row.impressions)}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{compact(row.clicks)}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{row.impressions ? `${((row.clicks / row.impressions) * 100).toFixed(2)}%` : "–"}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{compact(row[r])}</td>
              <td className="px-5 py-2.5 text-right tabular-nums">{row[r] ? moneyPrecise(row.spend / row[r], currency) : "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type MainKey = "spend" | "results" | "clicks" | "impressions";

/**
 * Search Console style: four metric tiles that switch their line on the chart (Amount spent, Leads,
 * Link clicks, Impressions), the chart, then reach, CTR, cost per click and cost per result.
 */
/** The portal's toggle-tile tones, in order: black, lime, grey, light grey; each line takes its tile's colour. */
const TILE_TONES = [
  { bg: "#141413", light: true, line: "#141413" },
  { bg: "var(--g-d4f26a)", light: false, line: "var(--g-8db33a)" },
  { bg: "#6B6A65", light: true, line: "#8F8D87" },
  { bg: "#D9D7D0", light: false, line: "#B8B5AD" },
];

export function AdsPerformance({ totals, prev, days, currency, objective, prevLabel }: { totals: Totals; prev: Totals | null; days: DayRow[]; currency: string; objective: string | null | undefined; prevLabel: string }) {
  const [active, setActive] = useState<MainKey[]>(["spend", "results"]);
  const r = resultKey(objective);
  const metrics: (TrendMetric<MainKey> & { now: number; was: number | null; lowerIsBetter?: boolean })[] = [
    { key: "spend", label: "Amount spent", color: TILE_TONES[0].line, format: (v, axis) => (axis ? compact(v) : money(v, currency)), now: totals.spend, was: prev?.spend ?? null },
    { key: "results", label: resultLabel(objective), color: TILE_TONES[1].line, format: (v) => compact(v), now: totals[r], was: prev ? prev[r] : null },
    { key: "clicks", label: "Link clicks", color: TILE_TONES[2].line, format: (v) => compact(v), now: totals.clicks, was: prev?.clicks ?? null },
    { key: "impressions", label: "Impressions", color: TILE_TONES[3].line, format: (v) => compact(v), now: totals.impressions, was: prev?.impressions ?? null },
  ];
  const rows = days.map((d) => ({ d: d.d, spend: d.spend, results: d[r], clicks: d.clicks, impressions: d.impressions }));
  const toggle = (key: MainKey) => setActive((list) => (list.includes(key) ? (list.length > 1 ? list.filter((k) => k !== key) : list) : [...list, key]));
  const secondary = kpis(totals, prev, currency, objective).filter((k) => ["reach", "ctr", "cpc", "cpr"].includes(k.key));

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-[24px] border border-[#ECEAE4] bg-white p-3 md:p-4">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {metrics.map((m, i) => {
            // The last box is always a plain white figure, not a chart line.
            const fixed = i === metrics.length - 1;
            const on = !fixed && active.includes(m.key);
            const tone = TILE_TONES[i];
            const light = on && tone.light;
            return (
              <button
                key={m.key}
                type="button"
                onClick={fixed ? undefined : () => toggle(m.key)}
                disabled={fixed}
                aria-pressed={fixed ? undefined : on}
                className={`rounded-[18px] px-4 py-3.5 text-left transition-colors ${light ? "text-white" : "text-[#111111]"} ${fixed ? "cursor-default border border-[#ECEAE4] bg-white" : on ? "" : "bg-[#F7F6F3] hover:bg-[#F1F0EC]"}`}
                style={on ? { background: tone.bg } : undefined}
              >
                <span className="flex items-center gap-2 text-[13px] font-medium">
                  {!fixed && (
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded-[5px] border-2 text-[10px] leading-none ${on ? (light ? "border-white bg-white" : "border-[#111111] bg-[#111111]") : "border-[#B8B5AD]"}`}
                      style={on ? { color: light ? tone.bg : "#FFFFFF" } : undefined}
                    >
                      {on ? "✓" : ""}
                    </span>
                  )}
                  {m.label}
                </span>
                <span className="mt-2 block text-[28px] font-semibold leading-none tracking-[-0.035em] tabular-nums">{m.format(m.now, false)}</span>
                <span className={`mt-2 block text-[12px] ${light ? "text-white/75" : on ? "text-[#3A3A36]" : "text-[#8F8D87]"}`}>
                  {m.was == null ? " " : m.was === m.now ? `Same as ${prevLabel}` : `${m.now > m.was ? "▲" : "▼"} ${m.format(Math.abs(m.now - m.was), false)} vs ${prevLabel}`}
                </span>
              </button>
            );
          })}
        </div>
        <div className="px-1 pb-1 pt-4 sm:px-2">
          <TrendChart rows={rows} metrics={metrics} active={active} empty="No spend in this period." />
        </div>
      </div>
      <KpiGrid items={secondary} prevLabel={prevLabel} />
    </div>
  );
}
