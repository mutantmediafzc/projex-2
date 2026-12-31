"use client";

import { useUrlParam } from "@/lib/useUrlParam";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { supabaseClient } from "@/lib/supabaseClient";

type Submission = {
  id: string;
  company: string | null;
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone_country_code: string | null;
  mobile: string | null;
  mobile_with_country_code: string | null;
  brand_brief: Record<string, unknown>;
  objectives: Record<string, unknown>;
  challenges: Record<string, unknown>;
  current_marketing_activities: Record<string, unknown>;
  goals: Record<string, unknown>;
  service_requirements: Record<string, unknown>;
  question_answers: QuestionAnswer[];
  metadata: Record<string, unknown>;
  created_at: string;
};

type QuestionAnswer = {
  id: string;
  sectionKey: string;
  sectionTitle: string;
  question: string;
  answer: unknown;
};

function labelize(key: string) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/^./, (c) => c.toUpperCase());
}

function renderValue(value: unknown) {
  if (Array.isArray(value)) return value.join(", ") || "—";
  if (value === null || value === undefined || value === "") return "—";
  return String(value);
}

function FieldList({ entries }: { entries: { key: string; label: string; value: unknown }[] }) {
  const shown = entries.filter((entry) => renderValue(entry.value) !== "—");
  if (shown.length === 0) return <p className="text-sm text-slate-400">No answers.</p>;
  return (
    <dl className="space-y-3">
      {shown.map((entry) => (
        <div key={entry.key}>
          <dt className="text-xs text-slate-500">{entry.label}</dt>
          <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm text-slate-900">{renderValue(entry.value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function fromRecord(data: Record<string, unknown> | null | undefined) {
  return Object.entries(data || {}).map(([key, value]) => ({ key, label: labelize(key), value }));
}

function formatDate(value: string, withTime = false) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return withTime
    ? date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", hour12: true, minute: "2-digit" }).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase())
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function initials(text: string) {
  return (
    text
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase())
      .join("") || "?"
  );
}

const BRIEFING_FORM_URL = "https://www.mutant.ae/forms/brand-briefing-form";

type ViewKey = "all" | "month";
const MONTH_MS = 30 * 86_400_000;

/** Timestamp 30 days ago (module helper keeps render pure). */
function thirtyDaysAgo() {
  return Date.now() - MONTH_MS;
}

/** The Brand Briefs tab: briefs submitted through the brand briefing form. */
export default function BrandBriefs() {
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [view, setView] = useUrlParam<ViewKey>("view", "all", ["all", "month"]);
  const [selected, setSelected] = useState<Submission | null>(null);
  const [showFormDetails, setShowFormDetails] = useState(false);
  const [copied, setCopied] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [me, setMe] = useState<{ name: string; username: string | null } | null>(null);

  const authFetch = useCallback(async (url: string) => {
    const { data } = await supabaseClient.auth.getSession();
    const token = data.session?.access_token;
    return fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  }, []);

  async function openLink() {
    setCopied(false);
    setLinkOpen(true);
    if (me) return;
    const { data: auth } = await supabaseClient.auth.getUser();
    if (!auth?.user) return;
    const { data } = await supabaseClient.from("users").select("full_name, username").eq("id", auth.user.id).maybeSingle();
    setMe({ name: (data?.full_name as string | null) || auth.user.email || "You", username: (data?.username as string | null) ?? null });
  }

  const personalLink = me?.username ? `${BRIEFING_FORM_URL}?ref=${encodeURIComponent(me.username)}` : BRIEFING_FORM_URL;

  useEffect(() => {
    let active = true;
    authFetch("/api/brand-briefing-form-fetch")
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Unable to load submissions");
        if (!active) return;
        const rows = (payload.submissions || []) as Submission[];
        setSubmissions(rows);
        // ?id=<submission> (from a notification) opens that submission.
        const openId = new URLSearchParams(window.location.search).get("id");
        const target = openId ? rows.find((row) => row.id === openId) : null;
        if (target) setSelected(target);
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "Unable to load submissions");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authFetch]);

  useEffect(() => {
    if (!selected) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setSelected(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  const since = useMemo(() => thirtyDaysAgo(), []);

  const searched = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return submissions;
    return submissions.filter((submission) =>
      [submission.company, submission.full_name, submission.email].filter(Boolean).some((field) => field!.toLowerCase().includes(query)),
    );
  }, [submissions, search]);

  const counts = useMemo(
    () => ({ all: searched.length, month: searched.filter((submission) => new Date(submission.created_at).getTime() >= since).length }),
    [searched, since],
  );

  const visible = useMemo(
    () => (view === "month" ? searched.filter((submission) => new Date(submission.created_at).getTime() >= since) : searched),
    [searched, view, since],
  );

  const selectedQuestionSections = useMemo(() => {
    const sections = new Map<string, { title: string; entries: QuestionAnswer[] }>();
    for (const entry of selected?.question_answers || []) {
      const current = sections.get(entry.sectionKey);
      if (current) current.entries.push(entry);
      else sections.set(entry.sectionKey, { title: entry.sectionTitle, entries: [entry] });
    }
    return Array.from(sections.values());
  }, [selected]);

  const legacySections = selected
    ? [
        ["Brand brief", selected.brand_brief],
        ["Objectives", selected.objectives],
        ["Challenges", selected.challenges],
        ["Current marketing activities", selected.current_marketing_activities],
        ["Goals", selected.goals],
        ["Service requirements", selected.service_requirements],
      ].filter(([, data]) => Object.keys((data as Record<string, unknown>) || {}).length > 0) as [string, Record<string, unknown>][]
    : [];

  const phoneDigits = selected?.mobile_with_country_code?.replace(/\D/g, "") ?? "";
  const th = "whitespace-nowrap border-b border-slate-200 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-900";
  const td = "border-b border-slate-100 px-4 py-2.5 text-slate-700";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">{loading ? "" : `${submissions.length} ${submissions.length === 1 ? "brief" : "briefs"} submitted through the brand briefing form.`}</p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void openLink()}
            className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50"
          >
            Copy link
          </button>
          <a
            href={BRIEFING_FORM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
          >
            Open the form
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M15 3h6v6" />
              <path d="M10 14 21 3" />
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
            </svg>
          </a>
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 scrollbar-hide">
        {([
          ["all", "All briefs"],
          ["month", "Last 30 days"],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setView(key)}
            className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${
              view === key ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {label} <span className="text-slate-400">{loading ? "" : counts[key]}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">Briefs submitted through the brand briefing form.</p>
        <div className="relative">
          <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.35-4.35" />
          </svg>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search briefs"
            className="h-9 w-72 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-olive focus:outline-none"
          />
        </div>
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className={`${th} sticky left-0 z-10 min-w-[280px] border-r bg-white`}>Company</th>
                <th className={th}>Email</th>
                <th className={th}>Mobile</th>
                <th className={th}>Submitted</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 5 }).map((_, index) => (
                  <tr key={index}>
                    <td colSpan={4} className="border-b border-slate-100 px-4 py-3">
                      <div className="h-4 w-1/2 animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : visible.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-12 text-center text-sm text-slate-500">
                    No briefs here.
                  </td>
                </tr>
              ) : (
                visible.map((submission) => (
                  <tr
                    key={submission.id}
                    onClick={() => {
                      setSelected(submission);
                      setShowFormDetails(false);
                    }}
                    className="group cursor-pointer hover:bg-slate-50"
                  >
                    <td className="sticky left-0 z-10 border-b border-r border-slate-200 bg-white px-4 py-2.5 group-hover:bg-slate-50">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-olive-tint text-xs font-bold text-brand-brown">
                          {initials(submission.company || submission.full_name || "?")}
                        </span>
                        <div className="min-w-0">
                          <span className="block truncate font-medium text-slate-900">{submission.company || "No company given"}</span>
                          <span className="block truncate text-xs text-slate-500">{submission.full_name || "No name"}</span>
                        </div>
                      </div>
                    </td>
                    <td className={`${td} max-w-[260px] truncate`}>{submission.email || <span className="text-slate-400">None</span>}</td>
                    <td className={`${td} whitespace-nowrap`}>{submission.mobile_with_country_code || <span className="text-slate-400">None</span>}</td>
                    <td className={`${td} whitespace-nowrap text-slate-500`}>{formatDate(submission.created_at)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selected &&
        createPortal(
          <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 sm:p-6" onClick={(event) => event.target === event.currentTarget && setSelected(null)}>
            <div className="flex h-full w-full max-w-xl flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[92vh] sm:rounded-2xl" role="dialog" aria-label="Brand brief">
              <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-olive-tint text-sm font-bold text-brand-brown">
                    {initials(selected.company || selected.full_name || "?")}
                  </span>
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-semibold text-slate-900">{selected.company || selected.full_name || "Brand brief"}</h2>
                    <p className="text-xs text-slate-500">Submitted {formatDate(selected.created_at, true)}</p>
                  </div>
                </div>
                <button type="button" onClick={() => setSelected(null)} className="rounded-lg p-2 text-xl leading-none text-slate-500 hover:bg-slate-100" aria-label="Close">
                  ×
                </button>
              </div>

              <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
                <section className="rounded-xl border border-slate-200 p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-900">Contact</h3>
                  <p className="mt-2 font-medium text-slate-900">{selected.full_name || "No name given"}</p>
                  {selected.email && (
                    <a href={`mailto:${selected.email}`} className="block truncate text-sm text-slate-600 hover:text-brand-olive hover:underline">
                      {selected.email}
                    </a>
                  )}
                  {selected.mobile_with_country_code && <p className="text-sm text-slate-600">{selected.mobile_with_country_code}</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {selected.email && (
                      <a href={`mailto:${selected.email}`} className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                        Email
                      </a>
                    )}
                    {phoneDigits && (
                      <>
                        <a href={`tel:+${phoneDigits}`} className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                          Call
                        </a>
                        <a
                          href={`https://wa.me/${phoneDigits}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                        >
                          WhatsApp
                        </a>
                      </>
                    )}
                  </div>
                </section>

                {selectedQuestionSections.length > 0
                  ? selectedQuestionSections.map((section) => (
                      <section key={section.title}>
                        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-900">{section.title}</h3>
                        <FieldList entries={section.entries.map((entry) => ({ key: entry.id, label: entry.question, value: entry.answer }))} />
                      </section>
                    ))
                  : legacySections.map(([title, data]) => (
                      <section key={title}>
                        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-900">{title}</h3>
                        <FieldList entries={fromRecord(data)} />
                      </section>
                    ))}

                {Object.keys(selected.metadata || {}).length > 0 && (
                  <section className="border-t border-slate-200 pt-4">
                    <button type="button" onClick={() => setShowFormDetails((open) => !open)} className="text-sm font-semibold text-brand-olive hover:underline">
                      {showFormDetails ? "Hide form details" : "Show form details"}
                    </button>
                    {showFormDetails && (
                      <div className="mt-3">
                        <FieldList entries={fromRecord(selected.metadata)} />
                      </div>
                    )}
                  </section>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
      {linkOpen && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 p-4" onClick={(event) => event.target === event.currentTarget && setLinkOpen(false)}>
          <div role="dialog" aria-label="Your brand briefing link" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Brand briefing link</h2>
                <p className="mt-1 text-sm text-slate-600">
                  {me ? (
                    <>
                      For <span className="font-semibold text-slate-900">{me.name}</span>. When the client submits the form, you get a notification.
                    </>
                  ) : (
                    "Loading your link..."
                  )}
                </p>
              </div>
              <button type="button" onClick={() => setLinkOpen(false)} aria-label="Close" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            {me && !me.username && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Your profile has no username yet, so this is the general link and no one will be notified.</p>}
            <input
              readOnly
              value={personalLink}
              onFocus={(event) => event.target.select()}
              className="mt-4 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setLinkOpen(false)} className="rounded-full px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
                Close
              </button>
              <button
                type="button"
                disabled={!me}
                onClick={() => {
                  void navigator.clipboard?.writeText(personalLink).then(() => {
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 2000);
                  });
                }}
                className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40"
              >
                {copied ? "Link copied" : "Copy link"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
