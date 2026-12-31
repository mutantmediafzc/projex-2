"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";

type Status = {
  configured: boolean;
  connected: boolean;
  googleEmail: string | null;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
};

const RESULT_MESSAGES: Record<string, string> = {
  connected: "Google Calendar connected.",
  cancelled: "Google sign-in was cancelled.",
  invalid: "That Google sign-in link expired. Try connecting again.",
  failed: "Could not connect Google Calendar. Try again.",
};

export async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabaseClient.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** Calls a Google Calendar API route with the signed-in user's token. */
export async function googleCalendarRequest<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/google-calendar/${path}`, {
    method: body === undefined && path === "status" ? "GET" : "POST",
    headers: { "Content-Type": "application/json", ...(await authHeaders()) },
    body: body === undefined || path === "status" ? undefined : JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "Google Calendar request failed.");
  return data;
}

/** Sends a Cream meeting to Google. Never throws: the meeting is already saved in Cream. */
export async function pushToGoogleCalendar(appointmentId: string, createMeet: boolean, sendUpdates = true, removeMeet = false) {
  try {
    return await googleCalendarRequest<{ pushed: boolean; meetLink?: string | null; reason?: string }>("push", {
      appointmentId,
      createMeet,
      sendUpdates,
      removeMeet,
    });
  } catch (error) {
    return { pushed: false, reason: error instanceof Error ? error.message : "failed" };
  }
}

type Props = {
  /** Called after Google changes have been pulled, so the calendar can reload. */
  onSynced: () => void;
  onStatusChange?: (connected: boolean, googleEmail?: string | null) => void;
  /** A settings gear that opens the connection details in a small panel, instead of the full strip. */
  compact?: boolean;
};

export default function GoogleCalendarConnect({ onSynced, onStatusChange, compact = false }: Props) {
  const [panelOpen, setPanelOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!panelOpen) return;
    const onDown = (event: MouseEvent) => {
      if (!panelRef.current?.contains(event.target as Node)) setPanelOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [panelOpen]);
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const result = new URLSearchParams(window.location.search).get("google");
    return result ? RESULT_MESSAGES[result] ?? null : null;
  });
  const onSyncedRef = useRef(onSynced);
  const onStatusRef = useRef(onStatusChange);

  useEffect(() => {
    onSyncedRef.current = onSynced;
    onStatusRef.current = onStatusChange;
  });

  const sync = useCallback(async () => {
    setBusy(true);
    try {
      await googleCalendarRequest("sync", {});
      const next = await googleCalendarRequest<Status>("status");
      setStatus(next);
      onSyncedRef.current();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Sync failed.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    googleCalendarRequest<Status>("status")
      .then((next) => {
        if (!mounted) return;
        setStatus(next);
        onStatusRef.current?.(next.connected, next.googleEmail);
        // Pull fresh Google events whenever the calendar is opened.
        if (next.configured) void sync();
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, [sync]);

  async function connect() {
    setBusy(true);
    try {
      const { url } = await googleCalendarRequest<{ url: string }>("connect", {});
      window.location.assign(url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not start Google sign-in.");
      setBusy(false);
    }
  }

  async function disconnectGoogle() {
    if (!window.confirm("Disconnect your Google Calendar from Cream? Your Google events will stop updating here.")) return;
    setBusy(true);
    try {
      await googleCalendarRequest("disconnect", {});
      setStatus((previous) => (previous ? { ...previous, connected: false, googleEmail: null } : previous));
      onStatusRef.current?.(false);
      setMessage("Google Calendar disconnected.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not disconnect.");
    } finally {
      setBusy(false);
    }
  }

  if (!status) return null;

  const details = (
    <div className={compact ? "flex flex-wrap items-center gap-2 text-xs text-slate-600" : "flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600"}>
      <svg className="h-4 w-4 text-brand-olive" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M8 2v4M16 2v4M3 10h18" />
        <rect x="3" y="4" width="18" height="18" rx="2" />
      </svg>
      {!status.configured ? (
        <span>Google Calendar sync is not set up on the server yet.</span>
      ) : status.connected ? (
        <>
          <span>
            Google Calendar: <strong className="text-slate-900">{status.googleEmail}</strong>
            {status.lastSyncedAt && (
              <span className="text-slate-400">
                {" "}· synced {new Date(status.lastSyncedAt).toLocaleTimeString("en-GB", { hour: "2-digit", hour12: true, minute: "2-digit" }).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase())}
              </span>
            )}
          </span>
          {status.lastSyncError && <span className="text-rose-600">Last sync failed: {status.lastSyncError}</span>}
          <button type="button" onClick={() => void sync()} disabled={busy} className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            {busy ? "Syncing…" : "Sync now"}
          </button>
          <button type="button" onClick={() => void disconnectGoogle()} disabled={busy} className="rounded-lg px-2 py-1 text-slate-500 hover:text-rose-600 disabled:opacity-50">
            Disconnect
          </button>
        </>
      ) : (
        <>
          <span>Connect your Google Calendar to see your Google events here and send invites with Google Meet links.</span>
          <button type="button" onClick={() => void connect()} disabled={busy} className="rounded-lg bg-brand-olive px-3 py-1 font-semibold text-brand-cream hover:opacity-90 disabled:opacity-50">
            Connect Google Calendar
          </button>
        </>
      )}
      {message && <span className="basis-full text-slate-500">{message}</span>}
    </div>
  );

  if (!compact) return details;
  // A dot on the gear when something needs attention: not connected yet, or the last sync failed.
  const attention = status.configured && (!status.connected || Boolean(status.lastSyncError));
  return (
    <div ref={panelRef} className="relative">
      <button
        type="button"
        onClick={() => setPanelOpen((value) => !value)}
        aria-label="Google Calendar settings"
        title="Google Calendar settings"
        aria-expanded={panelOpen}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
      >
        <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
        </svg>
        {attention && <span className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-rose-500" aria-hidden />}
      </button>
      {panelOpen && (
        <>
          {/* Phones: a sheet from the bottom over a dimmed backdrop, like an app; larger screens: a small panel under the gear. */}
          <div className="cream-backdrop fixed inset-0 z-[99989] bg-[#111111]/40 sm:hidden" onClick={() => setPanelOpen(false)} aria-hidden />
          <div
            className="cream-sheet-phone fixed inset-x-0 bottom-0 z-[99990] rounded-t-[28px] bg-white px-5 pb-6 pt-5 sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-full sm:z-40 sm:mt-2 sm:w-[min(20rem,calc(100vw-2rem))] sm:rounded-2xl sm:border sm:border-[#ECEAE4] sm:p-3 sm:pb-3 sm:shadow-[0_12px_32px_rgba(17,17,17,0.12)]"
          >
            <div className="mb-3 flex items-center justify-between sm:hidden">
              <p className="text-[20px] font-semibold tracking-[-0.02em] text-[#111111]">Google Calendar</p>
              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                aria-label="Close"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F4F3EF] text-[#111111]"
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            {details}
          </div>
        </>
      )}
    </div>
  );
}
