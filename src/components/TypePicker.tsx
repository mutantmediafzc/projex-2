"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

export type PickerOption = { value: string; label: string; hint?: string };

/**
 * A select you can type into: the field shows the chosen option, typing filters the list, arrow keys and Enter pick.
 * `actions` are always listed first (for example "+ Create new company") and are not filtered away.
 */
export default function TypePicker({
  value,
  options,
  onChange,
  placeholder = "Type to search",
  actions = [],
  required = false,
  ariaLabel,
  className = "",
}: {
  value: string;
  options: PickerOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  actions?: PickerOption[];
  required?: boolean;
  ariaLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const wrapper = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const chosen = [...actions, ...options].find((option) => option.value === value) ?? null;

  const items = useMemo(() => {
    const term = query.trim().toLowerCase();
    const matches = term ? options.filter((option) => `${option.label} ${option.hint ?? ""}`.toLowerCase().includes(term)) : options;
    return [...actions, ...matches.slice(0, 200)];
  }, [actions, options, query]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (wrapper.current && !wrapper.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  useEffect(() => {
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function choose(option: PickerOption) {
    onChange(option.value);
    setOpen(false);
    setQuery("");
  }

  return (
    <div ref={wrapper} className={`relative ${className}`}>
      <input
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        required={required && !value}
        value={open ? query : chosen?.label ?? ""}
        placeholder={open && chosen ? chosen.label : placeholder}
        onFocus={() => {
          setOpen(true);
          setActive(0);
        }}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
          setActive(actions.length && event.target.value ? actions.length : 0);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            setActive((index) => Math.min(items.length - 1, index + 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((index) => Math.max(0, index - 1));
          } else if (event.key === "Enter" && open) {
            event.preventDefault();
            if (items[active]) choose(items[active]);
          } else if (event.key === "Escape") {
            setOpen(false);
            setQuery("");
          }
        }}
        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-8 text-sm font-normal text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
      />
      <svg className="pointer-events-none absolute right-3 top-[calc(50%+3px)] h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="m6 9 6 6 6-6" />
      </svg>
      {open && (
        <ul ref={list} id={listId} role="listbox" className="absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-[#ECEAE4] bg-white py-1 shadow-[0_12px_32px_rgba(17,17,17,0.12)]">
          {items.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">No matches</li>}
          {items.map((option, index) => (
            <li
              key={`${option.value}-${index}`}
              data-index={index}
              role="option"
              aria-selected={option.value === value}
              onPointerDown={(event) => {
                event.preventDefault();
                choose(option);
              }}
              onPointerEnter={() => setActive(index)}
              className={`flex cursor-pointer items-baseline justify-between gap-3 px-3 py-2 text-sm ${index === active ? "bg-[#F4F3EF]" : ""} ${index < actions.length ? "font-semibold text-[color:var(--g-3b6212)]" : "text-slate-900"}`}
            >
              <span className="truncate">{option.label}</span>
              {option.hint && <span className="shrink-0 truncate text-xs text-slate-400">{option.hint}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
