"use client";

import { useEffect, useRef, useState } from "react";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

const pad = (n: number) => String(n).padStart(2, "0");
const key = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
export const formatDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Cream-styled date range picker. Values are "YYYY-MM-DD"; the first click sets the start, the second the end. */
export default function DateRangePicker({
  from,
  to,
  max,
  onChange,
  className = "",
}: {
  from: string;
  to: string;
  max?: string;
  onChange: (from: string, to: string) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [view, setView] = useState(() => {
    const [y, m] = (to || max || new Date().toISOString().slice(0, 10)).split("-").map(Number);
    return { y, m: m - 1 };
  });
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const esc = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const first = new Date(Date.UTC(view.y, view.m, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const daysIn = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => i + 1)];
  const lo = start ?? from;
  const hi = start ? (hover && hover >= start ? hover : start) : to;

  const pick = (day: string) => {
    if (!start) {
      setStart(day);
      return;
    }
    const [a, b] = day < start ? [day, start] : [start, day];
    setStart(null);
    setOpen(false);
    onChange(a, b);
  };
  const shift = (by: number) => {
    const d = new Date(Date.UTC(view.y, view.m + by, 1));
    setView({ y: d.getUTCFullYear(), m: d.getUTCMonth() });
  };

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => {
          setStart(null);
          setOpen(!open);
        }}
        className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 text-left text-sm text-slate-900 hover:border-slate-400 focus:border-brand-olive focus:outline-none"
      >
        <span>{from && to ? (from === to ? formatDay(from) : `${formatDay(from)} – ${formatDay(to)}`) : "Choose dates"}</span>
        <svg className="h-4 w-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl">
          <div className="mb-3 flex items-center justify-between">
            <button type="button" aria-label="Previous month" onClick={() => shift(-1)} className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900">
              ‹
            </button>
            <span className="text-sm font-semibold text-slate-900">
              {MONTHS[view.m]} {view.y}
            </span>
            <button type="button" aria-label="Next month" onClick={() => shift(1)} className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900">
              ›
            </button>
          </div>
          <div className="grid grid-cols-7 gap-y-1 text-center">
            {DAYS.map((d) => (
              <span key={d} className="pb-1 text-[11px] font-semibold uppercase text-slate-400">
                {d}
              </span>
            ))}
            {cells.map((d, i) => {
              if (d === null) return <span key={`e${i}`} />;
              const day = key(view.y, view.m, d);
              const blocked = !!max && day > max;
              const inRange = lo && hi && day >= lo && day <= hi;
              const edge = day === lo || day === hi;
              return (
                <button
                  key={day}
                  type="button"
                  disabled={blocked}
                  onClick={() => pick(day)}
                  onMouseEnter={() => setHover(day)}
                  className={`h-9 text-sm tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${
                    edge ? "rounded-lg bg-brand-brown font-semibold text-white" : inRange ? "bg-brand-olive-tint text-brand-brown" : "rounded-lg text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {d}
                </button>
              );
            })}
          </div>
          <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">{start ? "Now pick the end date." : "Pick the start date, then the end date."}</p>
        </div>
      )}
    </div>
  );
}
