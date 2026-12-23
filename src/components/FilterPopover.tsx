"use client";

import { useEffect, useRef, useState } from "react";

export type FilterOption = { value: string; label: string; count: number; dot?: string };

/** Multi-select filter that stays closed until clicked (used for clients and formats). */
export default function FilterPopover({
  label,
  noun,
  options,
  selected,
  onChange,
  searchable = false,
  pill = false,
}: {
  label: string;
  noun: string;
  options: FilterOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  searchable?: boolean;
  /** Rounded-full button, to sit with pill-shaped filters. */
  pill?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const term = query.trim().toLowerCase();
  const shown = term ? options.filter((option) => option.label.toLowerCase().includes(term)) : options;
  const buttonLabel =
    selected.length === 0
      ? label
      : selected.length === 1
        ? options.find((option) => option.value === selected[0])?.label ?? `1 ${noun}`
        : `${selected.length} ${noun.endsWith("s") ? `${noun}es` : `${noun}s`}`;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className={`inline-flex h-9 max-w-64 items-center gap-2 border bg-white px-3 text-sm font-medium ${pill ? "rounded-full" : "rounded-lg"} ${
          selected.length > 0 ? "border-brand-olive text-brand-brown" : "border-slate-300 text-slate-900"
        }`}
      >
        <span className="truncate">{buttonLabel}</span>
        <svg className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="absolute left-0 top-11 z-40 w-72 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          {searchable && (
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={`Search ${noun.endsWith("s") ? `${noun}es` : `${noun}s`}`}
              autoFocus
              className="mb-2 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-olive focus:outline-none"
            />
          )}
          <div className="max-h-72 overflow-y-auto">
            {shown.map((option) => {
              const checked = selected.includes(option.value);
              return (
                <label key={option.value} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onChange(checked ? selected.filter((value) => value !== option.value) : [...selected, option.value])}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  {option.dot && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: option.dot }} />}
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  <span className="text-xs text-slate-400">{option.count}</span>
                </label>
              );
            })}
            {shown.length === 0 && <p className="px-2 py-3 text-sm text-slate-500">No matches.</p>}
          </div>
          {selected.length > 0 && (
            <button type="button" onClick={() => onChange([])} className="mt-1 w-full rounded-lg px-2 py-1.5 text-left text-sm font-semibold text-brand-olive hover:bg-slate-50">
              Clear
            </button>
          )}
        </div>
      )}
    </div>
  );
}
