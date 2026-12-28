import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/notify";
import { getNotificationSetting, onlyActive } from "@/lib/notificationSettingsServer";
import type { GoogleGuest } from "@/lib/calendarEvent";

/** How long before a meeting the reminder goes out. */
export const REMINDER_MINUTES = 30;

const TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", hour: "numeric", minute: "2-digit", hour12: true });
const DUBAI_HOUR = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function time(value: string) {
  return TIME.format(new Date(value)).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase());
}

/** All-day events (stored as midnight Dubai, a day or more long) don't get a reminder. */
function isAllDay(start: string, end: string | null) {
  if (DUBAI_HOUR.format(new Date(start)) !== "00:00" || !end) return false;
  return new Date(end).getTime() - new Date(start).getTime() >= 24 * 3_600_000;
}

type Meeting = {
  id: string;
  reason: string | null;
  location: string | null;
  start_time: string;
  end_time: string | null;
  calendar_owner_id: string | null;
  attendee_ids: string[] | null;
  guest_emails: string[] | null;
  google_attendees: GoogleGuest[] | null;
  google_meet_link: string | null;
};

/**
 * Runs every 5 minutes (vercel.json). Every meeting starting in the next 30 minutes that hasn't had its reminder
 * gets one in the bell, for the people on it in Cream (the calendar owner, Cream attendees and staff invited by
 * email, except anyone who declined). Each meeting is reminded once (appointments.reminder_sent_at).
 */
export async function sendMeetingReminders(now = new Date()) {
  const setting = await getNotificationSetting("meeting.reminder");
  if (!setting.enabled) return { sent: 0, meetings: 0, skipped: "Turned off in Notification settings" };

  const until = new Date(now.getTime() + REMINDER_MINUTES * 60_000);
  const { data, error } = await supabaseAdmin
    .from("appointments")
    .select("id, reason, location, start_time, end_time, calendar_owner_id, attendee_ids, guest_emails, google_attendees, google_meet_link")
    .is("reminder_sent_at", null)
    .not("status", "in", "(cancelled,completed,no_show)")
    .gt("start_time", now.toISOString())
    .lte("start_time", until.toISOString());
  if (error) throw new Error(error.message);
  const meetings = ((data ?? []) as Meeting[]).filter((meeting) => !isAllDay(meeting.start_time, meeting.end_time));
  if (!meetings.length) return { sent: 0, meetings: 0 };

  // Staff by email, to match Google guests and guest emails to Cream people.
  const { data: staff } = await supabaseAdmin.from("users").select("id, email");
  const staffByEmail = new Map((staff ?? []).filter((user) => user.email).map((user) => [(user.email as string).toLowerCase(), user.id as string]));
  const useAttendees = setting.audiences.includes("attendees");

  let sent = 0;
  for (const meeting of meetings) {
    // Claim the meeting first so an overlapping run can't remind twice.
    const { data: claimed } = await supabaseAdmin
      .from("appointments")
      .update({ reminder_sent_at: now.toISOString() })
      .eq("id", meeting.id)
      .is("reminder_sent_at", null)
      .select("id");
    if (!claimed?.length) continue;

    const declined = new Set((meeting.google_attendees ?? []).filter((guest) => guest.response === "declined").map((guest) => staffByEmail.get(guest.email.toLowerCase())).filter(Boolean));
    const people = useAttendees
      ? [
          meeting.calendar_owner_id,
          ...(meeting.attendee_ids ?? []),
          ...(meeting.guest_emails ?? []).map((email) => staffByEmail.get(email.toLowerCase())),
          ...(meeting.google_attendees ?? []).map((guest) => staffByEmail.get(guest.email.toLowerCase())),
        ]
      : [];
    const recipients = await onlyActive([...people, ...setting.user_ids].filter((id) => id && !declined.has(id)));
    if (!recipients.length) continue;

    const title = meeting.reason?.trim() || "Meeting";
    const when = meeting.end_time ? `${time(meeting.start_time)} - ${time(meeting.end_time)}` : time(meeting.start_time);
    const where = meeting.google_meet_link || meeting.location;
    sent += await notifyUsers(recipients, {
      name: `Starting soon: ${title}`,
      content: `${when}${where ? ` · ${where}` : ""}`,
      source: "meeting",
      link: meeting.google_meet_link || "/appointments",
      priority: "high",
    });
  }
  return { sent, meetings: meetings.length };
}
