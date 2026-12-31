"use client";

import { useEffect, useRef, useState } from "react";
import { smooth, smoothArea } from "@/lib/smoothPath";

/** Search Console's Performance chart: one line per selected metric, each on its own scale. */

export type GscDay = { d: string; c: number; i: number; ctr: number; p: number };
export type GscMetric = "c" | "i" | "ctr" | "p";

export const GSC_METRICS: { key: GscMetric; label: string; total: string; color: string }[] = [
  { key: "c", label: "Clicks", total: "Total clicks", color: "#141413" },
  { key: "i", label: "Impressions", total: "Total impressions", color: "var(--g-8db33a)" },
  { key: "ctr", label: "CTR", total: "Average CTR", color: "#8F8D87" },
  { key: "p", label: "Position", total: "Average position", color: "#B8B5AD" },
];

const HEIGHT = 260;
const PAD = { top: 16, right: 52, bottom: 30, left: 52 };

export function formatMetric(key: GscMetric, value: number | null | undefined) {
  if (value == null || Number.isNaN(value)) return "–";
  if (key === "ctr") return `${value.toFixed(1)}%`;
  if (key === "p") return value.toFixed(1);
  if (value >= 10_000) return `${(value / 1000).toFixed(value >= 100_000 ? 0 : 1)}K`;
  return Math.round(value).toLocaleString("en-GB");
}

/** A round top for an axis, with four even steps below it. */
function niceMax(value: number) {
  if (value <= 0) return 1;
  const step = value / 4;
  const power = 10 ** Math.floor(Math.log10(step));
  const unit = [1, 2, 2.5, 5, 10].find((m) => m * power >= step) ?? 10;
  return unit * power * 4;
}

const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default function GscChart({ days, active }: { days: GscDay[]; active: GscMetric[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(320, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const rows = [...days].sort((a, b) => a.d.localeCompare(b.d));
  const metrics = GSC_METRICS.filter((m) => active.includes(m.key));
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const x = (index: number) => PAD.left + (rows.length <= 1 ? plotW / 2 : (index / (rows.length - 1)) * plotW);

  // Each metric gets its own scale. Position runs the other way: 1 at the top, as in Search Console.
  const scales = metrics.map((m) => {
    const values = rows.map((r) => r[m.key]);
    if (m.key === "p") {
      const top = Math.max(1, Math.floor(Math.min(...values, Infinity)));
      const bottom = niceMax(Math.max(...values, top + 1));
      return { ...m, ticks: [0, 1, 2, 3, 4].map((k) => top + ((bottom - top) * k) / 4), y: (v: number) => PAD.top + ((v - top) / (bottom - top || 1)) * plotH };
    }
    const max = niceMax(Math.max(...values, 0));
    return { ...m, ticks: [4, 3, 2, 1, 0].map((k) => (max * k) / 4), y: (v: number) => PAD.top + plotH - (v / max) * plotH };
  });

  const labelEvery = Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor(plotW / 90))));

  function onMove(event: React.MouseEvent<SVGSVGElement>) {
    if (!rows.length) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const index = rows.length <= 1 ? 0 : Math.round(((px - PAD.left) / plotW) * (rows.length - 1));
    setHover(Math.min(rows.length - 1, Math.max(0, index)));
  }

  const hovered = hover !== null ? rows[hover] : null;
  const tipLeft = hover !== null ? Math.min(Math.max(x(hover) + 12, 8), width - 200) : 0;

  return (
    <div ref={box} className="relative w-full">
      {rows.length === 0 ? (
        <p className="py-16 text-center text-sm text-slate-500">No Search Console data for this period yet.</p>
      ) : (
        <svg width={width} height={HEIGHT} className="block select-none" onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img" aria-label="Search performance over time">
          {/* Grid follows the first metric's ticks. */}
          {[0, 1, 2, 3, 4].map((k) => {
            const y = PAD.top + (plotH * k) / 4;
            return <line key={k} x1={PAD.left} x2={width - PAD.right} y1={y} y2={y} stroke="#ECEAE4" strokeWidth={1} strokeDasharray={k === 4 ? undefined : "4 4"} />;
          })}
          {scales[0] &&
            scales[0].ticks.map((t, k) => (
              <text key={`l${k}`} x={PAD.left - 8} y={PAD.top + (plotH * k) / 4 + 4} textAnchor="end" fontSize={11} fill={scales[0].color}>
                {formatMetric(scales[0].key, t)}
              </text>
            ))}
          {scales[1] &&
            scales[1].ticks.map((t, k) => (
              <text key={`r${k}`} x={width - PAD.right + 8} y={PAD.top + (plotH * k) / 4 + 4} textAnchor="start" fontSize={11} fill={scales[1].color}>
                {formatMetric(scales[1].key, t)}
              </text>
            ))}
          {rows.map((r, index) =>
            index % labelEvery === 0 ? (
              <text key={r.d} x={x(index)} y={HEIGHT - 8} textAnchor="middle" fontSize={11} fill="#9A9893">
                {shortDate(r.d)}
              </text>
            ) : null,
          )}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + plotH} stroke="#DCD9D2" strokeWidth={1} strokeDasharray="3 3" />}
          {scales.map((s) => (
            <g key={s.key}>
              <defs>
                <linearGradient id={`gsc-fill-${s.key}`} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor={s.color} stopOpacity={scales.length > 1 ? 0.12 : 0.22} />
                  <stop offset="100%" stopColor={s.color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <path d={smoothArea(rows.map((r, index) => [x(index), s.y(r[s.key])] as [number, number]), PAD.top + plotH)} fill={`url(#gsc-fill-${s.key})`} />
              <path d={smooth(rows.map((r, index) => [x(index), s.y(r[s.key])] as [number, number]))} fill="none" stroke={s.color} strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />
              {hover !== null && <circle cx={x(hover)} cy={s.y(rows[hover][s.key])} r={4} fill="white" stroke={s.color} strokeWidth={2} />}
            </g>
          ))}
        </svg>
      )}
      {hovered && metrics.length > 0 && (
        <div className="pointer-events-none absolute top-2 z-10 w-48 rounded-2xl border border-[#ECEAE4] bg-white p-3 text-xs shadow-[0_12px_32px_rgba(17,17,17,0.12)]" style={{ left: tipLeft }}>
          <p className="mb-1.5 font-semibold text-slate-900">{longDate(hovered.d)}</p>
          {metrics.map((m) => (
            <p key={m.key} className="flex items-center justify-between gap-3 py-0.5">
              <span className="flex items-center gap-1.5 text-slate-600">
                <span className="h-2 w-2 rounded-full" style={{ background: m.color }} />
                {m.label}
              </span>
              <span className="font-semibold tabular-nums text-slate-900">{formatMetric(m.key, hovered[m.key])}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
