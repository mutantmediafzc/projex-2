"use client";

import { useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";

type PublicLink = {
  id: string;
  token: string;
  link_type: "content_review" | "report";
  expires_at: string | null;
  created_at: string;
};

type Props = {
  projectId: string;
  projectName: string;
};

const DURATIONS = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
];

function linkUrl(token: string) {
  return `${window.location.origin}/social-media/view/${token}`;
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** Share Calendar: links that let a client see this calendar without logging in to Cream. */
export default function ClientAccess({ projectId, projectName }: Props) {
  const [links, setLinks] = useState<PublicLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(30);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [nowMs] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    supabaseClient
      .from("social_public_links")
      .select("id, token, link_type, expires_at, created_at")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        if (cancelled) return;
        setLinks((data as PublicLink[]) ?? []);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  async function copy(link: PublicLink) {
    try {
      await navigator.clipboard.writeText(linkUrl(link.token));
      setCopiedId(link.id);
      setTimeout(() => setCopiedId((current) => (current === link.id ? null : current)), 2000);
    } catch {
      setError("Couldn't copy. Open the link and copy it from the address bar.");
    }
  }

  async function createLink() {
    setError(null);
    setCreating(true);
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + days);
    const { data, error: insertError } = await supabaseClient
      .from("social_public_links")
      .insert({ project_id: projectId, link_type: "content_review", expires_at: expiresAt.toISOString() })
      .select("id, token, link_type, expires_at, created_at")
      .single();
    setCreating(false);
    if (insertError || !data) {
      setError("Couldn't create the link. Try again.");
      return;
    }
    const link = data as PublicLink;
    setLinks((prev) => [link, ...prev]);
    void copy(link);
  }

  async function removeLink(id: string) {
    await supabaseClient.from("social_public_links").delete().eq("id", id);
    setLinks((prev) => prev.filter((link) => link.id !== id));
    setConfirmId(null);
  }

  const isExpired = (link: PublicLink) => Boolean(link.expires_at && new Date(link.expires_at).getTime() < nowMs);
  const active = links.filter((link) => !isExpired(link));
  const expired = links.filter(isExpired);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">Share calendar</h2>
        <p className="text-sm text-slate-500">
          Create a link {projectName ? `${projectName} can` : "the client can"} open without logging in. They see this calendar&apos;s posts month by month and can approve a post or ask for changes. Nothing
          else in Cream is visible to them.
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-900">New link</p>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <p className="mb-1.5 text-xs font-medium text-slate-600">Works for</p>
            <div className="flex overflow-hidden rounded-lg border border-slate-300">
              {DURATIONS.map((option) => (
                <button
                  key={option.days}
                  type="button"
                  onClick={() => setDays(option.days)}
                  aria-pressed={days === option.days}
                  className={`h-10 px-4 text-sm font-medium ${days === option.days ? "bg-brand-olive text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          <button type="button" onClick={() => void createLink()} disabled={creating} className="h-10 rounded-full bg-brand-brown px-5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {creating ? "Creating..." : "Create and copy link"}
          </button>
        </div>
        {error && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-900">Links</p>
          <span className="text-xs text-slate-500">{active.length} working</span>
        </div>
        {loading ? (
          <p className="px-5 py-6 text-sm text-slate-500">Loading</p>
        ) : links.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-500">No links yet. Create one above and send it to the client.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase tracking-wide text-slate-900">
                <th className="px-5 py-2.5">Link</th>
                <th className="px-3 py-2.5">Created</th>
                <th className="px-3 py-2.5">Works until</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-5 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[...active, ...expired].map((link) => {
                const dead = isExpired(link);
                return (
                  <tr key={link.id} className={dead ? "text-slate-400" : "text-slate-900"}>
                    <td className="max-w-[260px] px-5 py-3">
                      <span className="block truncate font-mono text-xs">/social-media/view/{link.token.slice(0, 8)}…</span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">{formatDate(link.created_at)}</td>
                    <td className="whitespace-nowrap px-3 py-3">{link.expires_at ? formatDate(link.expires_at) : "No end date"}</td>
                    <td className="px-3 py-3">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${dead ? "bg-slate-100 text-slate-500" : "bg-green-100 text-green-800"}`}>{dead ? "Expired" : "Working"}</span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right">
                      {confirmId === link.id ? (
                        <span className="inline-flex items-center gap-2 text-xs">
                          <span className="text-rose-700">Stop this link?</span>
                          <button type="button" onClick={() => void removeLink(link.id)} className="rounded-full bg-rose-600 px-3 py-1 font-semibold text-white hover:bg-rose-700">
                            Delete
                          </button>
                          <button type="button" onClick={() => setConfirmId(null)} className="rounded-full border border-slate-300 px-3 py-1 font-semibold text-slate-700">
                            Keep
                          </button>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-3 text-xs font-semibold">
                          {!dead && (
                            <>
                              <button type="button" onClick={() => void copy(link)} className="text-brand-olive hover:underline">
                                {copiedId === link.id ? "Copied" : "Copy"}
                              </button>
                              <a href={`/social-media/view/${link.token}`} target="_blank" rel="noopener noreferrer" className="text-brand-olive hover:underline">
                                Open
                              </a>
                            </>
                          )}
                          <button type="button" onClick={() => setConfirmId(link.id)} className="text-slate-500 hover:text-rose-600">
                            Delete
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
