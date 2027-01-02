"use client";

import SearchSelect from "@/components/SearchSelect";
import { useEffect, useRef, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import LanguagePicker from "@/components/seo/LanguagePicker";
import { DEFAULT_LANGUAGES, languageName } from "@/lib/articleLanguages";

type Settings = {
  gsc_property: string;
  ga4_property_id: string;
  website: string;
  competitors: string[];
  ai_prompts: string[];
  tracked_searches: Tracked[];
};

type Tracked = { q: string; page: string };

type GoogleStatus = {
  connection: { email: string; connectedAt: string } | null;
  searchConsole: { siteUrl: string; permissionLevel: string }[];
  analytics: { id: string; name: string; account: string }[];
  businessProfile?: { name: string; title: string; address: string }[];
  businessProfileError?: string | null;
  errors?: string[];
};

const labelForLocation = (l: { name: string; title: string; address: string }) =>
  `${l.title}${l.address ? ` (${l.address})` : ""} · ${l.name.split("/locations/")[1] ?? l.name}`;

const domainOf = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "");

const card = "rounded-2xl border border-slate-200 bg-white p-5";
const input = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";

/** A field label with a green dot when it's filled in and a red one when it's still missing. */
function FieldLabel({ text, filled }: { text: string; filled: boolean }) {
  return (
    <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-600">
      <span className={`h-2 w-2 rounded-full ${filled ? "bg-green-600" : "bg-rose-500"}`} aria-hidden />
      {text}
      {!filled && <span className="sr-only">(missing)</span>}
    </span>
  );
}

/** Settings tab: the client's website, Google properties, competitors and AI questions, used by reports and any SEO & GEO work. */
/** The live site for a Search Console property: sc-domain:volley.ae -> https://volley.ae/, URL-prefix properties as they are. */
function siteFromProperty(property: string) {
  const p = property.trim();
  if (!p) return "";
  if (p.startsWith("sc-domain:")) return `https://${p.slice("sc-domain:".length)}/`;
  return /^https?:\/\//.test(p) ? p : "";
}

export default function SeoSettings({ clientId }: { clientId: string }) {
  const [settings, setSettings] = useState<Settings>({ gsc_property: "", ga4_property_id: "", website: "", competitors: [], ai_prompts: [], tracked_searches: [] });
  // The latest settings, so several quick adds in a row don't overwrite each other.
  const latest = useRef(settings);
  const [newTracked, setNewTracked] = useState("");
  const [newTrackedPage, setNewTrackedPage] = useState("");
  const [trackedSuggestions, setTrackedSuggestions] = useState<Tracked[] | null>(null);
  const [suggestingTracked, setSuggestingTracked] = useState(false);
  const [trackedError, setTrackedError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [google, setGoogle] = useState<GoogleStatus | null>(null);
  const [gbpLocation, setGbpLocation] = useState<{ name: string; title: string } | null>(null);
  // The languages this client's articles are written in; the article editor shows one tab for each.
  const [languages, setLanguages] = useState<{ primary: string; secondary: string[] }>(DEFAULT_LANGUAGES);
  const [newCompetitor, setNewCompetitor] = useState("");
  const [newQuestion, setNewQuestion] = useState("");
  const [suggestions, setSuggestions] = useState<string[] | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestError, setSuggestError] = useState<string | null>(null);

  async function suggestQuestions() {
    setSuggesting(true);
    setSuggestError(null);
    try {
      const { data } = await supabaseClient.auth.getSession();
      const res = await fetch(`/api/seo/${clientId}/suggest-questions`, { method: "POST", headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` } });
      const payload = (await res.json().catch(() => ({}))) as { questions?: string[]; error?: string };
      if (!res.ok) throw new Error(payload.error ?? "Could not suggest questions");
      setSuggestions(payload.questions ?? []);
    } catch (e) {
      setSuggestError(e instanceof Error ? e.message : "Could not suggest questions");
    }
    setSuggesting(false);
  }

  useEffect(() => {
    let alive = true;
    void supabaseClient
      .from("seo_report_settings")
      .select("*")
      .eq("client_id", clientId)
      .maybeSingle()
      .then((s) => {
      if (!alive) return;
      if (s.data) {
        setGbpLocation(s.data.gbp_location ? { name: s.data.gbp_location as string, title: (s.data.gbp_location_title as string) ?? "" } : null);
        if (s.data.primary_language) setLanguages({ primary: s.data.primary_language as string, secondary: ((s.data.secondary_languages as string[] | null) ?? []).filter((code) => code !== s.data.primary_language) });
        setSettings({
          gsc_property: s.data.gsc_property ?? "",
          ga4_property_id: s.data.ga4_property_id ?? "",
          website: s.data.website ?? "",
          competitors: (s.data.competitors as string[]) ?? [],
          ai_prompts: (s.data.ai_prompts as string[]) ?? [],
          tracked_searches: (s.data.tracked_searches as Tracked[]) ?? [],
        });
        latest.current = {
          gsc_property: s.data.gsc_property ?? "",
          ga4_property_id: s.data.ga4_property_id ?? "",
          website: s.data.website ?? "",
          competitors: (s.data.competitors as string[]) ?? [],
          ai_prompts: (s.data.ai_prompts as string[]) ?? [],
          tracked_searches: (s.data.tracked_searches as Tracked[]) ?? [],
        };
      }
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, [clientId]);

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
    latest.current = next;
    setSettings(next);
    const { error } = await supabaseClient.from("seo_report_settings").upsert({
      client_id: clientId,
      gsc_property: next.gsc_property.trim() || null,
      ga4_property_id: next.ga4_property_id.replace(/\D/g, "") || null,
      website: next.website.trim() || null,
      competitors: next.competitors,
      ai_prompts: next.ai_prompts,
      tracked_searches: next.tracked_searches,
      updated_at: new Date().toISOString(),
    });
    setSavedNote(error ? error.message : "Saved");
    window.setTimeout(() => setSavedNote(null), 1500);
  }

  async function saveLanguages(next: { primary: string; secondary: string[] }) {
    const clean = { primary: next.primary, secondary: next.secondary.filter((code, i, all) => code !== next.primary && all.indexOf(code) === i) };
    setLanguages(clean);
    const { error } = await supabaseClient.from("seo_report_settings").upsert({
      client_id: clientId,
      primary_language: clean.primary,
      secondary_languages: clean.secondary,
      updated_at: new Date().toISOString(),
    });
    setSavedNote(error ? error.message : "Saved");
    window.setTimeout(() => setSavedNote(null), 1500);
  }

  async function saveGbpLocation(next: { name: string; title: string } | null) {
    setGbpLocation(next);
    const { error } = await supabaseClient.from("seo_report_settings").upsert({
      client_id: clientId,
      gbp_location: next?.name ?? null,
      gbp_location_title: next?.title ?? null,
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

  function addTracked(items: Tracked[]) {
    const cur = latest.current;
    const have = new Set(cur.tracked_searches.map((t) => t.q.toLowerCase()));
    const fresh = items.map((t) => ({ q: t.q.trim(), page: t.page.trim() })).filter((t) => t.q && !have.has(t.q.toLowerCase()));
    if (fresh.length) void save({ ...cur, tracked_searches: [...cur.tracked_searches, ...fresh] });
  }

  async function suggestTracked() {
    setSuggestingTracked(true);
    setTrackedError(null);
    try {
      const { data } = await supabaseClient.auth.getSession();
      const res = await fetch(`/api/seo/${clientId}/suggest-tracked`, { method: "POST", headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` } });
      const payload = (await res.json().catch(() => ({}))) as { searches?: Tracked[]; error?: string };
      if (!res.ok) throw new Error(payload.error ?? "Could not suggest keywords");
      setTrackedSuggestions(payload.searches ?? []);
    } catch (e) {
      setTrackedError(e instanceof Error ? e.message : "Could not suggest keywords");
    }
    setSuggestingTracked(false);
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

      {/* Article languages: the article editor's Website tab shows one tab per language, primary first. */}
      <section className={`${card} divide-y divide-slate-100 !p-0`}>
        {([
          { key: "primary", title: "Primary language", hint: "Articles are written in this first. Its title and content are required.", codes: [languages.primary] },
          { key: "secondary", title: "Secondary languages", hint: "Each article is also filled in these, with its own meta title and description.", codes: languages.secondary },
        ] as const).map((row) => (
          <div key={row.key} className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center">
            <div className="sm:w-72 sm:shrink-0">
              <p className="text-sm font-medium text-slate-900">{row.title}</p>
              <p className="text-xs text-slate-500">{row.hint}</p>
            </div>
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              {row.codes.map((code) => (
                <span key={code} className="inline-flex h-8 items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900">
                  {languageName(code)}
                  {row.key === "secondary" && (
                    <button
                      type="button"
                      onClick={() => void saveLanguages({ ...languages, secondary: languages.secondary.filter((c) => c !== code) })}
                      aria-label={`Remove ${languageName(code)}`}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
              {row.codes.length === 0 && <span className="text-sm text-slate-400">None, {languageName(languages.primary)} only</span>}
            </div>
            <div className="sm:ml-auto">
              <LanguagePicker
                single={row.key === "primary"}
                selected={[...row.codes]}
                exclude={row.key === "secondary" ? [languages.primary] : []}
                onChange={(codes) =>
                  void saveLanguages(row.key === "primary" ? { primary: codes[0] ?? languages.primary, secondary: languages.secondary } : { ...languages, secondary: codes })
                }
              />
            </div>
          </div>
        ))}
      </section>

      {/* Google connection */}
      <section className={`${card} flex flex-wrap items-center gap-4`}>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white">
          <svg className="h-6 w-6" viewBox="0 0 48 48" aria-hidden>
            <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z" />
            <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
            <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
            <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
          </svg>
        </span>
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
          {google?.connection && google.businessProfileError ? (
            <p className="mt-1 text-xs text-rose-600">Business Profile: {/scope|insufficient|reconnect/i.test(google.businessProfileError) ? "Reconnect Google and allow Business Profile access, so Cream can post articles to clients' profiles." : google.businessProfileError}</p>
          ) : null}
          {message && <p className="mt-1 text-xs text-rose-600">{message}</p>}
        </div>
        {google?.connection && !google.errors?.length && !google.businessProfileError ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-green-200 bg-green-50 px-4 py-2 text-sm font-semibold text-green-700">
            <span className="h-2 w-2 rounded-full bg-green-600" />
            Connected
          </span>
        ) : google !== null ? (
          <button type="button" onClick={() => void connectGoogle()} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
            {google.connection ? "Reconnect Google" : "Connect Google"}
          </button>
        ) : null}
      </section>

      {/* Website and properties */}
      <section className={card}>
        <p className="mb-3 text-sm font-semibold text-slate-900">Website and Google properties</p>
        <div className="grid gap-3 lg:grid-cols-3">
          <div>
            <FieldLabel text="Search Console property" filled={Boolean(settings.gsc_property.trim())} />
            {google?.searchConsole.length ? (
              <SearchSelect
                value={settings.gsc_property || null}
                options={[...google.searchConsole].map((p) => p.siteUrl).sort((a, b) => a.replace(/^(sc-domain:|https?:\/\/(www\.)?)/, "").localeCompare(b.replace(/^(sc-domain:|https?:\/\/(www\.)?)/, "")))}
                onChange={(value) => void save({ ...settings, gsc_property: value ?? "", website: settings.website.trim() || siteFromProperty(value ?? "") })}
                placeholder="Search properties"
                emptyLabel="Choose…"
                ariaLabel="Search Console property"
                allowCustom={false}
                className={input}
              />
            ) : (
              <input
                className={input}
                value={settings.gsc_property}
                onChange={(e) => setSettings({ ...settings, gsc_property: e.target.value })}
                onBlur={() => void save({ ...settings, website: settings.website.trim() || siteFromProperty(settings.gsc_property) })}
                placeholder="sc-domain:creamcrm.io"
              />
            )}
          </div>
          <div>
            <FieldLabel text="GA4 property" filled={Boolean(settings.ga4_property_id.trim())} />
            {google?.analytics.length ? (
              <SearchSelect
                value={google.analytics.find((p) => p.id === settings.ga4_property_id) ? `${google.analytics.find((p) => p.id === settings.ga4_property_id)!.name} (${settings.ga4_property_id})` : settings.ga4_property_id || null}
                options={[...google.analytics].sort((a, b) => a.name.localeCompare(b.name)).map((p) => `${p.name} (${p.id})`)}
                onChange={(value) => void save({ ...settings, ga4_property_id: value?.match(/\((\d+)\)$/)?.[1] ?? "" })}
                placeholder="Search properties"
                emptyLabel="Choose…"
                ariaLabel="GA4 property"
                allowCustom={false}
                className={input}
              />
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
          <div>
            <FieldLabel text="Website" filled={Boolean(settings.website.trim())} />
            <input
              className={input}
              value={settings.website}
              onChange={(e) => setSettings({ ...settings, website: e.target.value })}
              onBlur={() => void save(settings)}
              placeholder="https://creamcrm.io/"
            />
            <p className="mt-1 text-xs text-slate-500">Filled from the Search Console property. Change it only if the live site is elsewhere.</p>
          </div>
          <div className="lg:col-span-3">
            <FieldLabel text="Google Business Profile" filled={Boolean(gbpLocation)} />
            {google?.businessProfile?.length ? (
              <SearchSelect
                value={gbpLocation ? labelForLocation(google.businessProfile.find((l) => l.name === gbpLocation.name) ?? { ...gbpLocation, address: "" }) : null}
                options={google.businessProfile.map(labelForLocation)}
                onChange={(value) => {
                  const picked = google.businessProfile?.find((l) => labelForLocation(l) === value);
                  void saveGbpLocation(picked ? { name: picked.name, title: picked.title } : null);
                }}
                placeholder="Search profiles"
                emptyLabel="Choose…"
                ariaLabel="Google Business Profile"
                allowCustom={false}
                className={input}
              />
            ) : (
              <p className="rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm text-slate-500">
                {gbpLocation ? `${gbpLocation.title}. ` : ""}
                {google === null ? "Checking…" : "No profiles yet. Ask the client to add production@mutant.ae as a manager of their Business Profile, then reconnect Google."}
              </p>
            )}
            <p className="mt-1 text-xs text-slate-500">Cream posts this client&apos;s articles here from the Google Business Profile tab of each article.</p>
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

        {/* Tracked searches */}
        <section className={`${card} lg:col-span-2`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Tracked keywords <span className="font-normal text-slate-500">({settings.tracked_searches.length} of about 40)</span>
              </p>
              <p className="mb-3 text-xs text-slate-500">The money keywords reported every month as how many are in Google&apos;s top 10 and top 3. English and Arabic, each with the page that should rank.</p>
            </div>
            <button type="button" disabled={suggestingTracked} onClick={() => void suggestTracked()} className="shrink-0 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">
              {suggestingTracked ? "Reading the website and searches…" : "Suggest keywords"}
            </button>
          </div>
          {trackedError && <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{trackedError}</p>}
          {trackedSuggestions && (
            <div className="mb-3 rounded-xl border border-dashed border-brand-olive/50 bg-slate-50 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-600">Suggested from the website and its Search Console searches. Add the ones you want.</p>
                <div className="flex shrink-0 gap-3">
                  {trackedSuggestions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        addTracked(trackedSuggestions);
                        setTrackedSuggestions([]);
                      }}
                      className="text-xs font-semibold text-brand-olive hover:underline"
                    >
                      Add all
                    </button>
                  )}
                  <button type="button" onClick={() => setTrackedSuggestions(null)} className="text-xs font-semibold text-slate-500 hover:text-slate-800">
                    Close
                  </button>
                </div>
              </div>
              <ul className="max-h-80 space-y-1.5 overflow-y-auto">
                {trackedSuggestions.map((t) => (
                  <li key={t.q} className="flex items-center gap-3 rounded-lg bg-white px-3 py-2">
                    <span className="min-w-0 flex-1 text-sm text-slate-900" dir="auto">
                      {t.q}
                      <span className="block truncate text-xs text-slate-500" dir="ltr">
                        {t.page}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        addTracked([t]);
                        setTrackedSuggestions((items) => (items ?? []).filter((x) => x.q !== t.q));
                      }}
                      className="shrink-0 rounded-full bg-brand-brown px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
                    >
                      + Add
                    </button>
                  </li>
                ))}
                {trackedSuggestions.length === 0 && <li className="text-sm text-slate-400">All added.</li>}
              </ul>
            </div>
          )}
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              addTracked([{ q: newTracked, page: newTrackedPage }]);
              setNewTracked("");
              setNewTrackedPage("");
            }}
          >
            <input className={input} value={newTracked} onChange={(e) => setNewTracked(e.target.value)} placeholder="crm software dubai" dir="auto" />
            <input className={input} value={newTrackedPage} onChange={(e) => setNewTrackedPage(e.target.value)} placeholder="Page that should rank (https://…)" />
            <button type="submit" aria-label="Add tracked keyword" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-brown text-lg font-semibold text-white hover:opacity-90">
              +
            </button>
          </form>
          <ol className="mt-3 grid gap-2 md:grid-cols-2">
            {settings.tracked_searches.map((t, i) => (
              <li key={t.q} className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2">
                <span className="w-5 shrink-0 text-xs font-semibold text-slate-400">{i + 1}</span>
                <span className="min-w-0 flex-1 text-sm text-slate-900" dir="auto">
                  {t.q}
                  {t.page && (
                    <span className="block truncate text-xs text-slate-500" dir="ltr">
                      {t.page.replace(/^https?:\/\/(www\.)?/, "")}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  aria-label="Remove tracked keyword"
                  onClick={() => void save({ ...latest.current, tracked_searches: latest.current.tracked_searches.filter((x) => x.q !== t.q) })}
                  className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                >
                  ✕
                </button>
              </li>
            ))}
            {settings.tracked_searches.length === 0 && <li className="text-sm text-slate-400">No tracked keywords yet. Click Suggest keywords.</li>}
          </ol>
        </section>

        {/* AI questions */}
        <section className={card}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">AI questions</p>
              <p className="mb-3 text-xs text-slate-500">Asked every month to check whether AI answers name the client.</p>
            </div>
            <button type="button" disabled={suggesting} onClick={() => void suggestQuestions()} className="shrink-0 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">
              {suggesting ? "Reading the website and report data…" : "Suggest questions"}
            </button>
          </div>
          {suggestError && <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{suggestError}</p>}
          {suggestions && (
            <div className="mb-3 rounded-xl border border-dashed border-brand-olive/50 bg-slate-50 p-3">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-600">Suggested from this client&apos;s website, searches, tracked searches and AI report data. Add the ones you want.</p>
                <button type="button" onClick={() => setSuggestions(null)} className="text-xs font-semibold text-slate-500 hover:text-slate-800">
                  Close
                </button>
              </div>
              <ul className="space-y-1.5">
                {suggestions.map((q) => (
                  <li key={q} className="flex items-center gap-3 rounded-lg bg-white px-3 py-2">
                    <span className="min-w-0 flex-1 text-sm text-slate-900" dir="auto">
                      {q}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSuggestions((items) => (items ?? []).filter((x) => x !== q));
                        if (!latest.current.ai_prompts.includes(q)) void save({ ...latest.current, ai_prompts: [...latest.current.ai_prompts, q] });
                      }}
                      className="shrink-0 rounded-full bg-brand-brown px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
                    >
                      + Add
                    </button>
                  </li>
                ))}
                {suggestions.length === 0 && <li className="text-sm text-slate-400">All added.</li>}
              </ul>
            </div>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addQuestion();
            }}
          >
            <input className={input} value={newQuestion} onChange={(e) => setNewQuestion(e.target.value)} placeholder="What is the best CRM for agencies in Dubai?" />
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

    </div>
  );
}
