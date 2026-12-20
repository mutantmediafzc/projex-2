"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

type Props = {
  value: string | null;
  options: string[];
  onChange: (value: string | null) => void;
  placeholder?: string;
  className?: string;
  /** Allow a value that isn't in the list ("Use ..."). */
  allowCustom?: boolean;
  ariaLabel?: string;
  /** Shown when nothing is chosen. */
  emptyLabel?: string;
};

/** A dropdown you can type into to filter, for long lists such as industries. */
export default function SearchSelect({ value, options, onChange, placeholder = "Search", className = "", allowCustom = true, ariaLabel, emptyLabel = "Not set" }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const wrapper = useRef<HTMLDivElement>(null);
  const listId = useId();

  const all = useMemo(() => (value && !options.includes(value) ? [value, ...options] : options), [options, value]);
  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    return term ? all.filter((option) => option.toLowerCase().includes(term)) : all;
  }, [all, query]);
  const custom = allowCustom && query.trim() && !all.some((option) => option.toLowerCase() === query.trim().toLowerCase()) ? query.trim() : null;
  const items = [...matches, ...(custom ? [custom] : [])];

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (wrapper.current && !wrapper.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  function choose(next: string | null) {
    onChange(next);
    setOpen(false);
    setQuery("");
  }

  return (
    <div ref={wrapper} className="relative">
      <input
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        value={open ? query : value ?? ""}
        placeholder={open ? value || placeholder : emptyLabel}
        onFocus={() => {
          setOpen(true);
          setActive(0);
        }}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActive((index) => Math.min(index + 1, items.length - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((index) => Math.max(index - 1, 0));
          } else if (event.key === "Enter" && open && items[active]) {
            event.preventDefault();
            choose(items[active]);
          } else if (event.key === "Escape") {
            setOpen(false);
            setQuery("");
          }
        }}
        className={className}
      />
      <svg className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="m6 9 6 6 6-6" />
      </svg>
      {open && (
        <ul id={listId} role="listbox" className="absolute inset-x-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {value && (
            <li>
              <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => choose(null)} className="block w-full px-3 py-2 text-left text-sm text-slate-500 hover:bg-brand-cream">
                Clear
              </button>
            </li>
          )}
          {items.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">No match</li>}
          {items.map((option, index) => (
            <li key={`${option}-${index}`} role="option" aria-selected={option === value}>
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(option)}
                onMouseEnter={() => setActive(index)}
                className={`block w-full px-3 py-2 text-left text-sm ${index === active ? "bg-brand-cream" : ""} ${option === value ? "font-semibold text-brand-brown" : "text-slate-800"}`}
              >
                {option === custom ? `Use "${option}"` : option}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
