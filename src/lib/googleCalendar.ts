import { createHmac, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * Two-way Google Calendar sync for the Cream calendar.
 *
 * Each staff member connects their own Google account (Workspace or Gmail).
 * Pull: their Google events are mirrored into `appointments` (source = google).
 * Push: meetings created or edited in Cream are written to the organiser's
 * Google calendar, with guests invited and a real Google Meet link if asked.
 *
 * Needs GOOGLE_CALENDAR_CLIENT_ID and GOOGLE_CALENDAR_CLIENT_SECRET (server-only
 * env vars, never NEXT_PUBLIC_).
 */

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const API_BASE = "https://www.googleapis.com/calendar/v3";
const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";
const SCOPES = ["openid", "email", CALENDAR_SCOPE];
const MISSING_SCOPE_MESSAGE =
  "Cream was not given access to your calendar. Disconnect, connect again and tick the box that lets Cream see and edit your calendar events.";
const STATE_MAX_AGE_MS = 10 * 60 * 1000;
const INITIAL_SYNC_DAYS_BACK = 60;
const OFFICE_TIMEZONE = "Asia/Dubai";
const OFFICE_UTC_OFFSET = "+04:00";

export type GoogleConnection = {
  user_id: string;
  google_email: string;
  refresh_token: string;
  access_token: string | null;
  access_token_expires_at: string | null;
  calendar_id: string;
  sync_token: string | null;
  last_synced_at: string | null;
  last_sync_error: string | null;
};

type GoogleEventDateTime = { dateTime?: string; date?: string; timeZone?: string };

type GoogleEvent = {
  id: string;
  status?: "confirmed" | "tentative" | "cancelled";
  summary?: string;
  description?: string;
  location?: string;
  hangoutLink?: string;
  start?: GoogleEventDateTime;
  end?: GoogleEventDateTime;
  attendees?: Array<{ email?: string; displayName?: string; self?: boolean; organizer?: boolean; optional?: boolean; responseStatus?: string }>;
  organizer?: { email?: string; displayName?: string; self?: boolean };
  htmlLink?: string;
  extendedProperties?: { private?: Record<string, string>; shared?: Record<string, string> };
  conferenceData?: { entryPoints?: Array<{ entryPointType?: string; uri?: string }> };
};

export class GoogleCalendarError extends Error {
  constructor(message: string, readonly status = 500) {
    super(message);
  }
}

function clientId() {
  return process.env.GOOGLE_CALENDAR_CLIENT_ID ?? "";
}

function clientSecret() {
  return process.env.GOOGLE_CALENDAR_CLIENT_SECRET ?? "";
}

export function isGoogleCalendarConfigured() {
  return Boolean(clientId() && clientSecret());
}

export function redirectUriFor(origin: string) {
  return process.env.GOOGLE_CALENDAR_REDIRECT_URI || `${origin}/api/google-calendar/callback`;
}

// ── OAuth ────────────────────────────────────────────────────────────────────

function sign(value: string) {
  return createHmac("sha256", clientSecret()).update(value).digest("base64url");
}

export function buildAuthUrl(userId: string, redirectUri: string) {
  const payload = `${userId}.${Date.now()}`;
  const state = `${payload}.${sign(payload)}`;
  const params = new URLSearchParams({
    client_id: clientId(),
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    // Always ask, so Google returns a refresh token even on a reconnect.
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `${AUTH_URL}?${params.toString()}`;
}

export function verifyState(state: string | null): string | null {
  if (!state) return null;
  const parts = state.split(".");
  if (parts.length !== 3) return null;
  const [userId, issuedAt, signature] = parts;
  const expected = Buffer.from(sign(`${userId}.${issuedAt}`));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  if (Date.now() - Number(issuedAt) > STATE_MAX_AGE_MS) return null;
  return userId;
}

type TokenResponse = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  id_token?: string;
  scope?: string;
  error?: string;
  error_description?: string;
};

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId(), client_secret: clientSecret(), ...body }),
  });
  const data = (await response.json()) as TokenResponse;
  if (!response.ok) {
    throw new GoogleCalendarError(data.error_description || data.error || "Google token request failed.", 400);
  }
  return data;
}

function emailFromIdToken(idToken: string | undefined): string | null {
  if (!idToken) return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString("utf8"));
    return typeof payload.email === "string" ? payload.email : null;
  } catch {
    return null;
  }
}

/** Exchanges the OAuth code and stores the connection for this user. */
export async function connectFromCode(userId: string, code: string, redirectUri: string) {
  const tokens = await tokenRequest({ code, grant_type: "authorization_code", redirect_uri: redirectUri });
  const googleEmail = emailFromIdToken(tokens.id_token);
  if (!tokens.refresh_token) {
    throw new GoogleCalendarError("Google did not return a refresh token. Remove Cream from your Google account permissions and connect again.", 400);
  }
  if (!googleEmail) throw new GoogleCalendarError("Could not read the Google account email.", 400);
  if (tokens.scope && !tokens.scope.split(" ").includes(CALENDAR_SCOPE)) {
    throw new GoogleCalendarError(MISSING_SCOPE_MESSAGE, 400);
  }

  const { error } = await supabaseAdmin.from("google_calendar_connections").upsert({
    user_id: userId,
    google_email: googleEmail,
    refresh_token: tokens.refresh_token,
    access_token: tokens.access_token,
    access_token_expires_at: new Date(Date.now() + (tokens.expires_in - 60) * 1000).toISOString(),
    calendar_id: "primary",
    sync_token: null,
    last_synced_at: null,
    last_sync_error: null,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new GoogleCalendarError(error.message);
  return googleEmail;
}

export async function getConnection(userId: string): Promise<GoogleConnection | null> {
  const { data } = await supabaseAdmin
    .from("google_calendar_connections")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  return (data as GoogleConnection | null) ?? null;
}

export async function disconnect(userId: string) {
  const connection = await getConnection(userId);
  if (!connection) return;
  await fetch(`${REVOKE_URL}?token=${encodeURIComponent(connection.refresh_token)}`, { method: "POST" }).catch(() => undefined);
  await supabaseAdmin.from("google_calendar_connections").delete().eq("user_id", userId);
}

async function accessTokenFor(connection: GoogleConnection): Promise<string> {
  const expiresAt = connection.access_token_expires_at ? new Date(connection.access_token_expires_at).getTime() : 0;
  if (connection.access_token && expiresAt > Date.now()) return connection.access_token;

  const tokens = await tokenRequest({ refresh_token: connection.refresh_token, grant_type: "refresh_token" });
  const nextExpiry = new Date(Date.now() + (tokens.expires_in - 60) * 1000).toISOString();
  await supabaseAdmin
    .from("google_calendar_connections")
    .update({ access_token: tokens.access_token, access_token_expires_at: nextExpiry, updated_at: new Date().toISOString() })
    .eq("user_id", connection.user_id);
  connection.access_token = tokens.access_token;
  connection.access_token_expires_at = nextExpiry;
  return tokens.access_token;
}

async function googleFetch<T>(connection: GoogleConnection, path: string, init: RequestInit = {}): Promise<{ status: number; data: T | null }> {
  const token = await accessTokenFor(connection);
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  if (response.status === 204) return { status: 204, data: null };
  const data = (await response.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!response.ok && response.status !== 404 && response.status !== 410) {
    const message = data?.error?.message || `Google Calendar request failed (${response.status}).`;
    throw new GoogleCalendarError(/insufficient authentication scopes/i.test(message) ? MISSING_SCOPE_MESSAGE : message, response.status);
  }
  return { status: response.status, data };
}

// ── Mapping helpers ──────────────────────────────────────────────────────────

function toIso(value: GoogleEventDateTime | undefined): string | null {
  if (!value) return null;
  if (value.dateTime) return new Date(value.dateTime).toISOString();
  if (value.date) return new Date(`${value.date}T00:00:00${OFFICE_UTC_OFFSET}`).toISOString();
  return null;
}

function meetLinkOf(event: GoogleEvent): string | null {
  if (event.hangoutLink) return event.hangoutLink;
  return event.conferenceData?.entryPoints?.find((entry) => entry.entryPointType === "video")?.uri ?? null;
}

export type EventGuest = {
  email: string;
  name: string | null;
  response: "accepted" | "declined" | "tentative" | "needsAction";
  organizer: boolean;
  optional: boolean;
};

/** Guests as Google lists them, with each one's reply. */
function guestsOf(event: GoogleEvent): EventGuest[] {
  return (event.attendees ?? [])
    .filter((attendee) => attendee.email)
    .map((attendee) => ({
      email: (attendee.email as string).toLowerCase(),
      name: attendee.displayName ?? null,
      response: (["accepted", "declined", "tentative"].includes(attendee.responseStatus ?? "") ? attendee.responseStatus : "needsAction") as EventGuest["response"],
      organizer: Boolean(attendee.organizer),
      optional: Boolean(attendee.optional),
    }));
}

function googleDetailsOf(event: GoogleEvent) {
  return {
    google_attendees: guestsOf(event),
    google_organizer_email: event.organizer?.email?.toLowerCase() ?? null,
    google_html_link: event.htmlLink ?? null,
  };
}

/** Strips Cream's internal tags ("[Doctor: …]", "[Status: …]") from a title. */
export function cleanTitle(reason: string | null | undefined) {
  return (reason ?? "").replace(/\s*\[(Doctor|Status):[^\]]*\]/g, "").trim() || "Meeting";
}

async function userIdsByEmail(emails: string[]) {
  const map = new Map<string, string>();
  const lowered = [...new Set(emails.map((email) => email.toLowerCase()))];
  if (lowered.length === 0) return map;
  const { data } = await supabaseAdmin.from("users").select("id, email").in("email", lowered);
  for (const row of (data ?? []) as Array<{ id: string; email: string | null }>) {
    if (row.email) map.set(row.email.toLowerCase(), row.id);
  }
  return map;
}

// ── Pull: Google → Cream ─────────────────────────────────────────────────────

/** Repeating events are expanded one row per occurrence; only keep the next year of them. */
const SYNC_HORIZON_MS = 365 * 86400000;

/** Applies one page of Google events with a handful of database calls instead of one per event. */
async function applyEvents(connection: GoogleConnection, events: GoogleEvent[]) {
  const now = new Date().toISOString();
  const horizon = Date.now() + SYNC_HORIZON_MS;
  const ownEmail = connection.google_email.toLowerCase();
  const creamUpdates: Array<{ id: string; update: Record<string, unknown> }> = [];
  const cancelledIds: string[] = [];
  const fresh: GoogleEvent[] = [];

  for (const event of events) {
    const creamId =
      event.extendedProperties?.shared?.creamAppointmentId ?? event.extendedProperties?.private?.creamAppointmentId;
    if (creamId) {
      // Created in Cream: bring Google-side edits (time, place, cancellation) back.
      const update: Record<string, unknown> = { google_synced_at: now };
      if (event.status === "cancelled") {
        update.status = "cancelled";
      } else {
        const startIso = toIso(event.start);
        const endIso = toIso(event.end);
        if (startIso) update.start_time = startIso;
        if (endIso) update.end_time = endIso;
        update.location = event.location ?? null;
        update.google_meet_link = meetLinkOf(event);
        Object.assign(update, googleDetailsOf(event));
      }
      creamUpdates.push({ id: creamId, update });
    } else if (event.status === "cancelled") {
      cancelledIds.push(event.id);
    } else {
      const startIso = toIso(event.start);
      if (startIso && new Date(startIso).getTime() <= horizon) fresh.push(event);
    }
  }

  // Only the organiser's copy may change the meeting; a guest removing it
  // from their own calendar must not cancel it for everyone.
  await Promise.all(
    creamUpdates.map(({ id, update }) =>
      supabaseAdmin.from("appointments").update(update).eq("id", id).eq("calendar_owner_id", connection.user_id),
    ),
  );

  if (cancelledIds.length) {
    for (let i = 0; i < cancelledIds.length; i += 200) {
      await supabaseAdmin
        .from("appointments")
        .update({ status: "cancelled", google_synced_at: now })
        .eq("calendar_owner_id", connection.user_id)
        .in("google_event_id", cancelledIds.slice(i, i + 200));
    }
  }

  if (fresh.length === 0) return;
  const allEmails = fresh.flatMap((event) =>
    (event.attendees ?? []).map((attendee) => attendee.email?.toLowerCase()).filter((email): email is string => Boolean(email)),
  );
  const staffByEmail = await userIdsByEmail(allEmails);

  const rows = fresh.map((event) => {
    const attendeeEmails = (event.attendees ?? [])
      .map((attendee) => attendee.email?.toLowerCase())
      .filter((email): email is string => Boolean(email) && email !== ownEmail);
    return {
      calendar_owner_id: connection.user_id,
      google_event_id: event.id,
      google_calendar_id: connection.calendar_id,
      source: "google",
      status: "scheduled",
      reason: event.summary?.trim() || "(No title)",
      notes: event.description ?? null,
      location: event.location ?? null,
      google_meet_link: meetLinkOf(event),
      start_time: toIso(event.start),
      end_time: toIso(event.end),
      attendee_ids: attendeeEmails.map((email) => staffByEmail.get(email)).filter((id): id is string => Boolean(id)),
      guest_emails: attendeeEmails.filter((email) => !staffByEmail.has(email)),
      patient_id: null,
      contact_id: null,
      google_synced_at: now,
      ...googleDetailsOf(event),
    };
  });
  const { error } = await supabaseAdmin
    .from("appointments")
    .upsert(rows, { onConflict: "calendar_owner_id,google_event_id" });
  if (error) throw new GoogleCalendarError(error.message);
}

/** Pulls new and changed events for one connected user (incremental after the first run). */
export async function syncConnection(connection: GoogleConnection) {
  let pageToken: string | undefined;
  let syncToken = connection.sync_token;
  let nextSyncToken: string | null = null;
  let processed = 0;

  try {
    do {
      const params = new URLSearchParams({ singleEvents: "true", maxResults: "250" });
      if (syncToken) {
        params.set("syncToken", syncToken);
      } else {
        params.set("timeMin", new Date(Date.now() - INITIAL_SYNC_DAYS_BACK * 86400000).toISOString());
      }
      if (pageToken) params.set("pageToken", pageToken);

      const { status, data } = await googleFetch<{ items?: GoogleEvent[]; nextPageToken?: string; nextSyncToken?: string }>(
        connection,
        `/calendars/${encodeURIComponent(connection.calendar_id)}/events?${params.toString()}`,
      );

      if (status === 410) {
        // Sync token expired: start a fresh full sync.
        syncToken = null;
        pageToken = undefined;
        continue;
      }

      const items = data?.items ?? [];
      await applyEvents(connection, items);
      processed += items.length;
      pageToken = data?.nextPageToken;
      nextSyncToken = data?.nextSyncToken ?? nextSyncToken;
    } while (pageToken);

    await supabaseAdmin
      .from("google_calendar_connections")
      .update({ sync_token: nextSyncToken ?? syncToken, last_synced_at: new Date().toISOString(), last_sync_error: null })
      .eq("user_id", connection.user_id);
    return { processed };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sync failed.";
    await supabaseAdmin
      .from("google_calendar_connections")
      .update({ last_sync_error: message, last_synced_at: new Date().toISOString() })
      .eq("user_id", connection.user_id);
    throw error;
  }
}

/** Syncs every connected user whose last sync is older than `staleAfterMs`. */
export async function syncAllConnections(staleAfterMs: number) {
  const { data } = await supabaseAdmin.from("google_calendar_connections").select("*");
  const cutoff = Date.now() - staleAfterMs;
  const due = ((data ?? []) as GoogleConnection[]).filter(
    (connection) => !connection.last_synced_at || new Date(connection.last_synced_at).getTime() < cutoff,
  );
  const results = await Promise.allSettled(due.map((connection) => syncConnection(connection)));
  return {
    synced: results.filter((result) => result.status === "fulfilled").length,
    failed: results.filter((result) => result.status === "rejected").length,
  };
}

// ── Push: Cream → Google ─────────────────────────────────────────────────────

type AppointmentRow = {
  id: string;
  reason: string | null;
  notes: string | null;
  location: string | null;
  start_time: string;
  end_time: string | null;
  status: string;
  attendee_ids: string[] | null;
  guest_emails: string[] | null;
  calendar_owner_id: string | null;
  google_event_id: string | null;
  google_calendar_id: string | null;
  google_meet_link: string | null;
  google_attendees: EventGuest[] | null;
};

const APPOINTMENT_COLUMNS =
  "id, reason, notes, location, start_time, end_time, status, attendee_ids, guest_emails, calendar_owner_id, google_event_id, google_calendar_id, google_meet_link, google_attendees";

export type PushResult =
  | { pushed: true; meetLink: string | null; googleEventId: string }
  | { pushed: false; reason: "not_connected" | "not_found" | "deleted" };

/**
 * Writes one Cream appointment to Google. A new event goes on the organiser's
 * calendar (the person creating it); an existing event is edited through the
 * calendar that already holds it.
 */
export async function pushAppointment(
  appointmentId: string,
  organiserId: string,
  options: { createMeet: boolean; sendUpdates?: boolean; removeMeet?: boolean },
): Promise<PushResult> {
  const sendUpdates = options.sendUpdates === false ? "none" : "all";
  const { data } = await supabaseAdmin.from("appointments").select(APPOINTMENT_COLUMNS).eq("id", appointmentId).maybeSingle();
  const appointment = data as AppointmentRow | null;
  if (!appointment) return { pushed: false, reason: "not_found" };

  const ownerId = appointment.google_event_id && appointment.calendar_owner_id ? appointment.calendar_owner_id : organiserId;
  const connection = await getConnection(ownerId);
  if (!connection) return { pushed: false, reason: "not_connected" };

  const calendarId = appointment.google_calendar_id || connection.calendar_id;

  if (appointment.status === "cancelled") {
    if (appointment.google_event_id) {
      await googleFetch(connection, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(appointment.google_event_id)}?sendUpdates=${sendUpdates}`, { method: "DELETE" });
    }
    return { pushed: false, reason: "deleted" };
  }

  const { data: staff } = appointment.attendee_ids?.length
    ? await supabaseAdmin.from("users").select("email").in("id", appointment.attendee_ids)
    : { data: [] as Array<{ email: string | null }> };
  const ownEmail = connection.google_email.toLowerCase();
  const attendeeEmails = [
    ...new Set(
      [...((staff ?? []) as Array<{ email: string | null }>).map((row) => row.email), ...(appointment.guest_emails ?? [])]
        .filter((email): email is string => Boolean(email))
        .map((email) => email.trim().toLowerCase())
        .filter((email) => email && email !== ownEmail),
    ),
  ];

  const start = new Date(appointment.start_time);
  const end = appointment.end_time ? new Date(appointment.end_time) : new Date(start.getTime() + 30 * 60000);

  const body: Record<string, unknown> = {
    summary: cleanTitle(appointment.reason),
    description: appointment.notes ?? undefined,
    location: appointment.location ?? undefined,
    start: { dateTime: start.toISOString(), timeZone: OFFICE_TIMEZONE },
    end: { dateTime: end.toISOString(), timeZone: OFFICE_TIMEZONE },
    // Keep each guest's existing reply (and Optional flag) when the guest list is sent again.
    attendees: attendeeEmails.map((email) => {
      const known = (appointment.google_attendees ?? []).find((guest) => guest.email.toLowerCase() === email);
      return known ? { email, responseStatus: known.response, optional: known.optional || undefined } : { email };
    }),
    extendedProperties: { shared: { creamAppointmentId: appointment.id } },
  };
  if (options.removeMeet && !options.createMeet) {
    // Take the Google Meet off the meeting.
    body.conferenceData = null;
  }
  if (options.createMeet && !appointment.google_meet_link) {
    body.conferenceData = {
      createRequest: { requestId: `cream-${appointment.id}-${Date.now()}`, conferenceSolutionKey: { type: "hangoutsMeet" } },
    };
  }

  const query = `conferenceDataVersion=1&sendUpdates=${sendUpdates}`;
  const base = `/calendars/${encodeURIComponent(calendarId)}/events`;
  let result = appointment.google_event_id
    ? await googleFetch<GoogleEvent>(connection, `${base}/${encodeURIComponent(appointment.google_event_id)}?${query}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      })
    : null;

  // No event yet, or it was deleted in Google: create it.
  if (!result || result.status === 404 || result.status === 410) {
    result = await googleFetch<GoogleEvent>(connection, `${base}?${query}`, { method: "POST", body: JSON.stringify(body) });
  }

  const event = result.data;
  if (!event?.id) throw new GoogleCalendarError("Google did not return the event.");
  const meetLink = meetLinkOf(event) ?? (options.removeMeet ? null : appointment.google_meet_link);

  await supabaseAdmin
    .from("appointments")
    .update({
      calendar_owner_id: connection.user_id,
      google_event_id: event.id,
      google_calendar_id: calendarId,
      google_meet_link: meetLink,
      google_synced_at: new Date().toISOString(),
      ...googleDetailsOf(event),
    })
    .eq("id", appointment.id);

  return { pushed: true, meetLink, googleEventId: event.id };
}

/** Going? Yes / No / Maybe: replies to a meeting on the user's own Google Calendar. */
export async function respondToEvent(appointmentId: string, userId: string, response: "accepted" | "declined" | "tentative") {
  const { data } = await supabaseAdmin
    .from("appointments")
    .select("id, calendar_owner_id, google_event_id, google_calendar_id")
    .eq("id", appointmentId)
    .maybeSingle();
  const appointment = data as { id: string; calendar_owner_id: string | null; google_event_id: string | null; google_calendar_id: string | null } | null;
  if (!appointment?.google_event_id) throw new GoogleCalendarError("This meeting is not on Google Calendar.", 404);
  if (appointment.calendar_owner_id !== userId) throw new GoogleCalendarError("You can only reply to meetings on your own calendar.", 403);
  const connection = await getConnection(userId);
  if (!connection) throw new GoogleCalendarError("Connect your Google Calendar first.", 400);

  const path = `/calendars/${encodeURIComponent(appointment.google_calendar_id || connection.calendar_id)}/events/${encodeURIComponent(appointment.google_event_id)}`;
  const { data: event } = await googleFetch<GoogleEvent>(connection, path);
  if (!event) throw new GoogleCalendarError("Google could not find this meeting.", 404);
  const own = connection.google_email.toLowerCase();
  const attendees = (event.attendees ?? []).map((attendee) =>
    attendee.self || attendee.email?.toLowerCase() === own ? { ...attendee, responseStatus: response } : attendee,
  );
  const { data: updated } = await googleFetch<GoogleEvent>(connection, `${path}?sendUpdates=all`, {
    method: "PATCH",
    body: JSON.stringify({ attendees }),
  });
  if (updated) {
    await supabaseAdmin.from("appointments").update({ ...googleDetailsOf(updated), google_synced_at: new Date().toISOString() }).eq("id", appointment.id);
  }
  return { guests: updated ? guestsOf(updated) : [] };
}
