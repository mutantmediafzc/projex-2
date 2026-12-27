"use client";

import { useCallback, useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";

type Org = { id: string; name: string };
type Status = {
  linkedin?: { configured: boolean; connection: { orgId: string | null; orgName: string | null; orgs: Org[]; lastError: string | null } | null };
  tiktok?: { configured: boolean; connection: { username: string | null; displayName: string | null; lastError: string | null } | null };
  youtube?: { configured: boolean; connection: { handle: string | null; channelName: string | null; channelId: string | null; lastError: string | null } | null };
};

type Provider = "linkedin" | "tiktok" | "youtube";

const card = "rounded-2xl border border-slate-200 bg-white p-5";

const NOTES: Record<string, Record<string, string>> = {
  linkedin: {
    connected: "Connected. Choose the client's LinkedIn Page below if it isn't picked yet.",
    "no-pages": "Signed in, but that LinkedIn login isn't an admin of any Page. Sign in with an admin of the client's Page.",
    denied: "The LinkedIn sign-in was cancelled.",
    expired: "The sign-in took too long. Try again.",
    failed: "LinkedIn didn't complete the connection. Try again.",
  },
  tiktok: {
    connected: "Connected. TikTok is ready for this client.",
    denied: "The TikTok sign-in was cancelled.",
    expired: "The sign-in took too long. Try again.",
    failed: "TikTok didn't complete the connection. Try again.",
  },
  youtube: {
    connected: "Connected. Videos on this client's posts will upload to this channel.",
    "no-channel": "That Google account has no YouTube channel. Connect again and pick the client's channel on Google's screen.",
    "no-scope": "Google didn't give Cream permission to upload. Connect again and tick the YouTube boxes on Google's screen.",
    denied: "The Google sign-in was cancelled.",
    expired: "The sign-in took too long. Try again.",
    failed: "YouTube didn't complete the connection. Try again.",
  },
};

async function call(url: string, init: RequestInit = {}) {
  const { data } = await supabaseClient.auth.getSession();
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}`, ...(init.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? "Something went wrong");
  return body;
}

const words = (v: string) => v.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, " ").split(" ").filter((w) => w.length > 2);

function suggestOrg(orgs: Org[], clientName: string, currentId: string | null): Org | null {
  const want = new Set(words(clientName));
  if (!want.size) return null;
  let best: Org | null = null;
  let bestScore = 0;
  for (const o of orgs) {
    if (o.id === currentId) continue;
    const score = words(o.name).filter((w) => want.has(w)).length / want.size;
    if (score > bestScore) {
      best = o;
      bestScore = score;
    }
  }
  return bestScore >= 0.5 ? best : null;
}

function LinkedinLogo() {
  return (
    <svg className="h-6 w-6" viewBox="0 0 24 24" aria-hidden>
      <path fill="#0A66C2" d="M20.45 20.45h-3.56v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.34V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z" />
    </svg>
  );
}

function DropboxLogo() {
  return (
    <svg className="h-6 w-6" viewBox="0 0 24 24" aria-hidden>
      <path fill="#0061FF" d="M6 1.8 0 5.6l6 3.9 6-3.9zm12 0-6 3.8 6 3.9 6-3.9zM0 13.3l6 3.9 6-3.9-6-3.8zm18-3.8-6 3.8 6 3.9 6-3.9zM6 18.4l6 3.8 6-3.8-6-3.9z" />
    </svg>
  );
}

const DROPBOX_NOTES: Record<string, string> = {
  connected: "Connected. Cream can now read creatives from Dropbox for every client.",
  denied: "The Dropbox sign-in was cancelled.",
  expired: "The sign-in took too long. Try again.",
  failed: "Dropbox didn't complete the connection. Try again.",
};

function YoutubeLogo() {
  return (
    <svg className="h-6 w-6" viewBox="0 0 24 24" aria-hidden>
      <path fill="#FF0000" d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8z" />
      <path fill="#fff" d="M9.6 15.6 15.8 12 9.6 8.4z" />
    </svg>
  );
}

function TiktokLogo() {
  return (
    <svg className="h-6 w-6" viewBox="0 0 24 24" aria-hidden>
      <path fill="#111" d="M19.6 6.7a4.8 4.8 0 0 1-3.8-4.2V2h-3.4v13.4a2.9 2.9 0 1 1-2-2.8V9.1a6.3 6.3 0 1 0 5.4 6.3V8.6a8.2 8.2 0 0 0 4.8 1.5V6.7h-1z" />
    </svg>
  );
}

/** LinkedIn Page, TikTok account and YouTube channel cards on a social client's Settings tab. */
export default function LinkedinTiktokSettings({ projectId, clientName }: { projectId: string; clientName: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Record<string, string | null>>(() => {
    if (typeof window === "undefined") return {} as Record<string, string | null>;
    const q = new URLSearchParams(window.location.search);
    return {
      linkedin: NOTES.linkedin[q.get("linkedin") ?? ""] ?? null,
      tiktok: NOTES.tiktok[q.get("tiktok") ?? ""] ?? null,
      youtube: NOTES.youtube[q.get("youtube") ?? ""] ?? null,
    };
  });
  const [dropbox, setDropbox] = useState<{ connected: boolean; account: string | null } | null>(null);
  const [dropboxNote] = useState<string | null>(() =>
    typeof window === "undefined" ? null : DROPBOX_NOTES[new URLSearchParams(window.location.search).get("dropbox") ?? ""] ?? null,
  );
  const [choosing, setChoosing] = useState(false);
  const [query, setQuery] = useState("");
  const note = (provider: string, text: string | null) => setMessages((m) => ({ ...m, [provider]: text }));

  const load = useCallback(async () => {
    try {
      setStatus((await call(`/api/social-media/${projectId}/connections`)) as Status);
    } catch {
      setStatus({});
    }
  }, [projectId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    void call("/api/dropbox/status")
      .then((d) => setDropbox(d as { connected: boolean; account: string | null }))
      .catch(() => setDropbox({ connected: false, account: null }));
  }, [load]);

  async function connectDropbox() {
    setBusy(true);
    try {
      const back = `${window.location.pathname}?tab=settings`;
      const { url } = (await call("/api/dropbox/connect", { method: "POST", body: JSON.stringify({ back }) })) as { url: string };
      window.location.href = url;
    } catch {
      setBusy(false);
    }
  }

  async function connect(provider: Provider) {
    setBusy(true);
    try {
      const { url } = (await call(`/api/social-media/${projectId}/connect`, { method: "POST", body: JSON.stringify({ provider }) })) as { url: string };
      window.location.href = url;
    } catch (e) {
      note(provider, e instanceof Error ? e.message : "Could not start the sign-in");
      setBusy(false);
    }
  }

  async function disconnect(provider: Provider) {
    setBusy(true);
    try {
      await call(`/api/social-media/${projectId}/connections?provider=${provider}`, { method: "DELETE" });
      note(provider, "Disconnected. Posts for this client won't publish there automatically.");
      await load();
    } catch (e) {
      note(provider, e instanceof Error ? e.message : "Could not disconnect");
    } finally {
      setBusy(false);
    }
  }

  async function pickOrg(orgId: string) {
    setBusy(true);
    try {
      await call(`/api/social-media/${projectId}/connections`, { method: "PATCH", body: JSON.stringify({ provider: "linkedin", orgId }) });
      note("linkedin", "Saved.");
      setChoosing(false);
      setQuery("");
      await load();
    } catch (e) {
      note("linkedin", e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  if (!status) return <div className="h-32 animate-pulse rounded-2xl bg-slate-100" />;
  const li = status.linkedin;
  const liConn = li?.connection ?? null;
  const liReady = Boolean(liConn?.orgId);
  const orgs = liConn?.orgs ?? [];
  const showPicker = Boolean(liConn && orgs.length > 0 && (!liReady || choosing));
  const q = query.trim().toLowerCase();
  const orgMatches = q ? orgs.filter((o) => o.name.toLowerCase().includes(q)).slice(0, 6) : [];
  const suggested = suggestOrg(orgs, clientName, liConn?.orgId ?? null);
  const tt = status.tiktok;
  const ttConn = tt?.connection ?? null;
  const yt = status.youtube;
  const ytConn = yt?.connection ?? null;

  const connectedPill = (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-green-200 bg-green-50 px-4 py-2 text-sm font-semibold text-green-700">
      <span className="h-2 w-2 rounded-full bg-green-600" />
      Connected
    </span>
  );
  const button = "rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50";
  const link = "text-sm font-semibold text-slate-500 hover:text-rose-600 disabled:opacity-50";

  return (
    <div className="space-y-4">
      <section className={`${card} space-y-4`}>
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white">
            <DropboxLogo />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">Dropbox (all clients)</p>
            <p className="text-sm text-slate-500">
              {dropbox?.connected
                ? `Cream reads creatives from Dropbox as ${dropbox.account ?? "the connected team member"}, so team-only links publish too.`
                : "Not connected. Mutant's Dropbox links are team-only, so Cream needs a team member's Dropbox to send creatives to Facebook, Instagram, TikTok, LinkedIn and YouTube."}
            </p>
            {dropboxNote && <p className="mt-1 text-xs text-slate-600">{dropboxNote}</p>}
          </div>
          {dropbox?.connected && connectedPill}
          {dropbox && (
            <button type="button" disabled={busy} onClick={() => void connectDropbox()} className={button}>
              {dropbox.connected ? "Reconnect" : "Connect Dropbox"}
            </button>
          )}
        </div>
      </section>

      <section className={`${card} space-y-4`}>
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white">
            <LinkedinLogo />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">LinkedIn</p>
            <p className="text-sm text-slate-500">
              {!li?.configured
                ? "Cream's LinkedIn app is waiting for LinkedIn's approval, so Pages can't be connected yet."
                : liReady
                  ? `Publishing to ${liConn!.orgName}. LinkedIn Articles still go out by hand; posts, images, carousels and videos publish automatically.`
                  : liConn
                    ? "Signed in. Choose the client's LinkedIn Page below."
                    : "Not connected. Sign in with a LinkedIn account that is an admin of the client's Page."}
            </p>
            {liConn?.lastError && <p className="mt-1 text-xs text-rose-600">{liConn.lastError}</p>}
            {messages.linkedin && <p className="mt-1 text-xs text-slate-600">{messages.linkedin}</p>}
          </div>
          {liReady && connectedPill}
          {li?.configured && (
            <button type="button" disabled={busy} onClick={() => void connect("linkedin")} className={button}>
              {liConn ? "Reconnect" : "Connect LinkedIn"}
            </button>
          )}
          {liConn && (
            <button type="button" disabled={busy} onClick={() => void disconnect("linkedin")} className={link}>
              Disconnect
            </button>
          )}
        </div>

        {liReady && !choosing && (
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
              <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">LinkedIn Page</span>
              <span className="block font-semibold text-slate-900">{liConn!.orgName}</span>
            </div>
            {orgs.length > 1 && (
              <button type="button" disabled={busy} onClick={() => setChoosing(true)} className="justify-self-start text-sm font-semibold text-slate-500 hover:text-slate-900 disabled:opacity-50">
                Change Page
              </button>
            )}
          </div>
        )}

        {showPicker && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Choose {clientName}&apos;s LinkedIn Page</p>
              {liReady && (
                <button type="button" onClick={() => { setChoosing(false); setQuery(""); }} className="text-sm font-semibold text-slate-500 hover:text-slate-900">
                  Cancel
                </button>
              )}
            </div>
            {suggested && !q && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-brand-olive bg-brand-olive-tint px-4 py-3 text-sm">
                <span className="min-w-0 flex-1 font-semibold text-slate-900">{suggested.name}</span>
                <button type="button" disabled={busy} onClick={() => void pickOrg(suggested.id)} className="rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50">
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
                {orgMatches.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    disabled={busy || o.id === liConn?.orgId}
                    onClick={() => void pickOrg(o.id)}
                    className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-sm hover:bg-slate-50 disabled:opacity-50"
                  >
                    <span className="min-w-0 flex-1 font-semibold text-slate-900">{o.name}</span>
                    <span className="text-sm font-semibold text-slate-500">{o.id === liConn?.orgId ? "Connected" : "Use"}</span>
                  </button>
                ))}
                {orgMatches.length === 0 && <p className="text-sm text-slate-500">No Page matches.</p>}
              </div>
            )}
          </div>
        )}
      </section>

      <section className={`${card} space-y-4`}>
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white">
            <TiktokLogo />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">TikTok</p>
            <p className="text-sm text-slate-500">
              {!tt?.configured
                ? "Cream's TikTok app isn't set up yet, so accounts can't be connected."
                : ttConn
                  ? `Publishing to ${ttConn.username ? `@${ttConn.username}` : ttConn.displayName ?? "the client's TikTok"}.`
                  : "Not connected. Sign in with the client's TikTok account."}
            </p>
            {ttConn?.lastError && <p className="mt-1 text-xs text-rose-600">{ttConn.lastError}</p>}
            {messages.tiktok && <p className="mt-1 text-xs text-slate-600">{messages.tiktok}</p>}
          </div>
          {ttConn && connectedPill}
          {tt?.configured && (
            <button type="button" disabled={busy} onClick={() => void connect("tiktok")} className={button}>
              {ttConn ? "Reconnect" : "Connect TikTok"}
            </button>
          )}
          {ttConn && (
            <button type="button" disabled={busy} onClick={() => void disconnect("tiktok")} className={link}>
              Disconnect
            </button>
          )}
        </div>
      </section>

      <section className={`${card} space-y-4`}>
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white">
            <YoutubeLogo />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">YouTube</p>
            <p className="text-sm text-slate-500">
              {!yt?.configured
                ? "Cream's Google app isn't set up yet, so channels can't be connected."
                : ytConn
                  ? `Uploading to ${ytConn.channelName ?? ytConn.handle ?? "the client's channel"}${ytConn.handle && ytConn.channelName ? ` (${ytConn.handle})` : ""}. Videos only; vertical videos up to three minutes show as Shorts.`
                  : "Not connected. Sign in with the Google account that owns or manages the client's channel, then pick the channel."}
            </p>
            {ytConn?.lastError && <p className="mt-1 text-xs text-rose-600">{ytConn.lastError}</p>}
            {messages.youtube && <p className="mt-1 text-xs text-slate-600">{messages.youtube}</p>}
          </div>
          {ytConn && connectedPill}
          {yt?.configured && (
            <button type="button" disabled={busy} onClick={() => void connect("youtube")} className={button}>
              {ytConn ? "Reconnect" : "Connect YouTube"}
            </button>
          )}
          {ytConn && (
            <button type="button" disabled={busy} onClick={() => void disconnect("youtube")} className={link}>
              Disconnect
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
