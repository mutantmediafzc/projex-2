"use client";

import { useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";

type Saved = { source: string; month: string; error: string | null; fetched_at: string };

const SOURCE_LABEL: Record<string, string> = { gsc: "Search Console", gsc_ai: "Google AI features", ga4: "GA4", crawl: "Site check", authority: "Authority", ai_answers: "AI answers (Claude)", narrative: "Written summary" };

const lastMonth = () => {
  const d = new Date();
  const p = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  return `${p.getFullYear()}-${String(p.getMonth() + 1).padStart(2, "0")}`;
};

const card = "rounded-2xl border border-slate-200 bg-white p-5";

/** Reports tab: pull a month's data and open the online report. */
export default function ReportMonthPanel({ clientId }: { clientId: string }) {
  const [saved, setSaved] = useState<Saved[]>([]);
  const [month, setMonth] = useState(lastMonth);
  const [busy, setBusy] = useState<"pull" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    void supabaseClient
      .from("seo_monthly_data")
      .select("source, month, error, fetched_at")
      .eq("client_id", clientId)
      .order("month", { ascending: false })
      .limit(30)
      .then(({ data }) => {
        if (alive) setSaved((data ?? []) as Saved[]);
      });
    return () => {
      alive = false;
    };
  }, [clientId, reload]);

  async function pull() {
    setBusy("pull");
    setMessage(null);
    const { data } = await supabaseClient.auth.getSession();
    const response = await fetch(`/api/seo/${clientId}/report-data`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
      body: JSON.stringify({ month }),
    });
    const payload = (await response.json().catch(() => ({}))) as { error?: string; results?: Record<string, string>; end?: string; partial?: boolean };
    setBusy(null);
    if (!response.ok) return setMessage(payload.error ?? "Could not pull the data.");
    const parts = Object.entries(payload.results ?? {}).map(([k, v]) => `${SOURCE_LABEL[k] ?? k}: ${v === "ok" ? "done" : v}`);
    setMessage(`${parts.join(" · ")}${payload.partial ? ` (up to ${payload.end})` : ""}`);
    setReload((r) => r + 1);
  }

  const latest = Object.values(
    saved.reduce<Record<string, Saved>>((acc, row) => {
      const key = `${row.month}|${row.source}`;
      if (!acc[key]) acc[key] = row;
      return acc;
    }, {}),
  ).filter((row) => row.month.startsWith(month));

  return (
    <section className={card}>
        <p className="text-sm font-semibold text-slate-900">Monthly report data</p>
        <p className="mb-3 text-xs text-slate-500">Pulled automatically on the 1st of each month for the month before. Pull again here any time.</p>
        <div className="flex flex-wrap items-center gap-2">
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm" />
          <button type="button" disabled={busy !== null} onClick={() => void pull()} className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {busy === "pull" ? "Pulling…" : "Pull data"}
          </button>
          <a href={`/seo/${clientId}/report/${month}`} target="_blank" rel="noreferrer" className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
            Open report
          </a>
        </div>
        {message && <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">{message}</p>}
        {latest.length > 0 && (
          <ul className="mt-3 space-y-1 text-xs text-slate-600">
            {latest.map((row) => (
              <li key={`${row.month}${row.source}`}>
                <span className="font-semibold text-slate-900">{row.month.slice(0, 7)}</span> · {SOURCE_LABEL[row.source] ?? row.source}:{" "}
                {row.error ? <span className="text-rose-600">{row.error}</span> : <span className="text-green-700">saved {new Date(row.fetched_at).toLocaleDateString("en-GB")}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
  );
}
