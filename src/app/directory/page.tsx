"use client";

import { useEffect, useMemo, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";

type Person = {
  id: string;
  username: string | null;
  full_name: string | null;
  job_title: string | null;
  email: string | null;
  mobile: string | null;
  linkedin_url: string | null;
  avatar_url: string | null;
};

function initials(name: string | null) {
  const parts = (name || "?").trim().split(/\s+/);
  return `${parts[0]?.[0] ?? ""}${parts.length > 1 ? parts[parts.length - 1][0] : ""}`.toUpperCase();
}

/** wa.me wants digits only, with the country code. */
function whatsappLink(mobile: string) {
  return `https://wa.me/${mobile.replace(/[^0-9]/g, "")}`;
}

function Avatar({ person }: { person: Person }) {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-olive text-xs font-semibold text-white">
      {person.avatar_url ? <img src={person.avatar_url} alt="" className="h-full w-full object-cover" /> : initials(person.full_name)}
    </span>
  );
}

function Missing() {
  return <span className="text-slate-400">Not added</span>;
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard.writeText(value).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }).catch(() => {});
      }}
      className="text-xs font-medium text-slate-500 hover:text-brand-olive"
      aria-label={`Copy ${label}`}
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

function MobileCell({ mobile }: { mobile: string | null }) {
  if (!mobile) return <Missing />;
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <a href={`tel:${mobile.replace(/\s/g, "")}`} className="whitespace-nowrap text-slate-900 hover:text-brand-olive">{mobile}</a>
      <a href={whatsappLink(mobile)} target="_blank" rel="noreferrer" className="text-xs font-medium text-brand-olive hover:underline">WhatsApp</a>
    </span>
  );
}

function LinkedInCell({ url }: { url: string | null }) {
  if (!url) return <Missing />;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="font-medium text-brand-olive hover:underline">View profile</a>
  );
}

export default function DirectoryPage() {
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabaseClient.auth.getSession();
      const token = data.session?.access_token;
      const res = await fetch("/api/directory", { headers: { Authorization: `Bearer ${token ?? ""}` } }).catch(() => null);
      const json = res ? await res.json().catch(() => null) : null;
      if (cancelled) return;
      if (!res?.ok || !json) setError(json?.error || "Could not load the directory.");
      else setPeople(json.people);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return people;
    return people.filter((p) =>
      [p.full_name, p.username, p.job_title, p.email, p.mobile].some((v) => v?.toLowerCase().includes(q)),
    );
  }, [people, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-baseline gap-3">
            <h1 className="text-2xl font-semibold text-slate-900">Directory</h1>
            <span className="text-lg text-slate-400">{loading ? "" : people.length}</span>
          </div>
          <p className="mt-1 text-sm text-slate-500">Everyone on the team and how to reach them. Update your own details on your Profile.</p>
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, job title, email or number"
          className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none sm:w-80"
        />
      </div>

      {error ? (
        <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>
      ) : loading ? (
        <p className="py-10 text-center text-sm text-slate-500">Loading the directory…</p>
      ) : filtered.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-500">No one matches “{search}”.</p>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-hidden rounded-2xl border border-brand-hairline bg-white md:block">
            <table className="w-full text-left text-sm">
              {/* Same header style as Projects: white row, dark uppercase labels. */}
              <thead className="bg-white">
                <tr>
                  <th className="border-b border-slate-200 px-4 py-3">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-900">Name</span>
                  </th>
                  <th className="border-b border-slate-200 px-4 py-3">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-900">Job title</span>
                  </th>
                  <th className="border-b border-slate-200 px-4 py-3">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-900">Email</span>
                  </th>
                  <th className="border-b border-slate-200 px-4 py-3">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-900">Mobile</span>
                  </th>
                  <th className="border-b border-slate-200 px-4 py-3">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-900">LinkedIn</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-hairline">
                {filtered.map((p) => (
                  <tr key={p.id} className="align-middle hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar person={p} />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">{p.full_name || "Unnamed"}</p>
                          {p.username && <p className="truncate text-xs text-slate-500">@{p.username}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{p.job_title || <Missing />}</td>
                    <td className="px-4 py-3">
                      {p.email ? (
                        <span className="flex items-center gap-3">
                          <a href={`mailto:${p.email}`} className="text-slate-900 hover:text-brand-olive">{p.email}</a>
                          <CopyButton value={p.email} label="email" />
                        </span>
                      ) : <Missing />}
                    </td>
                    <td className="px-4 py-3"><MobileCell mobile={p.mobile} /></td>
                    <td className="px-4 py-3"><LinkedInCell url={p.linkedin_url} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Phone cards */}
          <div className="space-y-3 md:hidden">
            {filtered.map((p) => (
              <div key={p.id} className="rounded-2xl border border-brand-hairline bg-white p-4">
                <div className="flex items-center gap-3">
                  <Avatar person={p} />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{p.full_name || "Unnamed"}</p>
                    <p className="truncate text-xs text-slate-500">
                      {[p.username ? `@${p.username}` : null, p.job_title].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                </div>
                {/* Each label sits right above its value, like the rest of Cream's cards. */}
                <dl className="mt-3 grid grid-cols-1 gap-3 text-sm">
                  <div className="min-w-0">
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Email</dt>
                    <dd className="mt-0.5 truncate">{p.email ? <a href={`mailto:${p.email}`} className="text-slate-900">{p.email}</a> : <Missing />}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Mobile</dt>
                    <dd className="mt-0.5"><MobileCell mobile={p.mobile} /></dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">LinkedIn</dt>
                    <dd className="mt-0.5 truncate"><LinkedInCell url={p.linkedin_url} /></dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
