"use client";

import { useEffect, useRef, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";

type Props = {
  /** Table that holds the calendar_name column: social_projects or projects. */
  table: "social_projects" | "projects";
  id: string;
  /** The saved calendar name, or null to show the fallback. */
  value: string | null;
  /** Shown when no calendar name is set: the company name. */
  fallback: string;
  onSaved?: (value: string | null) => void;
  className?: string;
};

/**
 * The calendar's own title next to the logo. It defaults to the company
 * name and can be renamed here without changing the company itself.
 * Clearing the field goes back to the company name.
 */
export default function EditableCalendarName({ table, id, value, fallback, onSaved, className }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? fallback);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const shown = value?.trim() || fallback;

  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  async function save() {
    const next = draft.trim();
    // Same as the company name, or empty: store nothing, so it follows the company.
    const stored = !next || next === fallback ? null : next;
    if (stored === (value?.trim() || null)) {
      setEditing(false);
      return;
    }
    setSaving(true);
    const { error: err } = await supabaseClient.from(table).update({ calendar_name: stored }).eq("id", id);
    setSaving(false);
    if (err) {
      setError(err.message);
      return;
    }
    setError(null);
    setEditing(false);
    onSaved?.(stored);
  }

  if (editing) {
    return (
      <div>
        <input
          ref={input}
          value={draft}
          disabled={saving}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void save()}
          onKeyDown={(e) => {
            if (e.key === "Enter") void save();
            if (e.key === "Escape") {
              setDraft(shown);
              setError(null);
              setEditing(false);
            }
          }}
          aria-label="Calendar name"
          placeholder={fallback}
          className="w-full max-w-xl rounded-lg border border-slate-300 bg-white px-2 py-1 text-2xl font-semibold text-slate-900 outline-none focus:border-brand-olive"
        />
        <p className="mt-1 text-xs text-slate-500">
          {error ? <span className="text-red-600">{error}</span> : "Renames this calendar only. Leave empty to use the company name."}
        </p>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        setDraft(shown);
        setEditing(true);
      }}
      title="Rename this calendar"
      className={`group inline-flex items-center gap-2 text-left ${className ?? ""}`}
    >
      <h1 className="text-2xl font-semibold text-slate-900">{shown}</h1>
      <svg className="h-4 w-4 text-slate-400 opacity-0 transition-opacity group-hover:opacity-100" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
      </svg>
    </button>
  );
}
