"use client";

import { useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";

type Settings = {
  gsc_property: string;
  ga4_property_id: string;
  website: string;
  competitors: string;
  ai_prompts: string;
};

type GoogleStatus = {
  connection: { email: string; connectedAt: string } | null;
  searchConsole: { siteUrl: string; permissionLevel: string }[];
  analytics: { id: string; name: string; account: string }[];
  errors?: string[];
};

type Saved = { source: string; month: string; error: string | null; fetched_at: string };

const SOURCE_LABEL: Record<string, string> = { gsc: "Search Console", gsc_ai: "Google AI features", ga4: "GA4", crawl: "Site check", authority: "Authority", ai_answers: "AI answers (Claude)" };

const lastMonth = () => {
  const d = new Date();
  const p = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  return `${p.getFullYear()}-${String(p.getMonth() + 1).padStart(2, "0")}`;
};

/** Reports tab: where this client's Google data lives, and a button to pull a month. */
export default function ReportDataPanel({ clientId }: { clientId: string }) {
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<Settings>({ gsc_property: "", ga4_property_id: "", website: "", competitors: "", ai_prompts: "" });
  const [saved, setSaved] = useState<Saved[]>([]);
  const [month, setMonth] = useState(lastMonth);
  const [busy, setBusy] = useState<"save" | "pull" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [google, setGoogle] = useState<GoogleStatus | null>(null);

  useEffect(() => {
    if (!open || google) return;
    let alive = true;
    void (async () => {
      const { data } = await supabaseClient.auth.getSession();
      const res = await fetch("/api/seo/google/status", { headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` } });
      const payload = (await res.json().catch(() => null)) as GoogleStatus | null;
      if (alive && payload) setGoogle(payload);
    })();
    return () => {
      alive = false;
    };
  }, [open, google]);

  async function connectGoogle() {
    const { data } = await supabaseClient.auth.getSession();
    const res = await fetch("/api/seo/google/connect", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
      body: JSON.stringify({ back: window.location.pathname }),
    });
    const payload = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
    if (payload.url) window.location.href = payload.url;
    else setMessage(payload.error ?? "Could not start the Google sign-in.");
  }

  useEffect(() => {
    let alive = true;
    void Promise.all([
      supabaseClient.from("seo_report_settings").select("*").eq("client_id", clientId).maybeSingle(),
      supabaseClient.from("seo_monthly_data").select("source, month, error, fetched_at").eq("client_id", clientId).order("month", { ascending: false }).limit(30),
    ]).then(([s, d]) => {
      if (!alive) return;
      if (s.data) {
        setSettings({
          gsc_property: s.data.gsc_property ?? "",
          ga4_property_id: s.data.ga4_property_id ?? "",
          website: s.data.website ?? "",
          competitors: ((s.data.competitors as string[]) ?? []).join("\n"),
          ai_prompts: ((s.data.ai_prompts as string[]) ?? []).join("\n"),
        });
      }
      setSaved((d.data ?? []) as Saved[]);
    });
    return () => {
      alive = false;
    };
  }, [clientId, reload]);

  const lines = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean);

  async function save() {
    setBusy("save");
    const { error } = await supabaseClient.from("seo_report_settings").upsert({
      client_id: clientId,
      gsc_property: settings.gsc_property.trim() || null,
      ga4_property_id: settings.ga4_property_id.replace(/\D/g, "") || null,
      website: settings.website.trim() || null,
      competitors: lines(settings.competitors),
      ai_prompts: lines(settings.ai_prompts),
      updated_at: new Date().toISOString(),
    });
    setBusy(null);
    setMessage(error ? error.message : "Saved.");
  }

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

  const input = "h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";
  const area = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";
  const latest = Object.values(
    saved.reduce<Record<string, Saved>>((acc, row) => {
      const key = `${row.month}|${row.source}`;
      if (!acc[key]) acc[key] = row;
      return acc;
    }, {}),
  );

  return (
    <section className="rounded-2xl border border-slate-200 bg-white">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left">
        <span>
          <span className="block text-sm font-semibold text-slate-900">Report data</span>
          <span className="block text-xs text-slate-500">
            {settings.gsc_property || settings.ga4_property_id ? `Search Console ${settings.gsc_property || "not set"} · GA4 ${settings.ga4_property_id || "not set"}` : "Connect this client's Search Console and GA4 to build reports automatically."}
          </span>
        </span>
        <span className="text-sm font-semibold text-brand-olive">{open ? "Close" : "Open"}</span>
      </button>
      {open && (
        <div className="space-y-4 border-t border-slate-200 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
            {google === null ? (
              <span className="text-slate-500">Checking the Google connection…</span>
            ) : google.connection ? (
              <span className="text-slate-700">
                Google data is read through <strong className="text-slate-900">{google.connection.email}</strong> ({google.searchConsole.length} Search Console and {google.analytics.length} GA4 properties).
              </span>
            ) : (
              <span className="text-slate-700">Google is not connected yet. Connect Mutant&apos;s production Google account once and every client it can see becomes available.</span>
            )}
            <span className="flex-1" />
            <button type="button" onClick={() => void connectGoogle()} className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50">
              {google?.connection ? "Reconnect Google" : "Connect Google"}
            </button>
            {google?.errors?.length ? <p className="w-full text-xs text-rose-600">{google.errors.join(" · ")}</p> : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs font-medium text-slate-600">
              Search Console property
              {google?.searchConsole.length ? (
                <select className={input} value={settings.gsc_property} onChange={(e) => setSettings({ ...settings, gsc_property: e.target.value })}>
                  <option value="">Choose…</option>
                  {[...google.searchConsole]
                    .sort((a, b) => a.siteUrl.replace(/^(sc-domain:|https?:\/\/(www\.)?)/, "").localeCompare(b.siteUrl.replace(/^(sc-domain:|https?:\/\/(www\.)?)/, "")))
                    .map((p) => (
                      <option key={p.siteUrl} value={p.siteUrl}>
                        {p.siteUrl}
                      </option>
                    ))}
                </select>
              ) : (
                <input className={input} value={settings.gsc_property} onChange={(e) => setSettings({ ...settings, gsc_property: e.target.value })} placeholder="sc-domain:bidllc.ae" />
              )}
            </label>
            <label className="text-xs font-medium text-slate-600">
              GA4 property ID
              {google?.analytics.length ? (
                <select className={input} value={settings.ga4_property_id} onChange={(e) => setSettings({ ...settings, ga4_property_id: e.target.value })}>
                  <option value="">Choose…</option>
                  {[...google.analytics]
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.id})
                      </option>
                    ))}
                </select>
              ) : (
                <input className={input} value={settings.ga4_property_id} onChange={(e) => setSettings({ ...settings, ga4_property_id: e.target.value })} placeholder="412345678" />
              )}
            </label>
            <label className="text-xs font-medium text-slate-600">
              Website
              <input className={input} value={settings.website} onChange={(e) => setSettings({ ...settings, website: e.target.value })} placeholder="https://bidllc.ae/" />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium text-slate-600">
              Competitors (one domain per line)
              <textarea rows={4} className={area} value={settings.competitors} onChange={(e) => setSettings({ ...settings, competitors: e.target.value })} placeholder={"mimarmodels.com\nartistic-models.com"} />
            </label>
            <label className="text-xs font-medium text-slate-600">
              AI questions to check (one per line)
              <textarea rows={4} className={area} value={settings.ai_prompts} onChange={(e) => setSettings({ ...settings, ai_prompts: e.target.value })} placeholder="best architectural model makers in Dubai" />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={busy !== null} onClick={() => void save()} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">
              {busy === "save" ? "Saving…" : "Save settings"}
            </button>
            <span className="mx-2 h-6 w-px bg-slate-200" />
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm" />
            <button type="button" disabled={busy !== null} onClick={() => void pull()} className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
              {busy === "pull" ? "Pulling from Google…" : "Pull data"}
            </button>
            <a href={`/seo/${clientId}/report/${month}`} target="_blank" rel="noreferrer" className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Open report
            </a>
          </div>
          {message && <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">{message}</p>}
          {latest.length > 0 && (
            <ul className="space-y-1 text-xs text-slate-600">
              {latest.map((row) => (
                <li key={`${row.month}${row.source}`}>
                  <span className="font-semibold text-slate-900">{row.month.slice(0, 7)}</span> · {SOURCE_LABEL[row.source] ?? row.source}:{" "}
                  {row.error ? <span className="text-rose-600">{row.error}</span> : <span className="text-green-700">saved {new Date(row.fetched_at).toLocaleDateString("en-GB")}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
