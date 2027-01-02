"use client";

import { useEffect, useRef, useState } from "react";
import { LANGUAGES, languageName } from "@/lib/articleLanguages";

/** Pick one or more languages, in the style of Team Management's Assign picker. */
export default function LanguagePicker({
  selected,
  onChange,
  single,
  exclude = [],
}: {
  selected: string[];
  onChange: (codes: string[]) => void;
  single?: boolean;
  exclude?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = () => {
      setOpen(false);
      setSearch("");
    };
    const onPointer = (event: MouseEvent) => !ref.current?.contains(event.target as Node) && close();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const term = search.trim().toLowerCase();
  const shown = LANGUAGES.filter((l) => !exclude.includes(l.code) && (!term || l.name.toLowerCase().includes(term)));

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="inline-flex h-8 items-center gap-1 rounded-full border border-dashed border-slate-300 px-3 text-xs font-semibold text-slate-600 hover:border-brand-olive hover:text-brand-olive"
      >
        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
          <path d="M12 5v14M5 12h14" />
        </svg>
        {selected.length ? (single ? "Change" : "Edit") : "Add"}
      </button>
      {open && (
        <div className="absolute right-0 top-10 z-40 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search languages"
            className="mb-2 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
          />
          <div className="max-h-64 overflow-y-auto">
            {shown.map((language) => {
              const checked = selected.includes(language.code);
              return (
                <label key={language.code} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-50">
                  <input
                    type={single ? "radio" : "checkbox"}
                    checked={checked}
                    onChange={() => {
                      if (single) {
                        onChange([language.code]);
                        setOpen(false);
                        setSearch("");
                      } else onChange(checked ? selected.filter((code) => code !== language.code) : [...selected, language.code]);
                    }}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span className="text-sm text-slate-900">{languageName(language.code)}</span>
                </label>
              );
            })}
            {shown.length === 0 && <p className="px-2 py-3 text-sm text-slate-500">No language found.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
