"use client";

import { useEffect, useRef, useState } from "react";
import { COUNTRY_NAMES } from "@/lib/countries";
import { COUNTRY_ISO } from "@/lib/countryIso";

export type FocusCountriesValue = { priority: string[]; secondary: string[] };

const ROWS: { key: keyof FocusCountriesValue; label: string; description: string }[] = [
  { key: "priority", label: "Priority countries", description: "Where most of the month's work is aimed" },
  { key: "secondary", label: "Secondary countries", description: "Also targeted, with less of the effort" },
];

/** The country's flag emoji from its ISO code (blank if unknown). */
function flag(country: string) {
  const iso = COUNTRY_ISO[country];
  if (!iso || iso.length !== 2) return "";
  return String.fromCodePoint(...[...iso.toUpperCase()].map((char) => 127397 + char.charCodeAt(0)));
}

/** Searchable tick list of countries, the same as choosing people in Team Management. */
function CountryPicker({ selected, taken, onChange }: { selected: string[]; taken: string[]; onChange: (next: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [upwards, setUpwards] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = () => {
      setOpen(false);
      setSearch("");
    };
    const onPointer = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const term = search.trim().toLowerCase();
  // Ticked countries first, then the rest A to Z; a country in the other list isn't offered here.
  const shown = [...selected, ...COUNTRY_NAMES.filter((name) => !selected.includes(name) && !taken.includes(name))].filter(
    (name) => !term || name.toLowerCase().includes(term),
  );

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => {
          if (!open && ref.current) {
            const rect = ref.current.getBoundingClientRect();
            setUpwards(window.innerHeight - rect.bottom < 360 && rect.top > window.innerHeight - rect.bottom);
          }
          setOpen(!open);
        }}
        className="inline-flex h-8 items-center gap-1 rounded-full border border-dashed border-slate-300 px-3 text-xs font-semibold text-slate-600 hover:border-brand-olive hover:text-brand-olive"
      >
        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
          <path d="M12 5v14M5 12h14" />
        </svg>
        {selected.length ? "Edit" : "Add"}
      </button>
      {open && (
        <div className={`absolute right-0 z-40 w-72 rounded-xl border border-slate-200 bg-white p-2 shadow-xl ${upwards ? "bottom-10" : "top-10"}`}>
          <input
            autoFocus
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search countries"
            className="mb-2 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
          />
          <div className="max-h-64 overflow-y-auto">
            {shown.map((name) => {
              const checked = selected.includes(name);
              return (
                <label key={name} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onChange(checked ? selected.filter((item) => item !== name) : [...selected, name])}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span className="w-5 text-center text-base leading-none">{flag(name)}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-slate-900">{name}</span>
                </label>
              );
            })}
            {shown.length === 0 && <p className="px-2 py-3 text-sm text-slate-500">No country matches.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

/** Priority and secondary countries for a month's strategy. Read-only shows the chips only. */
export default function FocusCountries({ value, onChange, readOnly = false }: { value: FocusCountriesValue | undefined; onChange?: (next: FocusCountriesValue) => void; readOnly?: boolean }) {
  const current: FocusCountriesValue = { priority: value?.priority ?? [], secondary: value?.secondary ?? [] };
  const update = (key: keyof FocusCountriesValue, list: string[]) => onChange?.({ ...current, [key]: list });

  return (
    <div className="divide-y divide-slate-100 overflow-visible rounded-xl border border-slate-200">
      {ROWS.map((row) => {
        const list = current[row.key];
        const other = current[row.key === "priority" ? "secondary" : "priority"];
        return (
          <div key={row.key} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center">
            <div className="sm:w-64 sm:shrink-0">
              <p className="text-sm font-medium text-slate-900">{row.label}</p>
              <p className="text-xs text-slate-500">{row.description}</p>
            </div>
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              {list.map((name) => (
                <span key={name} className="inline-flex h-8 items-center gap-2 rounded-full border border-slate-200 bg-slate-50 pl-2.5 pr-2.5 text-sm text-slate-900">
                  <span className="text-base leading-none">{flag(name)}</span>
                  {name}
                  {!readOnly && (
                    <button type="button" onClick={() => update(row.key, list.filter((item) => item !== name))} aria-label={`Remove ${name}`} className="no-print text-slate-400 hover:text-rose-600">
                      ×
                    </button>
                  )}
                </span>
              ))}
              {list.length === 0 && <span className="text-sm text-slate-400">{readOnly ? "None" : "None chosen"}</span>}
            </div>
            {!readOnly && (
              <div className="no-print sm:ml-auto">
                <CountryPicker selected={list} taken={other} onChange={(next) => update(row.key, next)} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** The countries on the client portal's dark Focus card: priority in the highlight colour, secondary quieter. */
export function FocusCountriesOnDark({ value }: { value: FocusCountriesValue | undefined }) {
  const priority = value?.priority ?? [];
  const secondary = value?.secondary ?? [];
  if (!priority.length && !secondary.length) return null;
  return (
    <div className="mt-5 space-y-2.5">
      {[
        { label: "Priority countries", list: priority, chip: "bg-[color:var(--g-d4f26a)] text-[#111111]" },
        { label: "Secondary countries", list: secondary, chip: "bg-white/10 text-white" },
      ]
        .filter((row) => row.list.length)
        .map((row) => (
          <div key={row.label}>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/50">{row.label}</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {row.list.map((name) => (
                <span key={name} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium ${row.chip}`}>
                  <span className="text-[15px] leading-none">{flag(name)}</span>
                  {name}
                </span>
              ))}
            </div>
          </div>
        ))}
    </div>
  );
}

/** Read-only Focused countries on a white card (client portal and its PDF): priority first, then secondary. */
export function FocusCountriesOnLight({ value }: { value: FocusCountriesValue | undefined }) {
  const priority = value?.priority ?? [];
  const secondary = value?.secondary ?? [];
  if (!priority.length && !secondary.length) return null;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {[
        { label: "Priority countries", list: priority, chip: "bg-[color:var(--g-d4f26a)] text-[#111111]" },
        { label: "Secondary countries", list: secondary, chip: "bg-[#F1F0EC] text-[#111111]" },
      ]
        .filter((row) => row.list.length)
        .map((row) => (
          <div key={row.label}>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8F8D87]">{row.label}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {row.list.map((name) => (
                <span key={name} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium ${row.chip}`}>
                  <span className="text-[15px] leading-none">{flag(name)}</span>
                  {name}
                </span>
              ))}
            </div>
          </div>
        ))}
    </div>
  );
}
