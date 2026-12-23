/** Shared shapes and helpers for the Google Calendar page (event card and editor). */

export type EventGuestReply = "accepted" | "declined" | "tentative" | "needsAction";

export type GoogleGuest = {
  email: string;
  name: string | null;
  response: EventGuestReply;
  organizer: boolean;
  optional: boolean;
};

export type CalendarEvent = {
  id: string;
  reason: string | null;
  notes: string | null;
  location: string | null;
  start_time: string;
  end_time: string | null;
  status: string;
  source: string | null;
  calendar_owner_id: string | null;
  attendee_ids: string[] | null;
  guest_emails: string[] | null;
  google_meet_link: string | null;
  google_event_id: string | null;
  google_attendees: GoogleGuest[] | null;
  google_organizer_email: string | null;
  google_html_link: string | null;
};

export const CALENDAR_EVENT_COLUMNS =
  "id, reason, notes, location, start_time, end_time, status, source, calendar_owner_id, attendee_ids, guest_emails, google_meet_link, google_event_id, google_attendees, google_organizer_email, google_html_link";

export type StaffMember = { id: string; name: string; email: string | null };

/** One guest row as shown on the card and in the editor. */
export type GuestRow = {
  email: string;
  name: string | null;
  staffId: string | null;
  response: EventGuestReply | null;
  organizer: boolean;
  optional: boolean;
};

/** Titles from the old clinic booking flow carried [Doctor: x] / [Status: y] tags. */
export function eventTitle(reason: string | null | undefined) {
  return (reason ?? "").replace(/\s*\[(Doctor|Status):[^\]]*\]/g, "").trim() || "(No title)";
}

/** Google descriptions are HTML; show them as plain text with line breaks. */
export function plainDescription(notes: string | null | undefined) {
  if (!notes) return "";
  return notes
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Everyone on the meeting: Google's list (with replies) when we have it, otherwise Cream's staff and guest emails. */
export function guestRows(event: CalendarEvent, staff: StaffMember[], ownerEmail: string | null): GuestRow[] {
  const staffByEmail = new Map(staff.filter((member) => member.email).map((member) => [member.email!.toLowerCase(), member]));
  const staffById = new Map(staff.map((member) => [member.id, member]));
  if (event.google_attendees && event.google_attendees.length > 0) {
    return event.google_attendees.map((guest) => {
      const member = staffByEmail.get(guest.email.toLowerCase());
      return {
        email: guest.email,
        name: member?.name ?? guest.name,
        staffId: member?.id ?? null,
        response: guest.response,
        organizer: guest.organizer,
        optional: guest.optional,
      };
    });
  }
  const rows: GuestRow[] = [];
  const seen = new Set<string>();
  const add = (row: GuestRow) => {
    const key = row.email.toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    rows.push(row);
  };
  if (ownerEmail) {
    const owner = staffByEmail.get(ownerEmail.toLowerCase());
    add({ email: ownerEmail, name: owner?.name ?? null, staffId: owner?.id ?? null, response: "accepted", organizer: true, optional: false });
  }
  for (const id of event.attendee_ids ?? []) {
    const member = staffById.get(id);
    if (member?.email) add({ email: member.email, name: member.name, staffId: member.id, response: null, organizer: false, optional: false });
  }
  for (const email of event.guest_emails ?? []) {
    const member = staffByEmail.get(email.toLowerCase());
    add({ email, name: member?.name ?? null, staffId: member?.id ?? null, response: null, organizer: false, optional: false });
  }
  return rows;
}

export function localYmd(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function localHm(date: Date) {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function timeLabel(date: Date) {
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const suffix = hours >= 12 ? "pm" : "am";
  const h = hours % 12 || 12;
  return minutes ? `${h}:${String(minutes).padStart(2, "0")}${suffix}` : `${h}${suffix}`;
}

/** "Tuesday, December 22 · 12:00 – 1:00pm", like Google. */
export function eventWhen(event: CalendarEvent) {
  const start = new Date(event.start_time);
  const end = event.end_time ? new Date(event.end_time) : null;
  const day = start.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  if (!end) return `${day} · ${timeLabel(start)}`;
  const sameDay = localYmd(start) === localYmd(end);
  if (!sameDay) {
    const endDay = end.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
    return `${day}, ${timeLabel(start)} – ${endDay}, ${timeLabel(end)}`;
  }
  return `${day} · ${timeLabel(start)} – ${timeLabel(end)}`;
}

export const REPLY_LABEL: Record<EventGuestReply, string> = {
  accepted: "Yes",
  declined: "No",
  tentative: "Maybe",
  needsAction: "Awaiting",
};
