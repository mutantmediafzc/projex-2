"use client";

import { useEffect, useRef, useState } from "react";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Cream-styled month picker. value and onChange use "YYYY-MM". */
export default function MonthPicker({
  value,
  onChange,
  disabled,
  max,
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  max?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => Number((value || "").slice(0, 4)) || new Date().getFullYear());
  const ref = useRef<HTMLDivElement>(null);
  const now = new Date();
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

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

  const [vy, vm] = value ? value.split("-").map(Number) : [0, 0];
  const label = vy ? `${FULL[vm - 1]} ${vy}` : "Choose a month";
  const pick = (m: number) => {
    onChange(`${year}-${String(m + 1).padStart(2, "0")}`);
    setOpen(false);
  };

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (vy) setYear(vy);
          setOpen(!open);
        }}
        className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 text-left text-sm text-slate-900 hover:border-slate-400 focus:border-brand-olive focus:outline-none disabled:opacity-50"
      >
        <span>{label}</span>
        <svg className="h-4 w-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      </button>
      {open && (
        <div className="absolute left-0 z-50 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl">
          <div className="mb-3 flex items-center justify-between">
            <button type="button" aria-label="Previous year" onClick={() => setYear(year - 1)} className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900">
              ‹
            </button>
            <span className="text-sm font-semibold text-slate-900">{year}</span>
            <button type="button" aria-label="Next year" onClick={() => setYear(year + 1)} className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900">
              ›
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {MONTHS.map((m, i) => {
              const key = `${year}-${String(i + 1).padStart(2, "0")}`;
              const selected = key === value;
              const current = key === thisMonth;
              const blocked = !!max && key > max;
              return (
                <button
                  key={m}
                  type="button"
                  disabled={blocked}
                  onClick={() => pick(i)}
                  className={`rounded-lg py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${
                    selected ? "bg-brand-brown text-white" : current ? "border border-brand-olive text-brand-olive hover:bg-slate-50" : "text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {m}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex justify-end border-t border-slate-100 pt-3">
            <button
              type="button"
              disabled={!!max && thisMonth > max}
              onClick={() => {
                onChange(thisMonth);
                setOpen(false);
              }}
              className="text-xs font-semibold text-brand-olive hover:underline disabled:opacity-40"
            >
              This month
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
