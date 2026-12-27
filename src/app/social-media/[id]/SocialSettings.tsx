"use client";

import { useCallback, useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import LinkedinTiktokSettings from "./LinkedinTiktokSettings";

type PageChoice = { id: string; name: string; instagram: { id: string; username: string } | null };
type Status = {
  configured: boolean;
  meta: {
    accountName: string | null;
    connectedAt: string | null;
    pageId: string | null;
    pageName: string | null;
    instagramId: string | null;
    instagramUsername: string | null;
    lastError: string | null;
    pages: PageChoice[];
  } | null;
};

const card = "rounded-2xl border border-slate-200 bg-white p-5";
const NOTES: Record<string, string> = {
  connected: "Connected. Facebook and Instagram are ready for this client.",
  "no-pages": "Signed in, but that Facebook login doesn't manage any Pages. Sign in with an account that is an admin of the client's Page.",
  denied: "The Facebook sign-in was cancelled.",
  expired: "The sign-in took too long. Try again.",
  failed: "Facebook didn't complete the connection. Try again.",
};

async function call(url: string, init: RequestInit = {}) {
  const { data } = await supabaseClient.auth.getSession();
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}`, ...(init.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? "Something went wrong");
  return body;
}

const words = (v: string) => v.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, " ").split(" ").filter((w) => w.length > 2);

/** The Page whose name best matches the client, so setup is usually one click. */
function suggestPage(pages: PageChoice[], clientName: string, currentId: string | null): PageChoice | null {
  const want = new Set(words(clientName));
  if (!want.size) return null;
  let best: PageChoice | null = null;
  let bestScore = 0;
  for (const p of pages) {
    if (p.id === currentId) continue;
    const have = words(`${p.name} ${p.instagram?.username ?? ""}`);
    const score = have.filter((w) => want.has(w)).length / Math.max(want.size, 1);
    if (score > bestScore) { best = p; bestScore = score; }
  }
  return bestScore >= 0.5 ? best : null;
}

function MetaLogo() {
  return (
    <svg className="h-6 w-6" viewBox="0 0 24 24" aria-hidden>
      <path fill="#1877F2" d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.26h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07z" />
    </svg>
  );
}

/**
 * Settings tab for a social client: the Facebook Page and Instagram account Cream publishes approved posts to.
 * Whoever connects must be an admin of the client's Page (the client, or Mutant's production login with access).
 */
export default function SocialSettings({ projectId, clientName }: { projectId: string; clientName: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [message, setMessage] = useState<string | null>(() => (typeof window === "undefined" ? null : NOTES[new URLSearchParams(window.location.search).get("meta") ?? ""] ?? null));
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    try {
      setStatus((await call(`/api/social-media/${projectId}/connections`)) as Status);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not load the connection");
    }
  }, [projectId]);

  useEffect(() => {
    // Loading on mount: the state updates happen after the awaited fetch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function connect() {
    setBusy(true);
    try {
      const { url } = (await call(`/api/social-media/${projectId}/connect`, { method: "POST" })) as { url: string };
      window.location.href = url;
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not start the Facebook sign-in");
      setBusy(false);
    }
  }

  async function pick(pageId: string) {
    setBusy(true);
    try {
      await call(`/api/social-media/${projectId}/connections`, { method: "PATCH", body: JSON.stringify({ pageId }) });
      setMessage("Saved.");
      setChoosing(false);
      setQuery("");
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    try {
      await call(`/api/social-media/${projectId}/connections`, { method: "DELETE" });
      setMessage("Disconnected. Posts for this client won't publish automatically.");
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not disconnect");
    } finally {
      setBusy(false);
    }
  }

  if (!status) return <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />;
  const meta = status.meta;
  const ready = Boolean(meta?.pageId);
  const showPicker = Boolean(meta && meta.pages.length > 0 && (!ready || choosing));
  const q = query.trim().toLowerCase();
  // Only matches are ever listed, never every Page the Facebook login manages.
  const pageList = q ? (meta?.pages ?? []).filter((p) => p.name.toLowerCase().includes(q) || (p.instagram?.username ?? "").toLowerCase().includes(q)).slice(0, 6) : [];
  const suggested = suggestPage(meta?.pages ?? [], clientName, meta?.pageId ?? null);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">Settings</h2>
        <p className="text-sm text-slate-500">The accounts Cream publishes this client&apos;s approved posts to.</p>
      </div>

      <section className={`${card} space-y-4`}>
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white">
            <MetaLogo />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">Facebook and Instagram</p>
            <p className="text-sm text-slate-500">
              {!status.configured
                ? "Cream's Meta app isn't set up yet, so accounts can't be connected."
                : ready
                  ? `Publishing to ${meta!.pageName}${meta!.instagramUsername ? ` and @${meta!.instagramUsername}` : " (no Instagram account is linked to this Page)"}.`
                  : meta
                    ? `Signed in as ${meta.accountName ?? "a Facebook user"}. Pick the client's Page below.`
                    : "Not connected. Sign in with a Facebook account that is an admin of the client's Page."}
            </p>
            {meta?.lastError && <p className="mt-1 text-xs text-rose-600">{meta.lastError}</p>}
            {message && <p className="mt-1 text-xs text-slate-600">{message}</p>}
          </div>
          {ready ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-green-200 bg-green-50 px-4 py-2 text-sm font-semibold text-green-700">
              <span className="h-2 w-2 rounded-full bg-green-600" />
              Connected
            </span>
          ) : null}
          {status.configured && (
            <button type="button" disabled={busy} onClick={() => void connect()} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">
              {meta ? "Reconnect" : "Connect Facebook and Instagram"}
            </button>
          )}
          {meta && (
            <button type="button" disabled={busy} onClick={() => void disconnect()} className="text-sm font-semibold text-slate-500 hover:text-rose-600 disabled:opacity-50">
              Disconnect
            </button>
          )}
        </div>

        {ready && meta && !choosing && (
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
              <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Facebook Page</span>
              <span className="block font-semibold text-slate-900">{meta.pageName}</span>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
              <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Instagram</span>
              <span className="block font-semibold text-slate-900">{meta.instagramUsername ? `@${meta.instagramUsername}` : "Not linked to this Page"}</span>
            </div>
            {meta.pages.length > 1 && (
              <button type="button" disabled={busy} onClick={() => setChoosing(true)} className="justify-self-start text-sm font-semibold text-slate-500 hover:text-slate-900 disabled:opacity-50">
                Change Page
              </button>
            )}
          </div>
        )}

        {showPicker && meta && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Choose {clientName}&apos;s Facebook Page</p>
              {ready && (
                <button type="button" onClick={() => { setChoosing(false); setQuery(""); }} className="text-sm font-semibold text-slate-500 hover:text-slate-900">
                  Cancel
                </button>
              )}
            </div>
            {suggested && !q && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-brand-olive bg-brand-olive-tint px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <span className="block font-semibold text-slate-900">{suggested.name}</span>
                  <span className="block text-xs text-slate-500">{suggested.instagram ? `Instagram: @${suggested.instagram.username}` : "No Instagram linked"}</span>
                </div>
                <button type="button" disabled={busy} onClick={() => void pick(suggested.id)} className="rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50">
                  Use this Page
                </button>
              </div>
            )}
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={suggested ? "Not this one? Search for the Page by name" : "Search for the Page by name"}
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm text-slate-900 outline-none focus:border-brand-olive"
            />
            {q && (
              <div className="space-y-2">
                {pageList.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={busy || p.id === meta.pageId}
                    onClick={() => void pick(p.id)}
                    className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-sm hover:bg-slate-50 disabled:opacity-50"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-slate-900">{p.name}</span>
                      <span className="block text-xs text-slate-500">{p.instagram ? `Instagram: @${p.instagram.username}` : "No Instagram linked"}</span>
                    </span>
                    <span className="text-sm font-semibold text-slate-500">{p.id === meta.pageId ? "Connected" : "Use"}</span>
                  </button>
                ))}
                {pageList.length === 0 && <p className="text-sm text-slate-500">No Page matches.</p>}
              </div>
            )}
          </div>
        )}

        <div className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
          Posts publish automatically when <strong>Publish automatically</strong> is ticked on the post, the client has approved it (For Publishing), and its date and time
          (Dubai) arrive. Every platform on the post whose account is connected here goes out from Cream (Facebook, Instagram, LinkedIn, TikTok); any other is still published by the team.
        </div>
      </section>

      <LinkedinTiktokSettings projectId={projectId} clientName={clientName} />
    </div>
  );
}
