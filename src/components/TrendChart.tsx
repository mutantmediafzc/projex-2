"use client";

import { useState, type ReactNode } from "react";
import { smooth, smoothArea } from "@/lib/smoothPath";

export type TrendLine = { key: string; label: string; color: string; values: number[]; bold?: boolean };

const shortDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** A line chart over time in the style of Google and Meta analytics: gridlines, a hover line and a tooltip with every value. */
export default function TrendChart({ title, buckets, lines, actions }: { title: string; buckets: { from: string; to: string }[]; lines: TrendLine[]; actions?: ReactNode }) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = lines.filter((l) => l.values.length === buckets.length);
  if (!shown.length || buckets.length < 2) return null;
  const n = buckets.length;
  const top = Math.max(1, ...shown.flatMap((l) => l.values));
  const step = 10 ** Math.floor(Math.log10(top));
  const yMax = Math.ceil(top / step) * step;
  const W = 800;
  const H = 240;
  const L = 48;
  const B = 28;
  const x = (i: number) => L + (i / (n - 1)) * (W - L - 12);
  const y = (v: number) => 12 + (1 - v / yMax) * (H - B - 12);
  const size = Math.round((Date.parse(buckets[0].to) - Date.parse(buckets[0].from)) / 86_400_000) + 1;
  const label = (i: number) => (buckets[i].from === buckets[i].to ? shortDay(buckets[i].from) : `${shortDay(buckets[i].from)} – ${shortDay(buckets[i].to)}`);
  const ticks = [0, Math.floor((n - 1) / 2), n - 1];

  return (
    <div className="rounded-[24px] border border-[#ECEAE4] bg-white p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-slate-900">
          {title} <span className="font-normal text-slate-500">· per {size === 1 ? "day" : `${size} days`}</span>
        </p>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          {actions}
          {shown.map((l) => (
            <span key={l.key} className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: l.color }} />
              {l.label}
            </span>
          ))}
        </div>
      </div>
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full"
          onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const px = ((e.clientX - box.left) / box.width) * W;
            setHover(Math.max(0, Math.min(n - 1, Math.round(((px - L) / (W - L - 12)) * (n - 1)))));
          }}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <g key={f}>
              <line x1={L} x2={W - 12} y1={y(yMax * f)} y2={y(yMax * f)} stroke="#ECEAE4" strokeDasharray={f ? "3 4" : undefined} />
              <text x={L - 8} y={y(yMax * f) + 4} textAnchor="end" className="fill-slate-400 text-[11px]">
                {Math.round(yMax * f).toLocaleString("en-GB", { notation: "compact" })}
              </text>
            </g>
          ))}
          {ticks.map((i) => (
            <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} className="fill-slate-400 text-[11px]">
              {shortDay(buckets[i].from)}
            </text>
          ))}
          {shown.map((l) => (
            <g key={l.key}>
              {l.bold && <path d={smoothArea(l.values.map((v, i) => [x(i), y(v)] as [number, number]), H - B)} fill={l.color} opacity={0.1} />}
              <path
                d={smooth(l.values.map((v, i) => [x(i), y(v)] as [number, number]))}
                fill="none"
                stroke={l.color}
                strokeWidth={l.bold ? 2.5 : 1.75}
                strokeLinejoin="round"
                strokeLinecap="round"
                opacity={l.bold ? 1 : 0.85}
              />
            </g>
          ))}
          {hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={12} y2={H - B} stroke="#DCD9D2" strokeDasharray="3 3" />
              {shown.map((l) => (
                <circle key={l.key} cx={x(hover)} cy={y(l.values[hover] ?? 0)} r={3.5} fill="#fff" stroke={l.color} strokeWidth={2} />
              ))}
            </g>
          )}
        </svg>
        {hover !== null && (
          <div
            className="pointer-events-none absolute top-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
            style={{ left: `${(x(hover) / W) * 100}%`, transform: hover > n / 2 ? "translateX(calc(-100% - 12px))" : "translateX(12px)" }}
          >
            <p className="mb-1 font-semibold text-slate-900">{label(hover)}</p>
            {shown.map((l) => (
              <p key={l.key} className="flex items-center justify-between gap-4 text-slate-600">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ background: l.color }} />
                  {l.label}
                </span>
                <span className="font-semibold tabular-nums text-slate-900">{(l.values[hover] ?? 0).toLocaleString("en-GB")}</span>
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
