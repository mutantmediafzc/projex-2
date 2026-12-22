"use client";

import { useCallback, useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";

type Holiday = { id: string; name: string; holiday_date: string };

async function authHeaders() {
  const { data } = await supabaseClient.auth.getSession();
  return { Authorization: `Bearer ${data.session?.access_token ?? ""}`, "Content-Type": "application/json" };
}

function formatDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

export default function PublicHolidays() {
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/leaves/public-holidays?from=${year}-01-01&to=${year}-12-31`, { headers: await authHeaders() });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Failed to load public holidays.");
      setHolidays(result.holidays || []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load public holidays.");
    } finally {
      setLoading(false);
    }
  }, [year]);

  useEffect(() => { void load(); }, [load]);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim() || !date) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/leaves/public-holidays", { method: "POST", headers: await authHeaders(), body: JSON.stringify({ name, date }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Failed to add the public holiday.");
      setName("");
      setDate("");
      if (Number(date.slice(0, 4)) === year) await load(); else setYear(Number(date.slice(0, 4)));
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Failed to add the public holiday.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(holiday: Holiday) {
    setError(null);
    const response = await fetch(`/api/leaves/public-holidays?id=${holiday.id}`, { method: "DELETE", headers: await authHeaders() });
    const result = await response.json();
    if (!response.ok) { setError(result.error || "Failed to remove the public holiday."); return; }
    setHolidays((current) => current.filter((item) => item.id !== holiday.id));
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Public holidays</h2>
          <p className="text-xs text-slate-500">Public holidays, Saturdays and Sundays are not counted as leave days.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setYear((current) => current - 1)} aria-label="Previous year" className="rounded-lg border border-slate-200 px-3 py-1.5 text-slate-500 hover:bg-slate-50">‹</button>
          <span className="w-12 text-center text-sm font-medium text-slate-700">{year}</span>
          <button type="button" onClick={() => setYear((current) => current + 1)} aria-label="Next year" className="rounded-lg border border-slate-200 px-3 py-1.5 text-slate-500 hover:bg-slate-50">›</button>
        </div>
      </div>

      <form onSubmit={add} className="flex flex-wrap items-end gap-3 border-b border-slate-200 bg-slate-50/60 px-5 py-4">
        <label className="min-w-[220px] flex-1">
          <span className="mb-1 block text-xs font-medium text-slate-600">Name</span>
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Eid Al Fitr" required className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-olive" />
        </label>
        <label>
          <span className="mb-1 block text-xs font-medium text-slate-600">Date</span>
          <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-olive" />
        </label>
        <button type="submit" disabled={saving} className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
          {saving ? "Adding..." : "Add holiday"}
        </button>
      </form>

      {error && <div className="mx-5 mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</div>}

      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          <tr><th className="px-5 py-2.5">Date</th><th className="px-5 py-2.5">Name</th><th className="px-5 py-2.5" /></tr>
        </thead>
        <tbody>
          {holidays.map((holiday) => (
            <tr key={holiday.id} className="border-b border-slate-100">
              <td className="px-5 py-3 text-slate-700">{formatDate(holiday.holiday_date)}</td>
              <td className="px-5 py-3 font-medium text-slate-800">{holiday.name}</td>
              <td className="px-5 py-3 text-right">
                <button type="button" onClick={() => void remove(holiday)} className="text-xs font-medium text-slate-400 hover:text-red-600">Remove</button>
              </td>
            </tr>
          ))}
          {!loading && holidays.length === 0 && (
            <tr><td colSpan={3} className="px-5 py-8 text-center text-xs text-slate-400">No public holidays added for {year}.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
