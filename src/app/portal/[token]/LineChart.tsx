"use client";

import { useEffect, useId, useRef, useState } from "react";
import { smooth } from "@/lib/smoothPath";

/**
 * The portal's line chart: a smooth curve with a soft fill under it, dashed grid lines, round markers and a
 * tooltip on hover. Each line can have its own scale (`ownScale`), for figures of very different sizes.
 */
export type ChartSeries = { key: string; label: string; color: string; values: (number | null)[]; format?: (v: number) => string; invert?: boolean; dashed?: boolean };

export const CHART_GREEN = "var(--g-8db33a)";

const nice = (v: number) => {
  if (v <= 0) return 1;
  const step = v / 4;
  const power = 10 ** Math.floor(Math.log10(step));
  return ([1, 2, 2.5, 5, 10].find((m) => m * power >= step) ?? 10) * power * 4;
};
const tick = (v: number) => (Math.abs(v) >= 1_000_000 ? `${(v / 1_000_000).toFixed(1).replace(/\.0$/, "")}M` : Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1).replace(/\.0$/, "")}K` : `${Math.round(v * 10) / 10}`);

export default function LineChart({ labels, tips, series, height = 240, ownScale = false, legend }: { labels: string[]; tips?: string[]; series: ChartSeries[]; height?: number; ownScale?: boolean; legend?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  const uid = useId().replace(/:/g, "");
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const count = labels.length;
  const showAxis = !ownScale || series.length === 1;
  const P = { top: 14, right: 10, bottom: 30, left: showAxis ? 44 : 10 };
  const w = width - P.left - P.right;
  const h = height - P.top - P.bottom;
  const x = (i: number) => P.left + (count <= 1 ? w / 2 : (i / (count - 1)) * w);
  const maxOf = (s: ChartSeries) => nice(Math.max(0, ...s.values.map((v) => v ?? 0)));
  const shared = nice(Math.max(0, ...series.flatMap((s) => s.values.map((v) => v ?? 0))));
  // Figures can dip below zero (net follows, say): the scale then runs from a rounded minimum.
  const floor = (vals: (number | null)[]) => {
    const least = Math.min(0, ...vals.map((v) => v ?? 0));
    return least < 0 ? -nice(-least) : 0;
  };
  const minOf = (s: ChartSeries) => floor(s.values);
  const sharedMin = floor(series.flatMap((s) => s.values));
  const top = (s: ChartSeries) => (ownScale ? maxOf(s) : shared);
  const low = (s: ChartSeries) => (ownScale ? minOf(s) : sharedMin);
  const y = (s: ChartSeries, v: number) => {
    const t = top(s);
    const lo = low(s);
    const r = t - lo ? (v - lo) / (t - lo) : 0;
    return P.top + (s.invert ? r : 1 - r) * h;
  };
  const axis = series[0] ? top(series[0]) : 1;
  const axisLow = series[0] ? low(series[0]) : 0;
  const step = Math.max(1, Math.ceil(count / Math.max(2, Math.floor(w / 90))));
  const marks = count <= 12;

  return (
    <div ref={box} className="relative w-full select-none">
      <svg width={width} height={height} className="block overflow-visible" onMouseLeave={() => setHover(null)}>
        <defs>
          {series.map((s, si) => (
            <linearGradient key={s.key} id={`${uid}-g${si}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={s.color} stopOpacity={series.length > 1 ? 0.12 : 0.22} />
              <stop offset="1" stopColor={s.color} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
        {/* Dashed grid: four steps across, and one line for each date label down */}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const gy = P.top + (1 - f) * h;
          return (
            <g key={f}>
              <line x1={P.left} x2={P.left + w} y1={gy} y2={gy} stroke="#E4E2DC" strokeDasharray={f === 0 ? undefined : "3 4"} />
              {showAxis && (
                <text x={P.left - 10} y={gy + 4} textAnchor="end" className="fill-[#8F8D87] text-[11px]">
                  {tick(axisLow + (axis - axisLow) * (series[0]?.invert ? 1 - f : f))}
                </text>
              )}
            </g>
          );
        })}
        {labels.map((l, i) =>
          i % step === 0 ? (
            <g key={i}>
              <line x1={x(i)} x2={x(i)} y1={P.top} y2={P.top + h} stroke="#ECEAE4" strokeDasharray="3 4" />
              <text x={x(i)} y={height - 8} textAnchor="middle" className="fill-[#8F8D87] text-[11px]">
                {l}
              </text>
            </g>
          ) : null,
        )}

        {series.map((s, si) => {
          // Missing points (a day with no position, say) are skipped rather than drawn at zero.
          const pts = s.values.flatMap((v, i) => (v == null ? [] : [[x(i), y(s, v)] as [number, number]]));
          const line = smooth(pts);
          const base = low(s) < 0 ? y(s, 0) : P.top + (s.invert ? 0 : h);
          return (
            <g key={s.key}>
              {pts.length > 1 && !s.dashed && <path d={`${line} L ${pts[pts.length - 1][0]} ${base} L ${pts[0][0]} ${base} Z`} fill={`url(#${uid}-g${si})`} className="portal-fade" />}
              {s.dashed ? (
                <path d={line} fill="none" stroke={s.color} strokeWidth={2} strokeDasharray="5 5" strokeLinecap="round" strokeLinejoin="round" className="portal-fade" />
              ) : (
                <path d={line} fill="none" stroke={s.color} strokeWidth={si === 0 ? 2.4 : 2} strokeLinecap="round" strokeLinejoin="round" pathLength={100} className="portal-draw" />
              )}
              {marks &&
                pts.map(([px, py]) => <circle key={px} cx={px} cy={py} r={4.5} fill="#fff" stroke={s.color} strokeWidth={2} className="portal-fade" />)}
            </g>
          );
        })}

        {hover !== null && (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={P.top} y2={P.top + h} stroke="#B8B5AD" strokeDasharray="3 3" />
            {series.map((s) => (s.values[hover] == null ? null : <circle key={s.key} cx={x(hover)} cy={y(s, s.values[hover]!)} r={5.5} fill="#fff" stroke={s.color} strokeWidth={2.4} />))}
          </g>
        )}
        {/* Wide hover strips, one per point */}
        {labels.map((_, i) => (
          <rect key={i} x={x(i) - w / Math.max(1, count - 1) / 2} y={P.top} width={w / Math.max(1, count - 1)} height={h} fill="transparent" onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)} />
        ))}
      </svg>

      {hover !== null && (
        <div
          className="pointer-events-none absolute top-1 z-10 min-w-[150px] rounded-2xl border border-[#ECEAE4] bg-white px-3.5 py-2.5 text-[12px] shadow-[0_10px_30px_rgba(17,17,17,0.1)]"
          style={{ left: Math.min(Math.max(x(hover) - 75, 0), width - 160) }}
        >
          <p className="mb-1 font-semibold">{tips?.[hover] ?? labels[hover]}</p>
          {series.map((s) => (
            <p key={s.key} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-[#6B6A65]">
                <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
                {s.label}
              </span>
              <b className="font-semibold tabular-nums">{s.values[hover] == null ? "–" : s.format ? s.format(s.values[hover]!) : Math.round(s.values[hover]!).toLocaleString("en-GB")}</b>
            </p>
          ))}
        </div>
      )}

      {legend && series.length > 1 && (
        <div className="mt-2 flex flex-wrap justify-center gap-4 text-[12px] text-[#6B6A65]">
          {series.map((s) => (
            <span key={s.key} className="flex items-center gap-1.5">
              <span className="h-[3px] w-4 rounded-full" style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** The three figures under a chart: label, value, and a line of context, split by hairlines. */
export function ChartStats({ items }: { items: { label: string; value: string; note?: string }[] }) {
  return (
    <div className="mt-5 grid grid-cols-3 border-t border-[#F1F0EC] pt-4">
      {items.map((s, i) => (
        <div key={s.label} className={`min-w-0 ${i ? "border-l border-[#ECEAE4] pl-4" : "pr-4"}`}>
          <p className="truncate text-[11px] font-semibold uppercase tracking-[0.12em] text-[#55544F]">{s.label}</p>
          <p className="mt-1 text-[20px] font-semibold tracking-[-0.03em]">{s.value}</p>
          {s.note && <p className="truncate text-[12px] text-[#8F8D87]">{s.note}</p>}
        </div>
      ))}
    </div>
  );
}
