"use client";

import { useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";

type Settings = {
  gsc_property: string;
  ga4_property_id: string;
  website: string;
  competitors: string[];
  ai_prompts: string[];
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

const domainOf = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "");

const card = "rounded-2xl border border-slate-200 bg-white p-5";
const input = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";
const label = "mb-1 block text-xs font-medium text-slate-600";

/** Settings tab: the client's website, Google properties, competitors and AI questions, used by reports and any SEO & GEO work. */
export default function SeoSettings({ clientId }: { clientId: string }) {
  const [settings, setSettings] = useState<Settings>({ gsc_property: "", ga4_property_id: "", website: "", competitors: [], ai_prompts: [] });
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [month, setMonth] = useState(lastMonth);
  const [busy, setBusy] = useState<"pull" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [google, setGoogle] = useState<GoogleStatus | null>(null);
  const [newCompetitor, setNewCompetitor] = useState("");
  const [newQuestion, setNewQuestion] = useState("");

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
          competitors: (s.data.competitors as string[]) ?? [],
          ai_prompts: (s.data.ai_prompts as string[]) ?? [],
        });
      }
      setSaved((d.data ?? []) as Saved[]);
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, [clientId, reload]);

  useEffect(() => {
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
  }, []);

  async function save(next: Settings) {
    setSettings(next);
    const { error } = await supabaseClient.from("seo_report_settings").upsert({
      client_id: clientId,
      gsc_property: next.gsc_property.trim() || null,
      ga4_property_id: next.ga4_property_id.replace(/\D/g, "") || null,
      website: next.website.trim() || null,
      competitors: next.competitors,
      ai_prompts: next.ai_prompts,
      updated_at: new Date().toISOString(),
    });
    setSavedNote(error ? error.message : "Saved");
    window.setTimeout(() => setSavedNote(null), 1500);
  }

  function addCompetitor() {
    const domain = domainOf(newCompetitor);
    if (!domain || settings.competitors.includes(domain)) return setNewCompetitor("");
    setNewCompetitor("");
    void save({ ...settings, competitors: [...settings.competitors, domain] });
  }

  function addQuestion() {
    const q = newQuestion.trim();
    if (!q || settings.ai_prompts.includes(q)) return setNewQuestion("");
    setNewQuestion("");
    void save({ ...settings, ai_prompts: [...settings.ai_prompts, q] });
  }

  async function connectGoogle() {
    const { data } = await supabaseClient.auth.getSession();
    const res = await fetch("/api/seo/google/connect", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
      body: JSON.stringify({ back: `${window.location.pathname}?tab=settings` }),
    });
    const payload = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
    if (payload.url) window.location.href = payload.url;
    else setMessage(payload.error ?? "Could not start the Google sign-in.");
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

  const latest = Object.values(
    saved.reduce<Record<string, Saved>>((acc, row) => {
      const key = `${row.month}|${row.source}`;
      if (!acc[key]) acc[key] = row;
      return acc;
    }, {}),
  );

  if (!loaded) return <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Settings</h2>
          <p className="text-sm text-slate-500">This client&apos;s website, Google accounts, competitors and AI questions. Used by the monthly report and all SEO &amp; GEO work.</p>
        </div>
        {savedNote && <span className="text-sm font-medium text-green-700">{savedNote}</span>}
      </div>

      {/* Google connection */}
      <section className={`${card} flex flex-wrap items-center gap-3`}>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">Google connection</p>
          <p className="text-sm text-slate-500">
            {google === null
              ? "Checking…"
              : google.connection
                ? `Reading Google data through ${google.connection.email}: ${google.searchConsole.length} Search Console and ${google.analytics.length} GA4 properties.`
                : "Not connected. Connect Mutant's production Google account once and every client it can see becomes available."}
          </p>
          {google?.errors?.length ? <p className="mt-1 text-xs text-rose-600">{google.errors.join(" · ")}</p> : null}
        </div>
        <button type="button" onClick={() => void connectGoogle()} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
          {google?.connection ? "Reconnect Google" : "Connect Google"}
        </button>
      </section>

      {/* Website and properties */}
      <section className={card}>
        <p className="mb-3 text-sm font-semibold text-slate-900">Website and Google properties</p>
        <div className="grid gap-3 lg:grid-cols-3">
          <div>
            <span className={label}>Website</span>
            <input
              className={input}
              value={settings.website}
              onChange={(e) => setSettings({ ...settings, website: e.target.value })}
              onBlur={() => void save(settings)}
              placeholder="https://bidllc.ae/"
            />
          </div>
          <div>
            <span className={label}>Search Console property</span>
            {google?.searchConsole.length ? (
              <select className={input} value={settings.gsc_property} onChange={(e) => void save({ ...settings, gsc_property: e.target.value })}>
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
              <input
                className={input}
                value={settings.gsc_property}
                onChange={(e) => setSettings({ ...settings, gsc_property: e.target.value })}
                onBlur={() => void save(settings)}
                placeholder="sc-domain:bidllc.ae"
              />
            )}
          </div>
          <div>
            <span className={label}>GA4 property</span>
            {google?.analytics.length ? (
              <select className={input} value={settings.ga4_property_id} onChange={(e) => void save({ ...settings, ga4_property_id: e.target.value })}>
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
              <input
                className={input}
                value={settings.ga4_property_id}
                onChange={(e) => setSettings({ ...settings, ga4_property_id: e.target.value })}
                onBlur={() => void save(settings)}
                placeholder="412345678"
              />
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Competitors */}
        <section className={card}>
          <p className="text-sm font-semibold text-slate-900">Competitors</p>
          <p className="mb-3 text-xs text-slate-500">Compared with the client on authority and in AI answers.</p>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addCompetitor();
            }}
          >
            <input className={input} value={newCompetitor} onChange={(e) => setNewCompetitor(e.target.value)} placeholder="competitor.com" />
            <button type="submit" aria-label="Add competitor" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-brown text-lg font-semibold text-white hover:opacity-90">
              +
            </button>
          </form>
          <ul className="mt-3 space-y-2">
            {settings.competitors.map((domain) => (
              <li key={domain} className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`} alt="" className="h-6 w-6 rounded" />
                <a href={`https://${domain}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900 hover:underline">
                  {domain}
                </a>
                <button
                  type="button"
                  aria-label={`Remove ${domain}`}
                  onClick={() => void save({ ...settings, competitors: settings.competitors.filter((d) => d !== domain) })}
                  className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                >
                  ✕
                </button>
              </li>
            ))}
            {settings.competitors.length === 0 && <li className="text-sm text-slate-400">No competitors yet.</li>}
          </ul>
        </section>

        {/* AI questions */}
        <section className={card}>
          <p className="text-sm font-semibold text-slate-900">AI questions</p>
          <p className="mb-3 text-xs text-slate-500">Asked every month to check whether AI answers name the client.</p>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addQuestion();
            }}
          >
            <input className={input} value={newQuestion} onChange={(e) => setNewQuestion(e.target.value)} placeholder="best architectural model makers in Dubai" />
            <button type="submit" aria-label="Add question" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-brown text-lg font-semibold text-white hover:opacity-90">
              +
            </button>
          </form>
          <ol className="mt-3 space-y-2">
            {settings.ai_prompts.map((q, i) => (
              <li key={q} className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2">
                <span className="w-5 shrink-0 text-xs font-semibold text-slate-400">{i + 1}</span>
                <span className="min-w-0 flex-1 text-sm text-slate-900" dir="auto">
                  {q}
                </span>
                <button
                  type="button"
                  aria-label="Remove question"
                  onClick={() => void save({ ...settings, ai_prompts: settings.ai_prompts.filter((x) => x !== q) })}
                  className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                >
                  ✕
                </button>
              </li>
            ))}
            {settings.ai_prompts.length === 0 && <li className="text-sm text-slate-400">No questions yet.</li>}
          </ol>
        </section>
      </div>

      {/* Monthly data */}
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
    </div>
  );
}
