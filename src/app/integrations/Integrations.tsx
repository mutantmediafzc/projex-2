"use client";

import { useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";

const card = "rounded-2xl border border-slate-200 bg-white p-5";

const DROPBOX_NOTES: Record<string, string> = {
  connected: "Connected. Cream can now read creatives from Dropbox for every client.",
  denied: "The Dropbox sign-in was cancelled.",
  expired: "The sign-in took too long. Try again.",
  failed: "Dropbox didn't complete the connection. Try again.",
};

async function call(url: string, init: RequestInit = {}) {
  const { data } = await supabaseClient.auth.getSession();
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}`, ...(init.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? "Something went wrong");
  return body;
}

function DropboxLogo() {
  return (
    <svg className="h-6 w-6" viewBox="0 0 24 24" aria-hidden>
      <path fill="#0061FF" d="M6 1.8 0 5.6l6 3.9 6-3.9zm12 0-6 3.8 6 3.9 6-3.9zM0 13.3l6 3.9 6-3.9-6-3.8zm18-3.8-6 3.8 6 3.9 6-3.9zM6 18.4l6 3.8 6-3.8-6-3.9z" />
    </svg>
  );
}

/** Company-wide connections (Super Admins only): the Dropbox account Cream reads creatives through. */
export default function Integrations() {
  const [dropbox, setDropbox] = useState<{ connected: boolean; account: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(() =>
    typeof window === "undefined" ? null : DROPBOX_NOTES[new URLSearchParams(window.location.search).get("dropbox") ?? ""] ?? null,
  );

  useEffect(() => {
    void call("/api/dropbox/status")
      .then((d) => setDropbox(d as { connected: boolean; account: string | null }))
      .catch((e) => {
        setDropbox({ connected: false, account: null });
        setNote(e instanceof Error ? e.message : "Couldn't load the Dropbox connection.");
      });
  }, []);

  async function connect() {
    setBusy(true);
    try {
      const { url } = (await call("/api/dropbox/connect", { method: "POST", body: JSON.stringify({ back: "/integrations" }) })) as { url: string };
      window.location.href = url;
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not start the sign-in");
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    try {
      await call("/api/dropbox/status", { method: "DELETE" });
      setDropbox({ connected: false, account: null });
      setNote("Disconnected. Creatives in team-only Dropbox links won't auto-publish until Dropbox is connected again.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not disconnect");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Integrations</h1>
        <p className="text-sm text-slate-500">Connections Cream uses for the whole company. Only Super Admins can see and change these.</p>
      </div>
      <section className={`${card} space-y-4`}>
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white">
            <DropboxLogo />
          </span>
          {/* Phones: logo and text on the first line, status and buttons on their own line under them. */}
          <div className="min-w-0 flex-1 max-sm:basis-[calc(100%-4.25rem)]">
            <p className="text-sm font-semibold text-slate-900">Dropbox</p>
            <p className="text-sm text-slate-500">
              {dropbox?.connected
                ? `Cream reads creatives from Dropbox as ${dropbox.account ?? "the connected account"}, so team-only links auto-publish to every client's social accounts.`
                : "Not connected. Mutant's Dropbox links are team-only, so Cream needs a team Dropbox account to send creatives to Facebook, Instagram and TikTok."}
            </p>
            {note && <p className="mt-1 text-xs text-slate-600">{note}</p>}
          </div>
          <div className="flex items-center gap-3 max-sm:w-full max-sm:flex-wrap">
          {dropbox?.connected && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-green-200 bg-green-50 px-4 py-2 text-sm font-semibold text-green-700">
              <span className="h-2 w-2 rounded-full bg-green-600" />
              Connected
            </span>
          )}
          {dropbox && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void connect()}
              className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50"
            >
              {dropbox.connected ? "Reconnect" : "Connect Dropbox"}
            </button>
          )}
          {dropbox?.connected && (
            <button type="button" disabled={busy} onClick={() => void disconnect()} className="text-sm font-semibold text-slate-500 hover:text-rose-600 disabled:opacity-50">
              Disconnect
            </button>
          )}
          </div>
        </div>
      </section>
    </div>
  );
}
