"use client";

import { useCallback, useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { formatDay } from "@/components/DateRangePicker";

/** Search Console's reports beyond Performance: URL inspection, Pages, Sitemaps, Core Web Vitals and HTTPS. */

const n = (v: number | null | undefined) => (v == null ? "–" : Math.round(v).toLocaleString("en-GB"));
const path = (url: string) => {
  try {
    return decodeURIComponent(new URL(url).pathname) || "/";
  } catch {
    return url;
  }
};
const when = (iso: string | null | undefined) => (iso ? formatDay(iso.slice(0, 10)) : "–");

async function call<T>(projectId: string, query: string, init?: RequestInit): Promise<T> {
  const { data: session } = await supabaseClient.auth.getSession();
  const res = await fetch(`/api/seo/${projectId}/search-console${query}`, {
    ...init,
    headers: { Authorization: `Bearer ${session.session?.access_token ?? ""}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? "Couldn't read Search Console.");
  return body;
}

/** Loads one view when first shown; `reload` runs it again. */
function useView<T>(projectId: string, query: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    if (!query) return;
    setLoading(true);
    setError(null);
    try {
      setData(await call<T>(projectId, query));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read Search Console.");
    } finally {
      setLoading(false);
    }
  }, [projectId, query]);
  return { data, error, loading, load };
}

export function Panel({ title, note, action, children }: { title: string; note?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-[24px] border border-[#ECEAE4] bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pb-2 pt-5 md:px-6">
        <div>
          <p className="text-[17px] font-semibold tracking-[-0.015em] text-[#111111]">{title}</p>
          {note && <p className="mt-0.5 text-[13px] text-[#6B6A65]">{note}</p>}
        </div>
        {action}
      </div>
      <div className="px-5 pb-5 pt-3 md:px-6">{children}</div>
    </div>
  );
}

const Loading = ({ label }: { label: string }) => <p className="py-10 text-center text-sm text-slate-500">{label}</p>;
const Failed = ({ error }: { error: string }) => <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>;
const Button = ({ onClick, children, disabled }: { onClick: () => void; children: React.ReactNode; disabled?: boolean }) => (
  <button type="button" onClick={onClick} disabled={disabled} className="rounded-full border border-slate-200 px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
    {children}
  </button>
);
const Pill = ({ tone, children }: { tone: "good" | "warn" | "bad" | "neutral"; children: React.ReactNode }) => (
  <span
    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
      tone === "good" ? "bg-green-100 text-green-800" : tone === "warn" ? "bg-amber-100 text-amber-800" : tone === "bad" ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600"
    }`}
  >
    {children}
  </span>
);

// ── URL inspection ───────────────────────────────────────────────────────────

type Inspection = {
  url: string;
  verdict: string;
  coverageState: string;
  indexingState: string | null;
  robotsTxtState: string | null;
  pageFetchState: string | null;
  lastCrawlTime: string | null;
  crawledAs: string | null;
  googleCanonical: string | null;
  userCanonical: string | null;
  sitemaps: string[];
  referringUrls: string[];
  richResults: { verdict: string; items: { type: string; issues: string[] }[] } | null;
  link: string | null;
};

const READABLE: Record<string, string> = {
  PASS: "URL is on Google",
  PARTIAL: "URL is on Google, with issues",
  FAIL: "URL is not on Google",
  NEUTRAL: "URL is not on Google",
  INDEXING_ALLOWED: "Allowed",
  BLOCKED_BY_META_TAG: "Blocked by noindex tag",
  BLOCKED_BY_HTTP_HEADER: "Blocked by X-Robots-Tag header",
  BLOCKED_BY_ROBOTS_TXT: "Blocked by robots.txt",
  ALLOWED: "Allowed",
  DISALLOWED: "Blocked",
  SUCCESSFUL: "Successful",
  SOFT_404: "Soft 404",
  NOT_FOUND: "Not found (404)",
  ACCESS_DENIED: "Access denied",
  SERVER_ERROR: "Server error (5xx)",
  REDIRECT_ERROR: "Redirect error",
  MOBILE: "Googlebot smartphone",
  DESKTOP: "Googlebot desktop",
};
const readable = (v: string | null | undefined) => (v ? READABLE[v] ?? v.replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase()) : "–");

export function UrlInspection({ projectId }: { projectId: string }) {
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<Inspection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function inspect(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = await call<{ result: Inspection }>(projectId, "", { method: "POST", body: JSON.stringify({ url }) });
      setResult(body.result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't inspect the page.");
    } finally {
      setBusy(false);
    }
  }

  const ok = result?.verdict === "PASS";
  const rows: [string, React.ReactNode][] = result
    ? [
        ["Page indexing", result.coverageState],
        ["Indexing allowed?", readable(result.indexingState)],
        ["Crawl allowed?", readable(result.robotsTxtState)],
        ["Page fetch", readable(result.pageFetchState)],
        ["Last crawl", result.lastCrawlTime ? new Date(result.lastCrawlTime).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "–"],
        ["Crawled as", readable(result.crawledAs)],
        ["User-declared canonical", result.userCanonical ?? "None"],
        ["Google-selected canonical", result.googleCanonical ?? "–"],
        ["Sitemaps", result.sitemaps.length ? result.sitemaps.join(", ") : "None detected"],
        ["Referring page", result.referringUrls[0] ?? "None detected"],
      ]
    : [];

  return (
    <div className="space-y-5">
      <form onSubmit={inspect} className="flex gap-2">
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="Inspect any URL on this site, e.g. https://www.example.com/page"
          className="min-w-0 flex-1 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-[#111111]"
        />
        <button type="submit" disabled={busy || !url.trim()} className="rounded-full bg-[#111111] px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {busy ? "Inspecting…" : "Inspect"}
        </button>
      </form>
      {error && <Failed error={error} />}
      {result && (
        <Panel
          title={readable(result.verdict)}
          note={result.url}
          action={
            result.link ? (
              <a href={result.link} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[color:var(--g-3b6e1f)] hover:underline">
                Open in Search Console
              </a>
            ) : undefined
          }
        >
          <div className="mb-4 flex items-center gap-2">
            <Pill tone={ok ? "good" : result.verdict === "PARTIAL" ? "warn" : "bad"}>{ok ? "Indexed" : result.verdict === "PARTIAL" ? "Indexed, with issues" : "Not indexed"}</Pill>
          </div>
          <dl className="divide-y divide-slate-100 text-sm">
            {rows.map(([label, value]) => (
              <div key={label} className="grid gap-1 py-2.5 sm:grid-cols-[14rem_1fr]">
                <dt className="text-slate-500">{label}</dt>
                <dd className="break-all text-slate-900">{value}</dd>
              </div>
            ))}
          </dl>
          {result.richResults && (
            <div className="mt-5">
              <p className="text-sm font-semibold text-slate-900">Enhancements</p>
              {result.richResults.items.map((item) => (
                <div key={item.type} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-slate-800">{item.type}</span>
                  <Pill tone={item.issues.length ? "warn" : "good"}>{item.issues.length ? `${item.issues.length} issue${item.issues.length > 1 ? "s" : ""}` : "Valid"}</Pill>
                  {item.issues.map((issue) => (
                    <span key={issue} className="text-xs text-amber-700">
                      {issue}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}

// ── Pages ────────────────────────────────────────────────────────────────────

type PagesData = {
  inSitemaps: number;
  checked: number;
  indexed: number;
  groups: { indexed: boolean; reason: string; urls: string[] }[];
  failed: { url: string; error: string }[];
};

export function PagesReport({ projectId }: { projectId: string }) {
  const [limit, setLimit] = useState(100);
  const view = useView<PagesData>(projectId, `?view=pages&limit=${limit}`);
  const [open, setOpen] = useState<string | null>(null);
  const d = view.data;
  const notIndexed = d ? d.checked - d.indexed : 0;

  return (
    <Panel
      title="Page indexing"
      note="Search Console has no API for this report, so Cream inspects the pages listed in the site's sitemaps, one by one, and groups them the same way."
      action={
        <div className="flex items-center gap-2">
          <select value={limit} onChange={(e) => setLimit(Number(e.target.value))} className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs">
            {[50, 100, 200, 300].map((v) => (
              <option key={v} value={v}>
                Check {v} pages
              </option>
            ))}
          </select>
          <Button onClick={() => void view.load()} disabled={view.loading}>
            {view.loading ? "Checking…" : d ? "Check again" : "Check pages"}
          </Button>
        </div>
      }
    >
      {view.error && <Failed error={view.error} />}
      {view.loading && <Loading label="Inspecting pages with Google… this takes up to a minute." />}
      {!view.loading && !d && !view.error && <Loading label="Press Check pages to inspect the pages in the sitemaps." />}
      {d && !view.loading && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs text-slate-500">Not indexed</p>
              <p className="text-2xl font-semibold tabular-nums text-slate-900">{n(notIndexed)}</p>
            </div>
            <div className="rounded-xl bg-green-50 p-4">
              <p className="text-xs text-green-800">Indexed</p>
              <p className="text-2xl font-semibold tabular-nums text-green-900">{n(d.indexed)}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs text-slate-500">Checked</p>
              <p className="text-2xl font-semibold tabular-nums text-slate-900">
                {n(d.checked)} <span className="text-sm font-normal text-slate-500">of {n(d.inSitemaps)} in sitemaps</span>
              </p>
            </div>
          </div>
          {d.checked > 0 && (
            <div className="flex h-2 overflow-hidden rounded-full bg-slate-200">
              <div className="bg-green-600" style={{ width: `${(d.indexed / d.checked) * 100}%` }} />
            </div>
          )}
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
                <th className="py-2">Status</th>
                <th className="py-2">Reason</th>
                <th className="py-2 text-right">Pages</th>
              </tr>
            </thead>
            <tbody>
              {d.groups.map((g) => {
                const key = `${g.indexed}|${g.reason}`;
                return (
                  <FragmentRows key={key} open={open === key} onToggle={() => setOpen(open === key ? null : key)} group={g} />
                );
              })}
            </tbody>
          </table>
          {d.failed.length > 0 && <p className="text-xs text-amber-700">{d.failed.length} pages couldn&apos;t be inspected (Google&apos;s daily limit or a timeout). Check again later.</p>}
        </div>
      )}
    </Panel>
  );
}

function FragmentRows({ group, open, onToggle }: { group: PagesData["groups"][number]; open: boolean; onToggle: () => void }) {
  return (
    <>
      <tr className="cursor-pointer border-b border-slate-100 hover:bg-slate-50" onClick={onToggle}>
        <td className="py-2.5">
          <Pill tone={group.indexed ? "good" : "bad"}>{group.indexed ? "Indexed" : "Not indexed"}</Pill>
        </td>
        <td className="py-2.5 text-slate-800">{group.reason}</td>
        <td className="py-2.5 text-right tabular-nums text-slate-900">
          {n(group.urls.length)} <span className="text-slate-400">{open ? "▴" : "▾"}</span>
        </td>
      </tr>
      {open && (
        <tr className="border-b border-slate-100 bg-slate-50">
          <td colSpan={3} className="px-3 py-2">
            <ul className="max-h-64 space-y-1 overflow-y-auto text-xs">
              {group.urls.map((u) => (
                <li key={u}>
                  <a href={u} target="_blank" rel="noreferrer" className="break-all text-slate-700 hover:text-[color:var(--g-3b6e1f)] hover:underline">
                    {u}
                  </a>
                </li>
              ))}
            </ul>
          </td>
        </tr>
      )}
    </>
  );
}

// ── Sitemaps ─────────────────────────────────────────────────────────────────

type SitemapRow = {
  path: string;
  type: string;
  lastSubmitted: string | null;
  lastDownloaded: string | null;
  isPending: boolean;
  isSitemapsIndex: boolean;
  warnings: number;
  errors: number;
  submitted: number;
};

export function useSitemaps(projectId: string) {
  const view = useView<{ property: string; sitemaps: SitemapRow[] }>(projectId, "?view=sitemaps");
  const { load } = view;
  useEffect(() => {
    void load();
  }, [load]);
  return view;
}

export function SitemapsReport({ projectId }: { projectId: string }) {
  const view = useSitemaps(projectId);
  const rows = view.data?.sitemaps ?? [];
  return (
    <Panel title="Submitted sitemaps" note={view.data ? `Property: ${view.data.property}` : undefined}>
      {view.error && <Failed error={view.error} />}
      {view.loading && !view.data && <Loading label="Reading sitemaps…" />}
      {view.data && !rows.length && <p className="text-sm text-slate-500">No sitemaps submitted for this property.</p>}
      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
                <th className="py-2 pr-3">Sitemap</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">Submitted</th>
                <th className="py-2 pr-3">Last read</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Discovered pages</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.path} className="border-b border-slate-100 last:border-0">
                  <td className="max-w-[22rem] truncate py-2.5 pr-3">
                    <a href={s.path} target="_blank" rel="noreferrer" className="text-slate-800 hover:text-[color:var(--g-3b6e1f)] hover:underline" title={s.path}>
                      {path(s.path)}
                    </a>
                  </td>
                  <td className="py-2.5 pr-3 text-slate-600">{s.isSitemapsIndex ? "Sitemap index" : "Sitemap"}</td>
                  <td className="py-2.5 pr-3 text-slate-600">{when(s.lastSubmitted)}</td>
                  <td className="py-2.5 pr-3 text-slate-600">{when(s.lastDownloaded)}</td>
                  <td className="py-2.5 pr-3">
                    {s.isPending ? (
                      <Pill tone="neutral">Pending</Pill>
                    ) : s.errors ? (
                      <Pill tone="bad">{s.errors} errors</Pill>
                    ) : s.warnings ? (
                      <Pill tone="warn">{s.warnings} warnings</Pill>
                    ) : (
                      <Pill tone="good">Success</Pill>
                    )}
                  </td>
                  <td className="py-2.5 text-right tabular-nums text-slate-900">{n(s.submitted)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

// ── Core Web Vitals ──────────────────────────────────────────────────────────

type Metric = { p75: number | null; good: number; needsImprovement: number; poor: number } | null;
type Vitals = { origin: string; formFactor: string; period: { first: string; last: string } | null; lcp: Metric; inp: Metric; cls: Metric } | null;
type VitalsData = { origin: string; missingKey?: boolean; phone?: Vitals; desktop?: Vitals };

// Google's thresholds: good up to the first number, poor above the second.
const THRESHOLDS = { lcp: [2500, 4000], inp: [200, 500], cls: [0.1, 0.25] } as const;
type Key = keyof typeof THRESHOLDS;
const LABELS: Record<Key, string> = { lcp: "Largest Contentful Paint (LCP)", inp: "Interaction to Next Paint (INP)", cls: "Cumulative Layout Shift (CLS)" };
const showValue = (key: Key, v: number | null) => (v == null ? "–" : key === "cls" ? v.toFixed(2) : key === "lcp" ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`);
const rate = (key: Key, v: number | null): "good" | "warn" | "bad" | "neutral" => (v == null ? "neutral" : v <= THRESHOLDS[key][0] ? "good" : v <= THRESHOLDS[key][1] ? "warn" : "bad");
const RATE_LABEL = { good: "Good", warn: "Needs improvement", bad: "Poor", neutral: "No data" };

/** Overall status for a device: the worst of its three metrics, as Search Console rates a URL. */
export function vitalsStatus(v: Vitals | undefined): "good" | "warn" | "bad" | "neutral" {
  if (!v) return "neutral";
  const rates = (["lcp", "inp", "cls"] as Key[]).map((k) => rate(k, v[k]?.p75 ?? null)).filter((r) => r !== "neutral");
  if (!rates.length) return "neutral";
  return rates.includes("bad") ? "bad" : rates.includes("warn") ? "warn" : "good";
}

export function useVitals(projectId: string) {
  const view = useView<VitalsData>(projectId, "?view=vitals");
  const { load } = view;
  useEffect(() => {
    void load();
  }, [load]);
  return view;
}

export function VitalsReport({ projectId }: { projectId: string }) {
  const view = useVitals(projectId);
  const d = view.data;
  return (
    <div className="space-y-5">
      {view.error && <Failed error={view.error} />}
      {view.loading && !d && <Loading label="Reading Chrome field data…" />}
      {d?.missingKey && (
        <Panel title="Core Web Vitals" note={d.origin}>
          <p className="text-sm text-slate-700">
            Core Web Vitals come from the Chrome UX Report API, which needs an API key. Create one in Google Cloud (project Cream, API: Chrome UX Report API) and add it in Vercel as <code className="rounded bg-slate-100 px-1">CRUX_API_KEY</code>.
          </p>
        </Panel>
      )}
      {d && !d.missingKey &&
        ([
          ["Mobile", d.phone],
          ["Desktop", d.desktop],
        ] as const).map(([label, v]) => (
          <Panel
            key={label}
            title={label}
            note={v?.period ? `Real Chrome users, 28 days to ${formatDay(v.period.last)} · ${d.origin}` : d.origin}
            action={<Pill tone={vitalsStatus(v ?? undefined)}>{RATE_LABEL[vitalsStatus(v ?? undefined)]}</Pill>}
          >
            {!v ? (
              <p className="text-sm text-slate-500">Not enough Chrome traffic on {label.toLowerCase()} for Google to report this site yet.</p>
            ) : (
              <div className="grid gap-5 md:grid-cols-3">
                {(["lcp", "inp", "cls"] as Key[]).map((k) => {
                  const m = v[k];
                  const r = rate(k, m?.p75 ?? null);
                  return (
                    <div key={k}>
                      <p className="text-xs text-slate-500">{LABELS[k]}</p>
                      <p className={`mt-1 text-2xl font-semibold tabular-nums ${r === "good" ? "text-green-700" : r === "warn" ? "text-amber-600" : r === "bad" ? "text-rose-600" : "text-slate-400"}`}>
                        {showValue(k, m?.p75 ?? null)}
                      </p>
                      {m && (
                        <>
                          <div className="mt-2 flex h-2 overflow-hidden rounded-full">
                            <div className="bg-green-600" style={{ width: `${m.good * 100}%` }} />
                            <div className="bg-amber-400" style={{ width: `${m.needsImprovement * 100}%` }} />
                            <div className="bg-rose-500" style={{ width: `${m.poor * 100}%` }} />
                          </div>
                          <p className="mt-1 text-[11px] text-slate-500">
                            {Math.round(m.good * 100)}% good · {Math.round(m.needsImprovement * 100)}% needs improvement · {Math.round(m.poor * 100)}% poor
                          </p>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        ))}
    </div>
  );
}

// ── HTTPS ────────────────────────────────────────────────────────────────────

type HttpsData = {
  origin: string;
  inSitemaps: number;
  httpsUrls: number;
  httpUrls: string[];
  httpRedirects: boolean;
  httpStatus: number | null;
  httpLocation: string | null;
  httpsStatus: number | null;
};

export function useHttps(projectId: string) {
  const view = useView<HttpsData>(projectId, "?view=https");
  const { load } = view;
  useEffect(() => {
    void load();
  }, [load]);
  return view;
}

export function HttpsReport({ projectId }: { projectId: string }) {
  const view = useHttps(projectId);
  const d = view.data;
  const allHttps = d ? d.httpUrls.length === 0 : false;
  return (
    <Panel title="HTTPS" note={d?.origin}>
      {view.error && <Failed error={view.error} />}
      {view.loading && !d && <Loading label="Checking HTTPS…" />}
      {d && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl bg-green-50 p-4">
              <p className="text-xs text-green-800">HTTPS pages</p>
              <p className="text-2xl font-semibold tabular-nums text-green-900">{n(d.httpsUrls)}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs text-slate-500">Non-HTTPS pages</p>
              <p className="text-2xl font-semibold tabular-nums text-slate-900">{n(d.httpUrls.length)}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs text-slate-500">Pages in sitemaps</p>
              <p className="text-2xl font-semibold tabular-nums text-slate-900">{n(d.inSitemaps)}</p>
            </div>
          </div>
          <ul className="space-y-2 text-sm">
            <li className="flex items-center gap-2">
              <Pill tone={d.httpsStatus && d.httpsStatus < 400 ? "good" : "bad"}>{d.httpsStatus && d.httpsStatus < 400 ? "Pass" : "Fail"}</Pill>
              The home page answers over HTTPS{d.httpsStatus ? ` (${d.httpsStatus})` : ""}.
            </li>
            <li className="flex items-center gap-2">
              <Pill tone={d.httpRedirects ? "good" : "bad"}>{d.httpRedirects ? "Pass" : "Fail"}</Pill>
              http:// redirects to https://{d.httpLocation ? ` (${d.httpStatus} to ${d.httpLocation})` : d.httpStatus ? ` (answers ${d.httpStatus} without redirecting)` : ""}.
            </li>
            <li className="flex items-center gap-2">
              <Pill tone={allHttps ? "good" : "bad"}>{allHttps ? "Pass" : "Fail"}</Pill>
              Every page in the sitemaps uses https://.
            </li>
          </ul>
          {d.httpUrls.length > 0 && (
            <ul className="max-h-48 space-y-1 overflow-y-auto rounded-xl bg-slate-50 p-3 text-xs">
              {d.httpUrls.map((u) => (
                <li key={u} className="break-all text-slate-700">
                  {u}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Panel>
  );
}
