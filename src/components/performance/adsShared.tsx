"use client";

import { useEffect, useRef, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { money } from "@/lib/campaigns";
import { formatMoney } from "@/lib/money";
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
  if (!Number.isFinite(change) || Math.abs(change) < 0.05) return <span className="text-xs text-slate-500">0%</span>;
  const good = lowerIsBetter ? change < 0 : change > 0;
  return (
    <span className={`text-xs font-semibold ${good ? "text-emerald-700" : "text-rose-600"}`}>
      {change > 0 ? "↑" : "↓"} {Math.abs(change).toFixed(1)}%
    </span>
  );
}

export function KpiGrid({ items, prevLabel }: { items: Kpi[]; prevLabel: string }) {
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 sm:grid-cols-4">
      {items.map((k) => (
        <div key={k.key} className="bg-white px-4 py-3.5" title={k.hint}>
          <p className="text-xs font-medium text-slate-500">{k.label}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{k.show(k.now)}</p>
          <p className="mt-0.5 flex items-center gap-1.5">
            <Change now={k.now} was={k.was} lowerIsBetter={k.lowerIsBetter} />
            {k.was != null && <span className="text-[11px] text-slate-400">vs {prevLabel}</span>}
          </p>
        </div>
      ))}
    </div>
  );
}

/** Daily spend (bars) and results (line) on their own scales. */
export function SpendChart({ days, objective, currency }: { days: DayRow[]; objective: string | null | undefined; currency: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(320, entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const r = resultKey(objective);
  if (!days.length) return <p className="rounded-xl bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">No spend in this period.</p>;
  const H = 240;
  const pad = { t: 14, r: 44, b: 28, l: 56 };
  const w = width - pad.l - pad.r;
  const h = H - pad.t - pad.b;
  const maxSpend = Math.max(...days.map((d) => d.spend), 1);
  const maxRes = Math.max(...days.map((d) => d[r]), 1);
  const step = w / days.length;
  const barW = Math.min(36, Math.max(2, step * 0.64));
  const x = (i: number) => pad.l + i * step + step / 2;
  const ys = (v: number) => pad.t + h - (v / maxSpend) * h;
  const yr = (v: number) => pad.t + h - (v / maxRes) * h;
  const line = days.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${yr(d[r]).toFixed(1)}`).join(" ");
  const labelEvery = Math.max(1, Math.ceil(days.length / 8));
  const short = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const hovered = hover != null ? days[hover] : null;
  return (
    <div ref={box} className="relative">
      <div className="mb-2 flex flex-wrap gap-4 text-xs text-slate-600">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#c9c2a3]" /> Amount spent
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded bg-[#0a7c86]" /> {resultLabel(objective)}
        </span>
      </div>
      <svg width={width} height={H} onMouseLeave={() => setHover(null)} className="block">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={pad.l} x2={pad.l + w} y1={pad.t + h * (1 - f)} y2={pad.t + h * (1 - f)} stroke="#eee8da" />
            <text x={pad.l - 6} y={pad.t + h * (1 - f) + 4} textAnchor="end" fontSize="10" fill="#94a3b8">
              {compact(maxSpend * f)}
            </text>
            <text x={pad.l + w + 6} y={pad.t + h * (1 - f) + 4} fontSize="10" fill="#0a7c86">
              {compact(maxRes * f)}
            </text>
          </g>
        ))}
        {days.map((d, i) => (
          <rect key={d.d} x={x(i) - barW / 2} y={ys(d.spend)} width={barW} height={pad.t + h - ys(d.spend)} rx="2" fill={hover === i ? "#a89f78" : "#c9c2a3"} />
        ))}
        <path d={line} fill="none" stroke="#0a7c86" strokeWidth="2" />
        {days.map((d, i) =>
          i % labelEvery === 0 ? (
            <text key={d.d} x={x(i)} y={H - 8} textAnchor="middle" fontSize="10" fill="#94a3b8">
              {short(d.d)}
            </text>
          ) : null,
        )}
        {days.map((d, i) => (
          <rect key={`h${d.d}`} x={pad.l + i * step} y={pad.t} width={step} height={h} fill="transparent" onMouseEnter={() => setHover(i)} />
        ))}
      </svg>
      {hovered && (
        <div className="pointer-events-none absolute top-8 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md" style={{ left: Math.min(width - 170, Math.max(0, x(hover!) - 80)) }}>
          <p className="font-semibold text-slate-900">{short(hovered.d)}</p>
          <p className="text-slate-600">Spent {money(hovered.spend, currency)}</p>
          <p className="text-slate-600">
            {resultLabel(objective)} {compact(hovered[r])}
          </p>
          <p className="text-slate-600">Clicks {compact(hovered.clicks)}</p>
        </div>
      )}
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
