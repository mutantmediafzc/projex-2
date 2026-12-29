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
    { key: "excaliburAnnualTotal" as const, label: "Annual leave", description: "Paid annual leave allowance" },
    { key: "excaliburSickTotal" as const, label: "Sick leave", description: "Yearly sick leave allowance" },
  ];

  return (
    <section className="mt-6 border-t border-slate-200 pt-6">
      <form onSubmit={savePolicy}>
        <h2 className="text-base font-semibold text-slate-900">Remote Leave Settings for {year}</h2>
        <p className="mt-1 text-sm text-slate-500">Allowance for Remote staff (Office set to Remote on their user profile).</p>

        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          {fields.map((field) => (
            <label key={field.key} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <span className="text-sm font-semibold text-slate-900">{field.label}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{field.description}</span>
              <div className="relative mt-4">
                <input
                  type="number"
                  min="0"
                  max="999"
                  step="0.5"
                  required
                  value={policy[field.key]}
                  onChange={(event) => setPolicy((current) => ({ ...current, [field.key]: Number(event.target.value) }))}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 pr-14 text-sm text-slate-900 shadow-sm outline-none transition focus:border-brand-olive focus:ring-2 focus:ring-brand-olive/20"
                />
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-slate-400">days</span>
              </div>
            </label>
          ))}
        </div>

        {message && <p className={`mt-4 text-sm ${message.type === "success" ? "text-emerald-600" : "text-red-600"}`}>{message.text}</p>}

        <div className="mt-6 flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="rounded-full bg-brand-brown px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </form>
    </section>
  );
}
