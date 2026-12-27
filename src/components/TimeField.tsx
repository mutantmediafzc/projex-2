"use client";

import { useEffect, useRef, useState } from "react";
import { formatTime12 } from "@/lib/social/time";

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Cream's time picker: shows and lists times as 12-hour AM/PM (the browser's own time input follows the
 * computer's 24-hour setting). The value stays "HH:mm", like an <input type="time">.
 */
export default function TimeField({
  value,
  onChange,
  className = "",
  id,
  step = 15,
  placeholder = "Pick a time",
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  id?: string;
  /** Minutes between the listed times. */
  step?: number;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const current = value?.slice(0, 5) ?? "";
  const slots: string[] = [];
  for (let m = 0; m < 24 * 60; m += step) slots.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
  if (current && !slots.includes(current)) slots.push(current);
  slots.sort();

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    const target = list.current?.querySelector<HTMLElement>(`[data-time="${current || "09:00"}"]`);
    target?.scrollIntoView({ block: "center" });
    return () => document.removeEventListener("mousedown", close);
  }, [open, current]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        id={id}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
        }}
        className={`${className} flex items-center justify-between gap-2 text-left`}
      >
        <span className={current ? "" : "text-slate-400"}>{current ? formatTime12(current) : placeholder}</span>
        <svg className="h-4 w-4 shrink-0 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      </button>
      {open && (
        <ul ref={list} role="listbox" className="absolute left-0 z-50 mt-1 max-h-60 w-full min-w-[9rem] overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
          {slots.map((slot) => (
            <li key={slot}>
              <button
                type="button"
                role="option"
                aria-selected={slot === current}
                data-time={slot}
                onClick={() => {
                  onChange(slot);
                  setOpen(false);
                }}
                className={`block w-full px-3 py-1.5 text-left text-sm ${slot === current ? "bg-brand-olive text-white" : "text-slate-700 hover:bg-slate-50"}`}
              >
                {formatTime12(slot)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
