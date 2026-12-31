"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { supabaseClient } from "@/lib/supabaseClient";
import { authHeaders, pushToGoogleCalendar } from "@/components/GoogleCalendarConnect";
import {
  CALENDAR_EVENT_COLUMNS,
  REPLY_LABEL,
  eventTitle,
  guestRows,
  localHm,
  localYmd,
  plainDescription,
  type CalendarEvent,
  type GuestRow,
  type StaffMember,
} from "@/lib/calendarEvent";
import TimeField from "@/components/TimeField";

const LABEL = "mb-1.5 block text-xs font-medium text-slate-600";
const FIELD =
  "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none";
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

type Props = {
  /** The meeting being edited; missing for a new one. */
  event: CalendarEvent | null;
  /** Prefill for a new meeting (YYYY-MM-DD and HH:MM). */
  initialDate?: string;
  initialTime?: string;
  staff: StaffMember[];
  currentUserId: string | null;
  googleConnected: boolean;
  /** Profile pictures by user id. */
  avatars: Record<string, string | null>;
  onClose: () => void;
  onSaved: (message: string | null) => void;
};

function addMinutes(hm: string, minutes: number) {
  const [h, m] = hm.split(":").map(Number);
  const total = Math.min(h * 60 + m + minutes, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function nextHalfHour() {
  const now = new Date();
  const minutes = now.getHours() * 60 + now.getMinutes();
  const rounded = Math.min(Math.ceil(minutes / 30) * 30, 23 * 60);
  return `${String(Math.floor(rounded / 60)).padStart(2, "0")}:${String(rounded % 60).padStart(2, "0")}`;
}

/** Create or edit a meeting, like Google Calendar's event editor. */
type PlaceOption = { id: string; name: string; detail: string; label: string };

function GuestAvatar({ name, email, url }: { name: string | null; email: string; url: string | null | undefined }) {
  const letters = (name || email).split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-olive-tint text-xs font-semibold text-brand-olive">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : letters}
    </span>
  );
}

/** Phones don't jump straight into typing: the keyboard would push the new sheet's top off screen. */
const wideScreen = () => typeof window !== "undefined" && window.matchMedia("(min-width: 641px)").matches;

export default function EventEditor({ event, initialDate, initialTime, staff, currentUserId, googleConnected, avatars, onClose, onSaved }: Props) {
  const start = event ? new Date(event.start_time) : null;
  const end = event?.end_time ? new Date(event.end_time) : null;
  const ownerEmail = staff.find((member) => member.id === (event?.calendar_owner_id ?? currentUserId))?.email ?? null;
  const myEmail = staff.find((member) => member.id === currentUserId)?.email?.toLowerCase() ?? null;

  const [title, setTitle] = useState(event ? eventTitle(event.reason).replace(/^\(No title\)$/, "") : "");
  const [date, setDate] = useState(start ? localYmd(start) : initialDate ?? localYmd(new Date()));
  const [startTime, setStartTime] = useState(start ? localHm(start) : initialTime ?? nextHalfHour());
  const [endTime, setEndTime] = useState(end ? localHm(end) : addMinutes(start ? localHm(start) : initialTime ?? nextHalfHour(), 60));
  const [location, setLocation] = useState(event?.location ?? "");
  const [description, setDescription] = useState(plainDescription(event?.notes));
  const [addMeet, setAddMeet] = useState(!event);
  const [removeMeet, setRemoveMeet] = useState(false);
  const meetLink = removeMeet ? null : event?.google_meet_link ?? null;
  const [places, setPlaces] = useState<PlaceOption[]>([]);
  const [placesOpen, setPlacesOpen] = useState(false);
  const [placesConfigured, setPlacesConfigured] = useState(true);
  const placeTimer = useRef<number | null>(null);

  // Google Maps place suggestions while typing a location.
  useEffect(() => {
    if (placeTimer.current) window.clearTimeout(placeTimer.current);
    const query = location.trim();
    if (!placesOpen || query.length < 2 || /^https?:\/\//.test(query)) {
      placeTimer.current = null;
      return;
    }
    placeTimer.current = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/places?q=${encodeURIComponent(query)}`, { headers: await authHeaders() });
        const data = (await response.json()) as { places?: PlaceOption[]; configured?: boolean };
        setPlacesConfigured(data.configured !== false);
        setPlaces(data.places ?? []);
      } catch {
        setPlaces([]);
      }
    }, 250);
    return () => {
      if (placeTimer.current) window.clearTimeout(placeTimer.current);
    };
  }, [location, placesOpen]);
  const [guests, setGuests] = useState<GuestRow[]>(() =>
    event ? guestRows(event, staff, event.google_organizer_email ?? ownerEmail).filter((guest) => guest.email.toLowerCase() !== myEmail) : [],
  );
  const [guestInput, setGuestInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [askToSend, setAskToSend] = useState(false);

  const suggestions = useMemo(() => {
    const query = guestInput.trim().toLowerCase();
    if (!query) return [];
    const taken = new Set(guests.map((guest) => guest.email.toLowerCase()));
    return staff
      .filter((member) => member.email && !taken.has(member.email.toLowerCase()) && member.id !== currentUserId)
      .filter((member) => member.name.toLowerCase().includes(query) || (member.email ?? "").toLowerCase().includes(query))
      .slice(0, 6);
  }, [guestInput, guests, staff, currentUserId]);

  function addGuest(email: string, member?: StaffMember) {
    const clean = email.trim().toLowerCase();
    if (!EMAIL.test(clean)) {
      setError("Enter a valid email address.");
      return;
    }
    setError(null);
    setGuests((current) =>
      current.some((guest) => guest.email.toLowerCase() === clean)
        ? current
        : [...current, { email: clean, name: member?.name ?? null, staffId: member?.id ?? null, response: null, organizer: false, optional: false }],
    );
    setGuestInput("");
  }

  function startSave(submitEvent: React.FormEvent) {
    submitEvent.preventDefault();
    setError(null);
    if (!date || !startTime || !endTime) {
      setError("Choose a date, start and end time.");
      return;
    }
    if (endTime <= startTime) {
      setError("The end time must be after the start time.");
      return;
    }
    // Like Google: with guests, ask whether to email them the invitation or update.
    if (googleConnected && guests.length > 0) {
      setAskToSend(true);
      return;
    }
    void save(true);
  }

  async function save(sendEmails: boolean) {
    setAskToSend(false);
    setSaving(true);
    const startIso = new Date(`${date}T${startTime}:00`).toISOString();
    const endIso = new Date(`${date}T${endTime}:00`).toISOString();
    const staffByEmail = new Map(staff.filter((member) => member.email).map((member) => [member.email!.toLowerCase(), member.id]));
    const attendeeIds = [...new Set(guests.map((guest) => guest.staffId ?? staffByEmail.get(guest.email.toLowerCase()) ?? null).filter((id): id is string => Boolean(id)))];
    const guestEmails = guests
      .filter((guest) => !(guest.staffId ?? staffByEmail.get(guest.email.toLowerCase())))
      .map((guest) => guest.email.toLowerCase());

    const fields = {
      reason: title.trim() || "(No title)",
      notes: description.trim() || null,
      location: location.trim() || null,
      start_time: startIso,
      end_time: endIso,
      attendee_ids: attendeeIds,
      guest_emails: guestEmails,
      ...(removeMeet ? { google_meet_link: null } : {}),
    };

    const result = event
      ? await supabaseClient.from("appointments").update(fields).eq("id", event.id).select(CALENDAR_EVENT_COLUMNS).single()
      : await supabaseClient
          .from("appointments")
          .insert({ ...fields, status: "scheduled", source: "manual", calendar_owner_id: currentUserId, patient_id: null, contact_id: null })
          .select(CALENDAR_EVENT_COLUMNS)
          .single();

    if (result.error || !result.data) {
      setSaving(false);
      setError(result.error?.message ?? "Could not save the meeting.");
      return;
    }

    const saved = result.data as unknown as CalendarEvent;
    let message: string | null = null;
    if (googleConnected) {
      const wantsMeet = addMeet && !saved.google_meet_link;
      const pushed = await pushToGoogleCalendar(saved.id, wantsMeet, sendEmails, removeMeet);
      if (pushed.pushed) {
        message = event
          ? sendEmails && guests.length
            ? "Saved. Guests were sent the update."
            : "Saved to Google Calendar."
          : sendEmails && guests.length
            ? "Added to Google Calendar. Invitations sent."
            : "Added to Google Calendar.";
      } else {
        message = `Saved in Cream, but Google Calendar did not take it (${pushed.reason}).`;
      }
    } else if (guests.length || addMeet) {
      message = "Saved in Cream. Connect your Google Calendar to send invitations and add Meet links.";
    }
    setSaving(false);
    onSaved(message);
  }

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center px-4 py-6">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/30" onClick={() => !saving && onClose()} />
      <form onSubmit={startSave} className="relative z-10 flex max-h-[calc(100vh-3rem)] w-full max-w-xl flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between rounded-t-2xl bg-white px-6 pb-2 pt-6">
          <h3 className="text-lg font-semibold text-slate-900">{event ? "Edit meeting" : "New meeting"}</h3>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-white/60">
            ×
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-6">
          {error && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </p>
          )}

          <div>
            <label className={LABEL} htmlFor="event-title">Title</label>
            <input id="event-title" value={title} onChange={(changeEvent) => setTitle(changeEvent.target.value)} placeholder="Add title" autoFocus={wideScreen()} className={`${FIELD} text-base`} />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
            <div>
              <label className={LABEL} htmlFor="event-date">Date</label>
              <input id="event-date" type="date" required value={date} onChange={(changeEvent) => setDate(changeEvent.target.value)} className={FIELD} />
            </div>
            <div>
              <label className={LABEL} htmlFor="event-start">Start</label>
              <TimeField
                id="event-start"
                step={15}
                value={startTime}
                onChange={(next) => {
                  // Keep the meeting's length when the start moves, like Google.
                  const [sh, sm] = startTime.split(":").map(Number);
                  const [eh, em] = endTime.split(":").map(Number);
                  const length = Math.max(eh * 60 + em - (sh * 60 + sm), 15);
                  setStartTime(next);
                  if (next) setEndTime(addMinutes(next, length));
                }}
                className={FIELD}
              />
            </div>
            <div>
              <label className={LABEL} htmlFor="event-end">End</label>
              <TimeField id="event-end" step={15} value={endTime} onChange={setEndTime} className={FIELD} />
            </div>
          </div>

          <div>
            <span className={LABEL}>Google Meet</span>
            {meetLink ? (
              <div className="flex flex-wrap items-center gap-3">
                <a href={meetLink} target="_blank" rel="noreferrer" className="inline-flex items-center rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90">
                  Join with Google Meet
                </a>
                <span className="min-w-0 flex-1 truncate text-xs text-slate-500">{meetLink.replace(/^https?:\/\//, "")}</span>
                <button
                  type="button"
                  onClick={() => {
                    setRemoveMeet(true);
                    setAddMeet(false);
                  }}
                  className="rounded-full border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Remove Meet
                </button>
              </div>
            ) : (
              <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800 hover:bg-slate-50">
                <input type="checkbox" checked={addMeet} onChange={(changeEvent) => setAddMeet(changeEvent.target.checked)} className="h-4 w-4 accent-[var(--brand-olive)]" />
                {removeMeet ? "Add a new Google Meet link" : "Add Google Meet video conferencing"}
              </label>
            )}
            {removeMeet && !addMeet && <p className="mt-1.5 text-xs text-slate-500">The Meet link will be removed when you save.</p>}
          </div>

          <div>
            <label className={LABEL} htmlFor="event-guests">Guests</label>
            <div className="relative">
              <input
                id="event-guests"
                value={guestInput}
                onChange={(changeEvent) => setGuestInput(changeEvent.target.value)}
                onKeyDown={(keyEvent) => {
                  if (keyEvent.key === "Enter" || keyEvent.key === "," || keyEvent.key === "Tab") {
                    if (!guestInput.trim()) return;
                    keyEvent.preventDefault();
                    if (suggestions[0] && !guestInput.includes("@")) addGuest(suggestions[0].email as string, suggestions[0]);
                    else addGuest(guestInput.replace(/,$/, ""));
                  }
                }}
                placeholder="Add a teammate or type an email"
                autoComplete="off"
                className={FIELD}
              />
              {suggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-12 z-20 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
                  {suggestions.map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      onMouseDown={(mouseEvent) => {
                        mouseEvent.preventDefault();
                        addGuest(member.email as string, member);
                      }}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50"
                    >
                      <span className="flex items-center gap-2 font-medium text-slate-900">
                        <GuestAvatar name={member.name} email={member.email ?? ""} url={avatars[member.id]} />
                        {member.name}
                      </span>
                      <span className="truncate text-xs text-slate-500">{member.email}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {guests.length > 0 && (
              <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
                {guests.map((guest) => (
                  <li key={guest.email} className="flex items-center justify-between gap-3 px-3 py-2">
                    <GuestAvatar name={guest.name} email={guest.email} url={guest.staffId ? avatars[guest.staffId] : null} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-slate-900">{guest.name || guest.email}</span>
                      <span className="block truncate text-xs text-slate-500">
                        {[guest.name ? guest.email : null, guest.organizer ? "Organiser" : null, guest.response ? REPLY_LABEL[guest.response] : null].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {!guest.organizer && (
                      <button
                        type="button"
                        onClick={() => setGuests((current) => current.filter((row) => row.email !== guest.email))}
                        aria-label={`Remove ${guest.email}`}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
                      >
                        ×
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <label className={LABEL} htmlFor="event-location">Location</label>
            <div className="relative">
              <input
                id="event-location"
                value={location}
                onChange={(changeEvent) => {
                  setLocation(changeEvent.target.value);
                  setPlacesOpen(true);
                }}
                onFocus={() => setPlacesOpen(true)}
                onBlur={() => window.setTimeout(() => setPlacesOpen(false), 150)}
                placeholder="Search Google Maps or type a place"
                autoComplete="off"
                className={FIELD}
              />
              {placesOpen && places.length > 0 && location.trim().length >= 2 && (
                <div className="absolute left-0 right-0 top-12 z-20 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
                  {places.map((place) => (
                    <button
                      key={place.id}
                      type="button"
                      onMouseDown={(mouseEvent) => {
                        mouseEvent.preventDefault();
                        setLocation(place.label);
                        setPlaces([]);
                        setPlacesOpen(false);
                      }}
                      className="flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-slate-50"
                    >
                      <svg className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-slate-900">{place.name}</span>
                        {place.detail && <span className="block truncate text-xs text-slate-500">{place.detail}</span>}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {!placesConfigured && <p className="mt-1.5 text-xs text-slate-500">Google Maps search isn&apos;t switched on yet, so type the place yourself.</p>}
          </div>

          <div>
            <label className={LABEL} htmlFor="event-description">Description</label>
            <textarea
              id="event-description"
              value={description}
              onChange={(changeEvent) => setDescription(changeEvent.target.value)}
              rows={4}
              placeholder="Add description"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
            />
          </div>

          {!googleConnected && (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">Connect your Google Calendar to send invitations and add Meet links.</p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <button type="button" onClick={onClose} disabled={saving} className="h-10 rounded-full border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="h-10 rounded-full bg-brand-brown px-6 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {saving ? "Saving..." : "Save"}
          </button>
        </div>

        {askToSend && (
          <div className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-black/30 p-6">
            <div role="alertdialog" aria-modal="true" className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
              <h4 className="text-lg font-semibold text-slate-900">{event ? "Send update emails?" : "Send invitation emails?"}</h4>
              <p className="mt-2 text-sm text-slate-600">
                {event ? "Would you like to send update emails to the existing guests?" : "Would you like to send invitation emails to the guests?"}
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setAskToSend(false)} className="h-10 rounded-full px-4 text-sm font-semibold text-slate-600 hover:bg-slate-100">
                  Back to editing
                </button>
                <button type="button" onClick={() => void save(false)} className="h-10 rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                  Don&apos;t send
                </button>
                <button type="button" onClick={() => void save(true)} className="h-10 rounded-full bg-brand-brown px-5 text-sm font-semibold text-white hover:opacity-90">
                  Send
                </button>
              </div>
            </div>
          </div>
        )}
      </form>
    </div>,
    document.body,
  );
}
