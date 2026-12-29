"use client";

import { useCallback, useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";

type RemotePolicy = {
  excaliburAnnualTotal: number;
  excaliburSickTotal: number;
};

async function token() {
  const { data } = await supabaseClient.auth.getSession();
  return data.session?.access_token || null;
}

/** Allowance for Remote staff: everyone whose Office is set to Remote on their user profile. */
export default function ExcaliburSettings({ year }: { year: number }) {
  const [policy, setPolicy] = useState<RemotePolicy>({ excaliburAnnualTotal: 25, excaliburSickTotal: 0 });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    const accessToken = await token();
    if (!accessToken) return;
    const response = await fetch(`/api/leaves/settings?year=${year}`, { headers: { Authorization: `Bearer ${accessToken}` } });
    const data = await response.json();
    if (!response.ok) {
      setMessage({ type: "error", text: data.error || "Failed to load the Remote allowance." });
    } else {
      setPolicy({
        excaliburAnnualTotal: data.settings.excalibur_annual_total,
        excaliburSickTotal: data.settings.excalibur_sick_total,
      });
    }
    setLoading(false);
  }, [year]);

  useEffect(() => { void load(); }, [load]);

  async function savePolicy(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const accessToken = await token();
      if (!accessToken) throw new Error("You must be signed in.");
      const response = await fetch("/api/leaves/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ ...policy, year }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save the Remote allowance.");
      setMessage({ type: "success", text: `Remote leave allowance for ${year} saved.` });
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "Unable to save the Remote allowance." });
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p className="mt-6 border-t border-slate-200 py-8 text-center text-sm text-slate-500">Loading Remote allowance...</p>;

  const fields = [
    ["excaliburAnnualTotal", "Annual leave"],
    ["excaliburSickTotal", "Sick leave"],
  ] as const;

  return (
    <section className="mt-6 border-t border-slate-200 pt-6">
      <h3 className="text-base font-semibold text-slate-900">Remote</h3>
      <p className="mt-1 text-sm text-slate-500">Allowance for everyone whose Office is set to Remote on their user profile. Showing {year}.</p>

      <form onSubmit={savePolicy} className="mt-5 grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 lg:grid-cols-[repeat(2,1fr)_auto] lg:items-end">
        {fields.map(([key, label]) => (
          <label key={key}>
            <span className="text-xs font-medium text-slate-700">{label}</span>
            <input type="number" min="0" max="999" step="0.5" value={policy[key]} onChange={(event) => setPolicy((current) => ({ ...current, [key]: Number(event.target.value) }))} className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm" />
          </label>
        ))}
        <button disabled={busy} className="rounded-full bg-brand-brown px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
          {busy ? "Saving..." : "Save Remote Settings"}
        </button>
      </form>

      {message && <p className={`mt-4 text-sm ${message.type === "success" ? "text-emerald-600" : "text-red-600"}`}>{message.text}</p>}
    </section>
  );
}
