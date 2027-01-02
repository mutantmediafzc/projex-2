"use client";

import ActionLabel, { PHONE_ICON_BUTTON } from "@/components/ActionLabel";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import GoogleCalendarConnect, { googleCalendarRequest, pushToGoogleCalendar } from "@/components/GoogleCalendarConnect";
import EventPopover from "@/components/calendar/EventPopover";
import EventEditor from "@/components/calendar/EventEditor";
import { useUserAvatars } from "@/components/UserAvatar";
import { createPortal } from "react-dom";
import { eventTitle, localYmd, type CalendarEvent, type EventGuestReply, type GoogleGuest, type StaffMember } from "@/lib/calendarEvent";

type AppointmentStatus =
  | "scheduled"
  | "confirmed"
  | "completed"
  | "cancelled"
  | "no_show";





type AppointmentPatient = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
};

// Location is now open entry - no predefined options

type CalendarAppointment = {
  id: string;
  patient_id: string | null;
  contact_id: string | null;
  provider_id: string | null;
  start_time: string;
  end_time: string | null;
  status: AppointmentStatus;
  reason: string | null;
  location: string | null;
  patient: AppointmentPatient | null;
  contact: AppointmentPatient | null;
  provider: {
    id: string;
    name: string | null;
  } | null;
  calendar_owner_id?: string | null;
  attendee_ids?: string[] | null;
  google_meet_link?: string | null;
  google_event_id?: string | null;
  source?: string | null;
  notes?: string | null;
  guest_emails?: string[] | null;
  google_attendees?: GoogleGuest[] | null;
  google_organizer_email?: string | null;
  google_html_link?: string | null;
};

type CalendarView = "month" | "day" | "range";

/** Meetings shown in a month day before "+N more". */
const MONTH_CELL_LIMIT = 3;

const DAY_VIEW_START_MINUTES = 8 * 60;
const DAY_VIEW_END_MINUTES = 17 * 60;
const DAY_VIEW_SLOT_MINUTES = 15;
const DAY_VIEW_SLOT_HEIGHT = 48;

type ProviderOption = {
  id: string;
  name: string | null;
  email: string | null;
};

type DoctorCalendar = {
  id: string;
  providerId: string;
  name: string;
  color: string;
  selected: boolean;
};

const CALENDAR_COLOR_CLASSES = [
  "bg-red-500",
  "bg-orange-500",
  "bg-amber-500",
  "bg-yellow-500",
  "bg-lime-500",
  "bg-green-500",
  "bg-emerald-500",
  "bg-teal-500",
  "bg-cyan-500",
  "bg-sky-500",
  "bg-blue-500",
  "bg-indigo-500",
  "bg-violet-500",
  "bg-purple-500",
  "bg-fuchsia-500",
  "bg-pink-500",
  "bg-rose-500",
  "bg-red-400",
  "bg-orange-400",
  "bg-amber-400",
  "bg-lime-400",
  "bg-green-400",
  "bg-emerald-400",
  "bg-teal-400",
  "bg-cyan-400",
  "bg-sky-400",
  "bg-blue-400",
  "bg-indigo-400",
  "bg-violet-400",
  "bg-purple-400",
  "bg-fuchsia-400",
  "bg-pink-400",
  "bg-rose-400",
  "bg-slate-500",
  "bg-gray-500",
  "bg-zinc-500",
];

function getCalendarColorForIndex(index: number): string {
  if (CALENDAR_COLOR_CLASSES.length === 0) return "bg-sky-500";
  const safeIndex = index % CALENDAR_COLOR_CLASSES.length;
  return CALENDAR_COLOR_CLASSES[safeIndex];
}

function formatMonthYear(date: Date) {
  return date.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
}

/** The calendar day in the viewer's time zone (toISOString would give the UTC day, a day early in Dubai). */
function formatYmd(date: Date) {
  return localYmd(date);
}

function formatTimeRangeLabel(start: Date, end: Date | null): string {
  if (Number.isNaN(start.getTime())) return "";

  const startLabel = start.toLocaleTimeString(undefined, {
    hour: "2-digit", hour12: true,
    minute: "2-digit",
  }).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase());

  let endLabel: string;
  if (end && !Number.isNaN(end.getTime())) {
    endLabel = end.toLocaleTimeString(undefined, {
      hour: "2-digit", hour12: true,
      minute: "2-digit",
    }).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase());
  } else {
    const fallbackEnd = new Date(start.getTime() + DAY_VIEW_SLOT_MINUTES * 60 * 1000);
    endLabel = fallbackEnd.toLocaleTimeString(undefined, {
      hour: "2-digit", hour12: true,
      minute: "2-digit",
    }).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase());
  }

  return `${startLabel} - ${endLabel}`;
}


function getDoctorNameFromReason(reason: string | null): string | null {
  if (!reason) return null;
  const match = reason.match(/\[Doctor:\s*(.+?)\s*]/);
  if (!match) return null;
  const raw = match[1].trim();
  return raw || null;
}


export default function CalendarPage() {
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [appointments, setAppointments] = useState<CalendarAppointment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [providers, setProviders] = useState<ProviderOption[]>([]);
  const [providersLoading, setProvidersLoading] = useState(false);
  const [providersError, setProvidersError] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [doctorCalendars, setDoctorCalendars] = useState<DoctorCalendar[]>([]);
  const [view, setView] = useState<CalendarView>("month");
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [rangeEndDate, setRangeEndDate] = useState<Date | null>(null);
  const [isDraggingRange, setIsDraggingRange] = useState(false);
  const [staffSearch, setStaffSearch] = useState("");
  const [googleConnected, setGoogleConnected] = useState(false);
  // Google-style event card and editor.
  const [openEvent, setOpenEvent] = useState<{ event: CalendarAppointment; anchor: DOMRect } | null>(null);
  const [editor, setEditor] = useState<{ event: CalendarAppointment | null; date?: string; time?: string } | null>(null);
  const [deleting, setDeleting] = useState<CalendarAppointment | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [expandedDays, setExpandedDays] = useState<string[]>([]);
  const avatars = useUserAvatars();
  const [myEmail, setMyEmail] = useState<string | null>(null);
  const [googleEmail, setGoogleEmail] = useState<string | null>(null);
  const [googleNotice, setGoogleNotice] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const monthStart = useMemo(() => {
    return new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1);
  }, [visibleMonth]);

  const monthEnd = useMemo(() => {
    return new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0, 23, 59, 59, 999);
  }, [visibleMonth]);

  useEffect(() => {
    let isMounted = true;

    async function loadAppointments() {
      try {
        setLoading(true);
        setError(null);

        const fromIso = monthStart.toISOString();
        const toIso = monthEnd.toISOString();

        const { data, error } = await supabaseClient
          .from("appointments")
          .select(
            "id, calendar_owner_id, attendee_ids, guest_emails, notes, google_meet_link, google_event_id, google_attendees, google_organizer_email, google_html_link, source, patient_id, provider_id, start_time, end_time, status, reason, location, patient:patients(id, first_name, last_name, email, phone), provider:providers(id, name)",
          )
          .neq("status", "cancelled")
          .gte("start_time", fromIso)
          .lte("start_time", toIso)
          .order("start_time", { ascending: true });

        if (!isMounted) return;

        if (error || !data) {
          setError(error?.message ?? "Failed to load appointments.");
          setAppointments([]);
          setLoading(false);
          return;
        }

        setAppointments(data as unknown as CalendarAppointment[]);
        setLoading(false);
      } catch {
        if (!isMounted) return;
        setError("Failed to load appointments.");
        setAppointments([]);
        setLoading(false);
      }
    }

    void loadAppointments();

    return () => {
      isMounted = false;
    };
  }, [monthStart, monthEnd, refreshKey]);

  useEffect(() => {
    let isMounted = true;

    async function loadCurrentUser() {
      try {
        const { data, error } = await supabaseClient.auth.getUser();
        if (!isMounted) return;
        if (!error && data?.user) {
          setCurrentUserId(data.user.id);
          setMyEmail(data.user.email ?? null);
        } else {
          setCurrentUserId(null);
        }
      } catch {
        if (!isMounted) return;
        setCurrentUserId(null);
      }
    }

    void loadCurrentUser();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function loadProviders() {
      try {
        setProvidersLoading(true);
        setProvidersError(null);

        const { data, error } = await supabaseClient
          .from("users")
          .select("id, full_name, email")
          // Active staff only: deactivated people don't get a calendar here.
          .or("is_active.is.null,is_active.eq.true")
          .order("full_name", { ascending: true });

        if (!isMounted) return;

        if (error || !data) {
          setProviders([]);
          setProvidersError(error?.message ?? "Failed to load users.");
        } else {
          setProviders(
            (data as any[]).map((row) => {
              const fullName = (row.full_name as string | null) ?? null;
              const email = (row.email as string | null) ?? null;
              const rawName = fullName && fullName.trim().length > 0 ? fullName : email;
              const name = rawName && rawName.trim().length > 0 ? rawName : null;
              return {
                id: row.id as string,
                name,
                email,
              };
            }),
          );
        }

        setProvidersLoading(false);
      } catch {
        if (!isMounted) return;
        setProviders([]);
        setProvidersError("Failed to load users.");
        setProvidersLoading(false);
      }
    }

    void loadProviders();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (providers.length === 0) return;

    setDoctorCalendars((prev) => {
      if (prev.length > 0) return prev;

      const baseCalendars: DoctorCalendar[] = providers.map((provider, index) => {
        const rawName = provider.name ?? "Unnamed doctor";
        const trimmedName = rawName.trim() || "Unnamed doctor";

        let selected = true;
        if (currentUserId) {
          selected = provider.id === currentUserId;
        }

        return {
          id: provider.id,
          providerId: provider.id,
          name: trimmedName,
          color: getCalendarColorForIndex(index),
          selected,
        };
      });

      if (currentUserId) {
        const anySelected = baseCalendars.some((calendar) => calendar.selected);
        if (!anySelected && baseCalendars.length > 0) {
          baseCalendars[0] = {
            ...baseCalendars[0],
            selected: true,
          };
        }
      }

      const xavierIndex = baseCalendars.findIndex((calendar) => {
        const value = calendar.name.toLowerCase();
        return value.includes("xavier") && value.includes("tenorio");
      });

      if (xavierIndex > 0) {
        const [xavier] = baseCalendars.splice(xavierIndex, 1);
        baseCalendars.unshift(xavier);
      }

      return baseCalendars;
    });
  }, [providers, currentUserId]);


  useEffect(() => {
    if (!isDraggingRange) return;

    function handleMouseUp() {
      setIsDraggingRange(false);
    }

    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDraggingRange]);

  const appointmentsByDay = useMemo(() => {
    const map: Record<string, CalendarAppointment[]> = {};

    const selectedDoctorNames = doctorCalendars
      .filter((calendar) => calendar.selected)
      .map((calendar) => calendar.name.trim().toLowerCase())
      .filter((value) => value.length > 0);
    const selectedCalendarIds = new Set(
      doctorCalendars.filter((calendar) => calendar.selected).map((calendar) => calendar.providerId),
    );
    const hasAnyCalendars = doctorCalendars.length > 0;
    // The same Google meeting can arrive from several connected calendars; show it once.
    const seenGoogleEvents = new Set<string>();

    appointments.forEach((appt) => {
      if (hasAnyCalendars) {
        const doctorFromReason = getDoctorNameFromReason(appt.reason);
        const providerName = (appt.provider?.name ?? "").trim().toLowerCase();
        const doctorKey = (doctorFromReason ?? providerName).trim().toLowerCase();
        const onSelectedStaffCalendar =
          (appt.calendar_owner_id ? selectedCalendarIds.has(appt.calendar_owner_id) : false) ||
          (appt.attendee_ids ?? []).some((id) => selectedCalendarIds.has(id));
        const onSelectedNamedCalendar = Boolean(doctorKey) && selectedDoctorNames.includes(doctorKey);
        if (!onSelectedStaffCalendar && !onSelectedNamedCalendar) return;
      }

      if (appt.google_event_id) {
        if (seenGoogleEvents.has(appt.google_event_id)) return;
        seenGoogleEvents.add(appt.google_event_id);
      }

      const key = appt.start_time ? formatYmd(new Date(appt.start_time)) : null;
      if (!key) return;

      if (!map[key]) map[key] = [];
      map[key].push(appt);
    });

    return map;
  }, [appointments, doctorCalendars]);

  const gridDates = useMemo(() => {
    const dates: Date[] = [];
    const firstDayOfWeek = 0; // Sunday
    const firstOfMonth = new Date(
      visibleMonth.getFullYear(),
      visibleMonth.getMonth(),
      1,
    );
    const startWeekday = firstOfMonth.getDay();
    const diff = (startWeekday - firstDayOfWeek + 7) % 7;
    const gridStart = new Date(
      firstOfMonth.getFullYear(),
      firstOfMonth.getMonth(),
      firstOfMonth.getDate() - diff,
    );

    for (let i = 0; i < 42; i += 1) {
      const d = new Date(
        gridStart.getFullYear(),
        gridStart.getMonth(),
        gridStart.getDate() + i,
      );
      dates.push(d);
    }

    return dates;
  }, [visibleMonth]);

  const todayYmd = formatYmd(new Date());
  const visibleMonthIndex = visibleMonth.getMonth();

  const activeRangeDates = useMemo(() => {
    if (!selectedDate) return [] as Date[];
    if (view === "day" || !rangeEndDate) {
      return [selectedDate];
    }

    const start = selectedDate < rangeEndDate ? selectedDate : rangeEndDate;
    const end = selectedDate < rangeEndDate ? rangeEndDate : selectedDate;

    const dates: Date[] = [];
    const current = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    while (current <= end) {
      dates.push(new Date(current));
      current.setDate(current.getDate() + 1);
    }

    return dates;
  }, [view, selectedDate, rangeEndDate]);

  const timeSlots = useMemo(() => {
    const values: number[] = [];
    for (
      let minutes = DAY_VIEW_START_MINUTES;
      minutes < DAY_VIEW_END_MINUTES;
      minutes += DAY_VIEW_SLOT_MINUTES
    ) {
      values.push(minutes);
    }
    return values;
  }, []);


  function handleSelectDayView() {
    const base = selectedDate ?? new Date();
    const day = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate(),
    );
    setSelectedDate(day);
    setRangeEndDate(null);
    setView("day");
    setViewMenuOpen(false);
  }

  function handleSelectWeekView() {
    const base = selectedDate ?? new Date();
    const start = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate(),
    );
    const weekday = start.getDay();
    start.setDate(start.getDate() - weekday);

    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    end.setDate(start.getDate() + 6);

    setSelectedDate(start);
    setRangeEndDate(end);
    setView("range");
    setViewMenuOpen(false);
  }

  function handleSelectMonthView() {
    const base = selectedDate ?? new Date();
    setVisibleMonth(new Date(base.getFullYear(), base.getMonth(), 1));
    setSelectedDate(null);
    setRangeEndDate(null);
    setView("month");
    setViewMenuOpen(false);
  }

  function handleToggleCalendarSelected(calendarId: string) {
    setDoctorCalendars((prev) =>
      prev.map((calendar) =>
        calendar.id === calendarId
          ? { ...calendar, selected: !calendar.selected }
          : calendar,
      ),
    );
  }

  function formatTimeLabel(totalMinutes: number): string {
    if (totalMinutes === DAY_VIEW_END_MINUTES - DAY_VIEW_SLOT_MINUTES) {
      return "5:00 PM";
    }

    const minutes = totalMinutes % 60;
    if (minutes !== 0) return "";

    const hour = Math.floor(totalMinutes / 60);
    const suffix = hour >= 12 ? "PM" : "AM";
    let display = hour % 12;
    if (display === 0) display = 12;
    return `${display}:00 ${suffix}`;
  }






  function goToToday() {
    const now = new Date();
    setVisibleMonth(new Date(now.getFullYear(), now.getMonth(), 1));
  }

  function goPrevMonth() {
    setVisibleMonth((prev) =>
      new Date(prev.getFullYear(), prev.getMonth() - 1, 1),
    );
  }

  function goNextMonth() {
    setVisibleMonth((prev) =>
      new Date(prev.getFullYear(), prev.getMonth() + 1, 1),
    );
  }

  function handleMiniDayMouseDown(date: Date) {
    setSelectedDate(date);
    setRangeEndDate(null);
    setIsDraggingRange(true);
    setView("day");
  }

  function handleMiniDayMouseEnter(date: Date) {
    if (!isDraggingRange || !selectedDate) return;
    setRangeEndDate(date);
    setView("range");
  }

  const staffMembers: StaffMember[] = useMemo(
    () => providers.map((provider) => ({ id: provider.id, name: provider.name ?? provider.email ?? "Unknown", email: provider.email })),
    [providers],
  );
  const myEmails = [myEmail, googleEmail].filter((email): email is string => Boolean(email)).map((email) => email.toLowerCase());
  const deletingIsGuest = Boolean(
    deleting?.google_organizer_email && !myEmails.includes(deleting.google_organizer_email.toLowerCase()),
  );
  const deletingHasGuests = !deletingIsGuest && Boolean(
    deleting && googleConnected && deleting.google_event_id &&
      ((deleting.attendee_ids?.length ?? 0) > 0 || (deleting.guest_emails?.length ?? 0) > 0 || (deleting.google_attendees?.length ?? 0) > 1),
  );

  async function deleteMeeting(sendEmails: boolean) {
    if (!deleting) return;
    setDeleteBusy(true);
    const { error: deleteError } = await supabaseClient.from("appointments").update({ status: "cancelled" }).eq("id", deleting.id);
    if (deleteError) {
      setGoogleNotice(deleteError.message);
    } else {
      if (googleConnected && deleting.google_event_id) await pushToGoogleCalendar(deleting.id, false, sendEmails);
      setAppointments((current) => current.filter((row) => row.id !== deleting.id));
      setGoogleNotice(deletingIsGuest ? "Removed from your calendar." : sendEmails && deletingHasGuests ? "Meeting deleted. Guests were told." : "Meeting deleted.");
    }
    setDeleteBusy(false);
    setDeleting(null);
  }

  async function replyToEvent(event: CalendarAppointment, reply: Exclude<EventGuestReply, "needsAction">) {
    try {
      const result = await googleCalendarRequest<{ guests: GoogleGuest[] }>("rsvp", { appointmentId: event.id, response: reply });
      const updated = { ...event, google_attendees: result.guests };
      setAppointments((current) => current.map((row) => (row.id === event.id ? updated : row)));
      setOpenEvent((current) => (current && current.event.id === event.id ? { ...current, event: updated } : current));
    } catch (replyError) {
      setGoogleNotice(replyError instanceof Error ? replyError.message : "Could not send your reply.");
    }
  }

  function handleMonthDayClick(date: Date) {
    setVisibleMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    setSelectedDate(date);
    setRangeEndDate(null);
    setView("day");
  }

  return (
    <div className="flex min-h-[calc(100vh-96px)] gap-4 pb-4">
      {/* Phones: a round + above the dock to add a meeting, as in Google Calendar's app. */}
      <button
        type="button"
        onClick={() => setEditor({ event: null, date: formatYmd(selectedDate ?? new Date()) })}
        aria-label="New meeting"
        className="fixed right-4 z-[70] flex h-14 w-14 items-center justify-center rounded-2xl bg-[#111111] text-white shadow-[0_8px_28px_rgba(17,17,17,0.24)] sm:hidden"
        style={{ bottom: "calc(env(safe-area-inset-bottom) + 96px)" }}
      >
        <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
      {/* Left sidebar similar to Google Calendar */}
      <aside className="hidden w-64 flex-shrink-0 flex-col self-start overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700 md:flex">
        <div className="mb-3">
          <button
            type="button"
            onClick={() => setEditor({ event: null, date: formatYmd(selectedDate ?? new Date()) })}
            className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-brand-brown px-4 text-sm font-semibold text-white hover:opacity-90"
          >
            Create
          </button>
        </div>
        {/* Mini month */}
        <div className="mb-5 mt-4">
          <div className="mb-2 flex items-center justify-between text-sm font-semibold text-slate-900">
            <button
              type="button"
              onClick={goPrevMonth}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
              aria-label="Previous month"
            >
              <svg
                className="h-3 w-3"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 4 6 10l6 6" />
              </svg>
            </button>
            <span>{formatMonthYear(visibleMonth)}</span>
            <button
              type="button"
              onClick={goNextMonth}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
              aria-label="Next month"
            >
              <svg
                className="h-3 w-3"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m8 4 6 6-6 6" />
              </svg>
            </button>
          </div>
          <div className="grid grid-cols-7 text-[11px] font-semibold uppercase text-slate-500">
            {["S", "M", "T", "W", "T", "F", "S"].map((label, index) => (
              <div key={`${label}-${index}`} className="px-1 py-0.5 text-center">
                {label}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 text-xs">
            {gridDates.map((date) => {
              const ymd = formatYmd(date);
              const isToday = ymd === todayYmd;
              const isCurrentMonth = date.getMonth() === visibleMonthIndex;

              // Highlight if inside selected range
              const inRange = (() => {
                if (!selectedDate) return false;
                if (!rangeEndDate || view === "day") {
                  return ymd === formatYmd(selectedDate);
                }
                const start = selectedDate < rangeEndDate ? selectedDate : rangeEndDate;
                const end = selectedDate < rangeEndDate ? rangeEndDate : selectedDate;
                const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
                return d >= start && d <= end;
              })();

              return (
                <button
                  key={ymd + "mini"}
                  type="button"
                  onMouseDown={() => handleMiniDayMouseDown(date)}
                  onMouseEnter={() => handleMiniDayMouseEnter(date)}
                  onClick={() =>
                    setVisibleMonth(
                      new Date(date.getFullYear(), date.getMonth(), 1),
                    )
                  }
                  className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full text-xs ${
                    isCurrentMonth ? "text-slate-700" : "text-slate-400"
                  } ${
                    isToday
                      ? "bg-brand-olive font-semibold text-white"
                      : inRange
                        ? "bg-brand-olive-tint text-brand-brown"
                        : "hover:bg-slate-100"
                  }`}
                >
                  {date.getDate()}
                </button>
              );
            })}
          </div>
        </div>

        {/* Staff calendars */}
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Staff Calendars
          </p>
          {doctorCalendars.length > 5 && (
            <input
              type="text"
              value={staffSearch}
              onChange={(e) => setStaffSearch(e.target.value)}
              placeholder="Search staff..."
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
            />
          )}
          <div className="max-h-64 overflow-y-auto space-y-1">
            {providersLoading ? (
              <p className="text-[10px] text-slate-400">Loading providers...</p>
            ) : providersError ? (
              <p className="text-[10px] text-red-600">{providersError}</p>
            ) : doctorCalendars.length === 0 ? (
              <p className="text-[10px] text-slate-400">No staff calendars yet.</p>
            ) : (
              doctorCalendars
                .filter((c) => !staffSearch || c.name.toLowerCase().includes(staffSearch.toLowerCase()))
                .map((calendar) => (
                <label
                  key={calendar.id}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-1 py-1 text-sm text-slate-700 hover:bg-slate-50"
                >
                  <input
                    type="checkbox"
                    checked={calendar.selected}
                    onChange={() => handleToggleCalendarSelected(calendar.id)}
                    className="h-4 w-4 rounded border-slate-300 accent-[var(--brand-olive)]"
                  />
                  <span className="inline-flex items-center gap-1">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${calendar.color}`}
                    />
                    <span className="truncate">{calendar.name}</span>
                  </span>
                </label>
              ))
            )}
          </div>
        </div>

        {/* Booking pages / Other calendars placeholders */}
        <div className="mt-4 space-y-1 text-sm text-slate-500">
          <p className="font-semibold text-slate-700">Booking pages</p>
          <p className="text-slate-400">Coming soon</p>
        </div>
        <div className="mt-4 space-y-1 text-sm text-slate-500">
          <p className="font-semibold text-slate-700">Other calendars</p>
          <p className="text-slate-400">Coming soon</p>
        </div>
      </aside>

      {/* Main month view */}
      <div className="flex min-w-0 flex-1 flex-col space-y-4">
        {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div>}
        {loading && appointments.length === 0 && <p className="text-xs text-slate-500">Loading meetings...</p>}
        {googleNotice && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            <span className="break-all">{googleNotice}</span>
            <button type="button" onClick={() => setGoogleNotice(null)} className="shrink-0 font-semibold">
              Dismiss
            </button>
          </div>
        )}
        {/* Calendar header controls */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="hidden text-2xl font-semibold text-slate-900 sm:block">Google Calendar</h1>
            <button
              type="button"
              onClick={goToToday}
              className="inline-flex h-9 items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Today
            </button>
            <div className="inline-flex h-9 items-center rounded-full border border-slate-300 bg-white px-1 text-slate-600">
              <button
                type="button"
                onClick={goPrevMonth}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full hover:bg-slate-100"
                aria-label="Previous month"
              >
                <svg
                  className="h-3 w-3"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 4 6 10l6 6" />
                </svg>
              </button>
              <button
                type="button"
                onClick={goNextMonth}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full hover:bg-slate-100"
                aria-label="Next month"
              >
                <svg
                  className="h-3 w-3"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m8 4 6 6-6 6" />
                </svg>
              </button>
            </div>
            {/* Phones: the month is the page title, as in Google Calendar's app. */}
            <span className="order-first w-full text-[26px] font-semibold leading-tight tracking-[-0.03em] text-slate-900 sm:order-none sm:w-auto sm:text-lg sm:tracking-normal">
              {view === "month" && (
                <>
                  {/* Phones: the month alone; the month chips below mark where the year changes. */}
                  <span className="sm:hidden">{visibleMonth.toLocaleDateString(undefined, { month: "long" })}</span>
                  <span className="hidden sm:inline">{formatMonthYear(visibleMonth)}</span>
                </>
              )}
              {view === "day" &&
                selectedDate &&
                selectedDate.toLocaleDateString(undefined, {
                  weekday: "long",
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
              {view === "range" && activeRangeDates.length > 0 && (
                <>
                  {activeRangeDates[0].toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                  })}
                  {" – "}
                  {activeRangeDates[activeRangeDates.length - 1].toLocaleDateString(
                    undefined,
                    {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    },
                  )}
                </>
              )}
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600">
            {/* Google Calendar connection: a gear opposite the title, its details in a small panel. */}
            <GoogleCalendarConnect
              compact
              onSynced={() => setRefreshKey((key) => key + 1)}
              onStatusChange={(connected, email) => {
                setGoogleConnected(connected);
                setGoogleEmail(connected ? email ?? null : null);
              }}
            />
            <div className="relative">
              <button
                type="button"
                onClick={() => setViewMenuOpen((prev) => !prev)}
                aria-label="Calendar view"
                className={`inline-flex h-9 items-center gap-1 rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 ${PHONE_ICON_BUTTON}`}
              >
                <ActionLabel icon="views" label={view === "month" ? "Month" : activeRangeDates.length === 1 ? "Day" : "Week"} />
                <svg
                  className="h-3 w-3 text-slate-500 max-sm:hidden"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m6 8 4 4 4-4" />
                </svg>
              </button>
              {viewMenuOpen ? (
                <div className="absolute right-0 z-20 mt-1 min-w-[140px] rounded-xl border border-slate-200 bg-white p-1 text-sm shadow-lg">
                  <button
                    type="button"
                    onClick={handleSelectDayView}
                    className="block w-full rounded-lg px-3 py-2 text-left text-slate-700 hover:bg-slate-50"
                  >
                    Day
                  </button>
                  <button
                    type="button"
                    onClick={handleSelectWeekView}
                    className="block w-full rounded-lg px-3 py-2 text-left text-slate-700 hover:bg-slate-50"
                  >
                    Week
                  </button>
                  <button
                    type="button"
                    onClick={handleSelectMonthView}
                    className="block w-full rounded-lg px-3 py-2 text-left text-slate-700 hover:bg-slate-50"
                  >
                    Month
                  </button>
                </div>
              ) : null}
            </div>
            <Link
              href="/appointments/cancelled"
              aria-label="Cancelled"
              className={`inline-flex h-9 items-center rounded-full border border-rose-200 bg-white px-4 text-sm font-semibold text-rose-600 hover:bg-rose-50 ${PHONE_ICON_BUTTON}`}
            >
              <ActionLabel icon="calendarX" label="Cancelled" />
            </Link>
          </div>
        </div>
        {/* Phones, as in Google Calendar's app: a row of month chips to jump between months. */}
        {view === "month" && (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:hidden [&::-webkit-scrollbar]:hidden">
            {Array.from({ length: 13 }, (_, i) => new Date(new Date().getFullYear(), new Date().getMonth() - 1 + i, 1)).map((month, i, all) => {
              const active = month.getFullYear() === visibleMonth.getFullYear() && month.getMonth() === visibleMonth.getMonth();
              const newYear = i > 0 && month.getFullYear() !== all[i - 1].getFullYear();
              return (
                <span key={month.toISOString()} className="flex shrink-0 items-center gap-2">
                  {newYear && <span className="text-[13px] font-semibold text-slate-500">{month.getFullYear()}</span>}
                  <button
                    type="button"
                    onClick={() => setVisibleMonth(month)}
                    className={`!min-h-0 !min-w-0 rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${active ? "bg-[#111111] text-white" : "border border-slate-300 bg-white text-slate-700"}`}
                  >
                    {month.toLocaleDateString("en-GB", { month: "short" })}
                  </button>
                </span>
              );
            })}
          </div>
        )}
        {view === "month" ? (
          <div className="-mx-4 flex-1 overflow-hidden border-y border-slate-200 bg-white sm:mx-0 sm:rounded-2xl sm:border">
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((label) => (
                <div key={label} className="px-0 py-2 text-center sm:px-3 sm:py-2.5 sm:text-left">
                  <span className="sm:hidden">{label[0]}</span>
                  <span className="hidden sm:inline">{label}</span>
                </div>
              ))}
            </div>
            <div className="grid flex-1 grid-cols-7 text-sm">
              {gridDates.map((date) => {
                const ymd = formatYmd(date);
                const isToday = ymd === todayYmd;
                const isCurrentMonth = date.getMonth() === visibleMonthIndex;
                const dayAppointments = appointmentsByDay[ymd] ?? [];
                const expanded = expandedDays.includes(ymd);
                const shown = expanded ? dayAppointments : dayAppointments.slice(0, MONTH_CELL_LIMIT);
                const hidden = dayAppointments.length - shown.length;

                return (
                  <div
                    key={ymd}
                    role="button"
                    tabIndex={0}
                    aria-label={`New meeting on ${date.toLocaleDateString("en-GB", { day: "numeric", month: "long" })}`}
                    // Clicking the empty part of a day starts a new meeting on that day, like Google.
                    onClick={() => setEditor({ event: null, date: ymd })}
                    onKeyDown={(keyEvent) => {
                      if (keyEvent.key === "Enter") setEditor({ event: null, date: ymd });
                    }}
                    className={`group/day flex min-h-[104px] cursor-pointer flex-col border-b border-r border-slate-200 p-0.5 text-left sm:min-h-[120px] sm:p-1.5 transition-colors [&:nth-child(7n)]:border-r-0 ${
                      isCurrentMonth ? "bg-white hover:bg-slate-50" : "bg-slate-50 text-slate-400 hover:bg-slate-100"
                    }`}
                  >
                    <div className="mb-0.5 flex items-center justify-center px-1 sm:mb-1 sm:justify-between">
                      <button
                        type="button"
                        title="Open this day"
                        onClick={(clickEvent) => {
                          clickEvent.stopPropagation();
                          handleMonthDayClick(date);
                        }}
                        className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[12px] font-medium max-sm:!min-h-0 sm:h-7 sm:min-w-7 sm:text-sm ${
                          isToday
                            ? "bg-brand-olive text-white"
                            : isCurrentMonth
                              ? "text-slate-800 hover:bg-brand-olive-tint"
                              : "text-slate-400 hover:bg-slate-200"
                        }`}
                      >
                        {date.getDate()}
                      </button>
                      <span className="hidden text-lg leading-none text-slate-300 opacity-0 transition-opacity group-hover/day:opacity-100 sm:inline" aria-hidden>
                        +
                      </span>
                    </div>
                    <div className="space-y-0.5 sm:space-y-1">
                      {shown.map((appt) => {
                        const start = new Date(appt.start_time);
                        const end = appt.end_time ? new Date(appt.end_time) : null;
                        const ownerCalendar = doctorCalendars.find((calendar) => calendar.providerId === appt.calendar_owner_id);
                        return (
                          <button
                            key={appt.id}
                            type="button"
                            onMouseDown={(mouseEvent) => mouseEvent.stopPropagation()}
                            onClick={(clickEvent) => {
                              clickEvent.stopPropagation();
                              setOpenEvent({ event: appt, anchor: clickEvent.currentTarget.getBoundingClientRect() });
                            }}
                            className={`flex w-full items-start gap-1.5 text-left transition-colors max-sm:!min-h-0 max-sm:!min-w-0 sm:rounded-lg sm:border sm:px-2 sm:py-1 ${
                              openEvent?.event.id === appt.id
                                ? "sm:border-brand-olive sm:bg-brand-olive-tint"
                                : "sm:border-slate-200 sm:bg-white sm:hover:border-brand-olive sm:hover:bg-brand-olive-tint/60"
                            }`}
                          >
                            {/* Phones: a small filled chip with the title only, as in Google Calendar's app. */}
                            <span className={`block w-full truncate rounded-[4px] px-1 text-[10px] font-semibold leading-4 text-white sm:hidden ${ownerCalendar?.color ?? "bg-brand-olive"}`}>{eventTitle(appt.reason)}</span>
                            <span className={`mt-1.5 hidden h-2 w-2 shrink-0 rounded-full sm:block ${ownerCalendar?.color ?? "bg-brand-olive"}`} />
                            <span className="hidden min-w-0 sm:block">
                              <span className="block truncate text-xs font-semibold text-slate-900">{eventTitle(appt.reason)}</span>
                              <span className="block truncate text-[11px] text-slate-500">{formatTimeRangeLabel(start, end)}</span>
                            </span>
                          </button>
                        );
                      })}
                      {dayAppointments.length > MONTH_CELL_LIMIT && (
                        <button
                          type="button"
                          onClick={(clickEvent) => {
                            clickEvent.stopPropagation();
                            setExpandedDays((current) => (current.includes(ymd) ? current.filter((day) => day !== ymd) : [...current, ymd]));
                          }}
                          className="w-full rounded-lg px-1 py-0 text-left text-[10px] font-semibold text-brand-olive hover:bg-brand-olive-tint max-sm:!min-h-0 sm:px-2 sm:py-0.5 sm:text-xs"
                        >
                          {expanded ? "Show less" : `+${hidden} more`}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-white text-xs">
            <div className="flex h-full">
              {/* Time axis */}
              <div className="w-16 border-r border-slate-100 bg-slate-50/80">
                {/* Spacer to align 8:00 AM label with first timeslot row */}
                <div
                  className="border-b border-slate-100"
                  style={{ height: DAY_VIEW_SLOT_HEIGHT }}
                />
                {timeSlots.map((totalMinutes) => (
                  <div
                    key={totalMinutes}
                    className="flex items-start justify-end pr-2 text-[10px] text-slate-400"
                    style={{ height: DAY_VIEW_SLOT_HEIGHT }}
                  >
                    {formatTimeLabel(totalMinutes)}
                  </div>
                ))}
              </div>
              {/* Day columns */}
              <div className="flex-1 overflow-auto">
                <div className="min-w-full">
                  {/* Header row for each day in the range */}
                  <div className="flex border-b border-slate-100 bg-slate-50/80 text-[11px] font-medium text-slate-500">
                    {activeRangeDates.map((date) => (
                      <div
                        key={formatYmd(date)}
                        className="flex-1 px-2 py-2 text-center border-r border-slate-100 last:border-r-0"
                      >
                        <div className="text-[10px] uppercase tracking-wide text-slate-500">
                          {date.toLocaleDateString(undefined, { weekday: "short" })}
                        </div>
                        <div className="text-sm font-semibold text-slate-800">
                          {date.getDate()}
                        </div>
                      </div>
                    ))}
                  </div>
                  {/* Columns with vertical separators and appointments */}
                  <div
                    className="flex relative"
                    style={{
                      height:
                        (DAY_VIEW_END_MINUTES - DAY_VIEW_START_MINUTES) *
                        (DAY_VIEW_SLOT_HEIGHT / DAY_VIEW_SLOT_MINUTES),
                    }}
                  >
                    {activeRangeDates.map((date) => {
                      const ymd = formatYmd(date);
                      const dayAppointments = appointmentsByDay[ymd] ?? [];

                      return (
                        <div
                          key={ymd}
                          className="relative flex-1 border-r border-slate-100 last:border-r-0"
                        >
                          {/* Horizontal slot lines / clickable empty timeslots */}
                          {timeSlots.map((totalMinutes) => (
                            <button
                              key={totalMinutes}
                              type="button"
                              onClick={() => {
                                const hours = Math.floor(totalMinutes / 60);
                                const minutes = totalMinutes % 60;
                                setEditor({
                                  event: null,
                                  date: formatYmd(date),
                                  time: `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`,
                                });
                              }}
                              className="block w-full border-t border-slate-100 text-left focus:outline-none"
                              style={{ height: DAY_VIEW_SLOT_HEIGHT, background: "transparent" }}
                            />
                          ))}

                          {dayAppointments.map((appt) => {
                            const start = new Date(appt.start_time);
                            if (Number.isNaN(start.getTime())) return null;

                            const rawStartMinutes =
                              start.getHours() * 60 + start.getMinutes();
                            const topMinutes = Math.max(
                              rawStartMinutes - DAY_VIEW_START_MINUTES,
                              0,
                            );

                            let end = appt.end_time ? new Date(appt.end_time) : null;
                            let endMinutes =
                              end && !Number.isNaN(end.getTime())
                                ? end.getHours() * 60 + end.getMinutes()
                                : rawStartMinutes + DAY_VIEW_SLOT_MINUTES * 2;

                            endMinutes = Math.min(endMinutes, DAY_VIEW_END_MINUTES);
                            const durationMinutes = Math.max(
                              endMinutes - rawStartMinutes,
                              DAY_VIEW_SLOT_MINUTES,
                            );

                            const top =
                              (topMinutes / DAY_VIEW_SLOT_MINUTES) *
                              DAY_VIEW_SLOT_HEIGHT;
                            const height =
                              (durationMinutes / DAY_VIEW_SLOT_MINUTES) *
                              DAY_VIEW_SLOT_HEIGHT;

                            const timeLabel = formatTimeRangeLabel(
                              start,
                              end && !Number.isNaN(end.getTime()) ? end : null,
                            );

                            const patientName = `${appt.patient?.first_name ?? ""} ${
                              appt.patient?.last_name ?? ""
                            }`
                              .trim()
                              .replace(/\s+/g, " ");

                            return (
                              <button
                                key={`${ymd}-${appt.id}`}
                                type="button"
                                onMouseDown={(event) => event.stopPropagation()}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setOpenEvent({ event: appt, anchor: event.currentTarget.getBoundingClientRect() });
                                }}
                                className={`absolute left-2 right-2 overflow-hidden rounded-lg border px-2 py-1 text-left transition-colors ${
                                  openEvent?.event.id === appt.id
                                    ? "border-brand-olive bg-brand-olive-tint"
                                    : "border-slate-200 bg-white hover:border-brand-olive hover:bg-brand-olive-tint/60"
                                }`}
                                style={{
                                  top,
                                  height,
                                }}
                              >
                                <div className="truncate text-xs font-semibold text-slate-900">
                                  {patientName || eventTitle(appt.reason)}
                                </div>
                                <div className="truncate text-[11px] text-slate-500">{timeLabel}</div>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
        {openEvent ? (
          <EventPopover
            key={openEvent.event.id}
            event={openEvent.event as unknown as CalendarEvent}
            anchor={openEvent.anchor}
            staff={staffMembers}
            currentUserId={currentUserId}
            myEmails={myEmails}
            colour="#66683F"
            avatars={avatars}
            onClose={() => setOpenEvent(null)}
            onEdit={() => {
              setEditor({ event: openEvent.event });
              setOpenEvent(null);
            }}
            onDelete={() => {
              setDeleting(openEvent.event);
              setOpenEvent(null);
            }}
            onReply={(reply) => replyToEvent(openEvent.event, reply)}
          />
        ) : null}
        {editor ? (
          <EventEditor
            event={editor.event as unknown as CalendarEvent | null}
            initialDate={editor.date}
            initialTime={editor.time}
            staff={staffMembers}
            currentUserId={currentUserId}
            googleConnected={googleConnected}
            avatars={avatars}
            onClose={() => setEditor(null)}
            onSaved={(message) => {
              setEditor(null);
              if (message) setGoogleNotice(message);
              setRefreshKey((key) => key + 1);
            }}
          />
        ) : null}
        {deleting ? createPortal(
          <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4">
            <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40" onClick={() => !deleteBusy && setDeleting(null)} />
            <div role="alertdialog" aria-modal="true" className="relative z-10 w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
              <h3 className="text-xl font-semibold text-slate-900">{deletingIsGuest ? "Remove from your calendar?" : "Delete this meeting?"}</h3>
              <p className="mt-2 text-sm text-slate-600">
                {deletingIsGuest
                  ? "It will be removed from your Google Calendar. The organiser and other guests keep it."
                  : deletingHasGuests
                  ? "It will be removed from Google Calendar. Would you like to send cancellation emails to the guests?"
                  : "It will be removed from Cream and Google Calendar."}
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" disabled={deleteBusy} onClick={() => setDeleting(null)} className="h-10 rounded-full px-4 text-sm font-semibold text-slate-600 hover:bg-slate-100">
                  Cancel
                </button>
                {deletingHasGuests && (
                  <button type="button" disabled={deleteBusy} onClick={() => void deleteMeeting(false)} className="h-10 rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                    Delete, don&apos;t send
                  </button>
                )}
                <button type="button" disabled={deleteBusy} onClick={() => void deleteMeeting(!deletingIsGuest)} className="h-10 rounded-full bg-rose-600 px-5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50">
                  {deleteBusy ? "Deleting..." : deletingIsGuest ? "Remove" : deletingHasGuests ? "Delete and send" : "Delete"}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        ) : null}
      </div>
    </div>
  );
}
