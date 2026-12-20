"use client";

import { useEffect, useState, type ReactNode } from "react";
import { supabaseClient } from "@/lib/supabaseClient";

type PublicLink = {
  id: string;
  token: string;
  link_type?: "content_review" | "report";
  expires_at: string | null;
  created_at: string;
};

type Props = {
  projectId: string;
  projectName: string;
  /** Where the public page lives: social calendars use /social-media/view, SEO & GEO uses /seo/view. */
  viewPath?: string;
  /** What the client reviews, for the description ("post" or "article"). */
  itemNoun?: string;
  /** project_share_links for a main project's timeline (Web & App Development); social_public_links otherwise. */
  table?: "social_public_links" | "project_share_links";
  heading?: string;
  description?: ReactNode;
};


function linkUrl(token: string, viewPath: string) {
  return `${window.location.origin}${viewPath}/${token}`;
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** Share Calendar: links that let a client see this calendar without logging in to Cream. */
export default function ClientAccess({ projectId, projectName, viewPath = "/social-media/view", itemNoun = "post", table = "social_public_links", heading = "Share calendar", description }: Props) {
  const linkFields = table === "social_public_links" ? "id, token, link_type, expires_at, created_at" : "id, token, expires_at, created_at";
  const [links, setLinks] = useState<PublicLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    supabaseClient
      .from(table)
      .select(linkFields)
      .eq("project_id", projectId)
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        if (cancelled) return;
        setLinks((data as PublicLink[] | null) ?? []);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, table, linkFields]);

  async function copy(link: PublicLink) {
    try {
      await navigator.clipboard.writeText(linkUrl(link.token, viewPath));
      setCopiedId(link.id);
      setTimeout(() => setCopiedId((current) => (current === link.id ? null : current)), 2000);
    } catch {
      setError("Couldn't copy. Open the link and copy it from the address bar.");
    }
  }

  async function createLink() {
    setError(null);
    setCreating(true);
    const { data, error: insertError } = await supabaseClient
      .from(table)
      .insert(table === "social_public_links" ? { project_id: projectId, link_type: "content_review", expires_at: null } : { project_id: projectId })
      .select(linkFields)
      .single();
    setCreating(false);
    if (insertError || !data) {
      setError("Couldn't create the link. Try again.");
      return;
    }
    const link = data as unknown as PublicLink;
    setLinks((prev) => [link, ...prev]);
    void copy(link);
  }

  /** Turns a link off straight away. The row stays so the team can see it was revoked. */
  async function revokeLink(id: string) {
    const now = new Date().toISOString();
    const { error: updateError } = await supabaseClient.from(table).update({ expires_at: now }).eq("id", id);
    if (updateError) {
      setError("Couldn't revoke the link. Try again.");
      return;
    }
    setLinks((prev) => prev.map((link) => (link.id === id ? { ...link, expires_at: now } : link)));
    setNowMs(Date.parse(now) + 1000);
    setConfirmId(null);
  }

  async function removeLink(id: string) {
    await supabaseClient.from(table).delete().eq("id", id);
    setLinks((prev) => prev.filter((link) => link.id !== id));
  }

  const isExpired = (link: PublicLink) => Boolean(link.expires_at && Date.parse(link.expires_at) <= nowMs);
  const active = links.filter((link) => !isExpired(link));
  const expired = links.filter(isExpired);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">{heading}</h2>
        <p className="text-sm text-slate-500">
          {description ?? (
            <>
          Create a link {projectName ? `${projectName} can` : "the client can"} open without logging in. It stays open until you revoke it. They see this calendar&apos;s {itemNoun}s month by month and can approve {itemNoun === "article" ? "an" : "a"} {itemNoun} or ask for changes. Nothing
          else in Cream is visible to them.
            </>
          )}
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-900">New link</p>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void createLink()} disabled={creating} className="h-10 rounded-full bg-brand-brown px-5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {creating ? "Creating..." : "Create and copy link"}
          </button>
          <p className="text-xs text-slate-500">Links stay open until you revoke them.</p>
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
                      <span className="block truncate font-mono text-xs">{viewPath}/{link.token.slice(0, 8)}…</span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">{formatDate(link.created_at)}</td>
                    <td className="px-3 py-3">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${dead ? "bg-slate-100 text-slate-500" : "bg-green-100 text-green-800"}`}>{dead ? `Revoked ${link.expires_at ? formatDate(link.expires_at) : ""}` : "Working"}</span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right">
                      {confirmId === link.id ? (
                        <span className="inline-flex items-center gap-2 text-xs">
                          <span className="text-rose-700">The client loses access straight away.</span>
                          <button type="button" onClick={() => void revokeLink(link.id)} className="rounded-full bg-rose-600 px-3 py-1 font-semibold text-white hover:bg-rose-700">
                            Revoke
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
                              <a href={`${viewPath}/${link.token}`} target="_blank" rel="noopener noreferrer" className="text-brand-olive hover:underline">
                                Open
                              </a>
                            </>
                          )}
                          {dead ? (
                            <button type="button" onClick={() => void removeLink(link.id)} className="text-slate-500 hover:text-rose-600">
                              Remove
                            </button>
                          ) : (
                            <button type="button" onClick={() => setConfirmId(link.id)} className="text-rose-600 hover:underline">
                              Revoke
                            </button>
                          )}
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
