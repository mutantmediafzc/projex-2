"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  REPLY_LABEL,
  eventTitle,
  eventWhen,
  guestRows,
  plainDescription,
  type CalendarEvent,
  type EventGuestReply,
  type StaffMember,
} from "@/lib/calendarEvent";

type Props = {
  event: CalendarEvent;
  anchor: DOMRect;
  staff: StaffMember[];
  currentUserId: string | null;
  /** The signed-in person's emails (Cream login and connected Google account). */
  myEmails: string[];
  colour: string;
  /** Profile pictures by user id. */
  avatars: Record<string, string | null>;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onReply: (reply: Exclude<EventGuestReply, "needsAction">) => Promise<void>;
};

const ICON = "h-5 w-5 shrink-0 text-slate-500";

function IconButton({ label, onClick, children, href }: { label: string; onClick?: () => void; children: React.ReactNode; href?: string }) {
  const className = "flex h-9 w-9 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100";
  if (href) {
    return (
      <a href={href} target="_blank" rel="noreferrer" aria-label={label} title={label} className={className}>
        {children}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className={className}>
      {children}
    </button>
  );
}

function initials(name: string | null, email: string) {
  const source = (name || email).trim();
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

function ReplyBadge({ reply }: { reply: EventGuestReply | null }) {
  if (reply === "accepted") return <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-green-600 text-[9px] text-white ring-2 ring-white">✓</span>;
  if (reply === "declined") return <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-[9px] text-white ring-2 ring-white">✕</span>;
  if (reply === "tentative") return <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-[9px] font-bold text-white ring-2 ring-white">?</span>;
  return null;
}

/** Google-Calendar-style card for one meeting, opened by clicking it on the calendar. */
export default function EventPopover({ event, anchor, staff, currentUserId, myEmails, colour, avatars, onClose, onEdit, onDelete, onReply }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number }>({ top: anchor.top, left: anchor.right + 8 });
  const [copied, setCopied] = useState<string | null>(null);
  const [replying, setReplying] = useState<EventGuestReply | null>(null);
  const [showAllGuests, setShowAllGuests] = useState(false);

  // Sit beside the clicked meeting, kept inside the window.
  useLayoutEffect(() => {
    const card = ref.current;
    if (!card) return;
    const width = card.offsetWidth;
    const height = card.offsetHeight;
    const margin = 12;
    let left = anchor.right + 8;
    if (left + width > window.innerWidth - margin) left = anchor.left - width - 8;
    if (left < margin) left = Math.max(margin, Math.min(window.innerWidth - width - margin, anchor.left));
    let top = anchor.top;
    if (top + height > window.innerHeight - margin) top = window.innerHeight - height - margin;
    if (top < margin) top = margin;
    setPosition({ top, left });
  }, [anchor, event.id, showAllGuests]);

  useEffect(() => {
    const onKey = (keyEvent: KeyboardEvent) => keyEvent.key === "Escape" && onClose();
    const onDown = (mouseEvent: MouseEvent) => {
      if (ref.current && !ref.current.contains(mouseEvent.target as Node)) onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, [onClose]);

  const ownerEmail = staff.find((member) => member.id === event.calendar_owner_id)?.email ?? null;
  const guests = guestRows(event, staff, event.google_organizer_email ?? ownerEmail);
  const mine = new Set(myEmails.map((email) => email.toLowerCase()));
  const isOwnCalendar = !event.calendar_owner_id || event.calendar_owner_id === currentUserId;
  const organiserEmail = event.google_organizer_email ?? guests.find((guest) => guest.organizer)?.email ?? null;
  const iOrganise = !organiserEmail || mine.has(organiserEmail.toLowerCase());
  const canEdit = isOwnCalendar && iOrganise;
  // Like Google: guests can remove a meeting from their own calendar too.
  const canDelete = isOwnCalendar;
  const myGuestRow = guests.find((guest) => mine.has(guest.email.toLowerCase()));
  const canReply = isOwnCalendar && Boolean(event.google_event_id) && !iOrganise && Boolean(myGuestRow);
  const counts = guests.reduce(
    (total, guest) => {
      const key = guest.response ?? "needsAction";
      total[key] += 1;
      return total;
    },
    { accepted: 0, declined: 0, tentative: 0, needsAction: 0 } as Record<EventGuestReply, number>,
  );
  const summary = (["accepted", "declined", "tentative", "needsAction"] as EventGuestReply[])
    .filter((key) => counts[key] > 0 && guests.some((guest) => guest.response !== null))
    .map((key) => `${counts[key]} ${key === "needsAction" ? "awaiting" : REPLY_LABEL[key].toLowerCase()}`)
    .join(", ");
  const description = plainDescription(event.notes);
  const shownGuests = showAllGuests ? guests : guests.slice(0, 6);
  const ownerName = staff.find((member) => member.id === event.calendar_owner_id)?.name;

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      window.setTimeout(() => setCopied(null), 1500);
    } catch {
      // Clipboard not allowed: nothing to do.
    }
  }

  async function reply(value: Exclude<EventGuestReply, "needsAction">) {
    setReplying(value);
    await onReply(value);
    setReplying(null);
  }

  return createPortal(
    <>
    {/* Phones: a dimmed backdrop and the details as a sheet sliding up from the bottom, like an app. */}
    <div className="cream-backdrop fixed inset-0 z-[99989] bg-[#111111]/40 sm:hidden" aria-hidden />
    <div
      ref={ref}
      role="dialog"
      aria-label={eventTitle(event.reason)}
      className="cream-sheet-phone fixed z-[99990] max-h-[calc(100vh-24px)] w-[440px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl max-sm:!inset-x-0 max-sm:!bottom-0 max-sm:!left-0 max-sm:!top-auto max-sm:max-h-[88dvh] max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none max-sm:rounded-t-[28px] max-sm:border-0"
      style={{ top: position.top, left: position.left }}
    >
      <div className="flex items-center justify-end gap-0.5 px-3 pt-3">
        {canEdit && (
          <IconButton label="Edit event" onClick={onEdit}>
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>
          </IconButton>
        )}
        {canDelete && (
          <IconButton label={iOrganise ? "Delete event" : "Remove from my calendar"} onClick={onDelete}>
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></svg>
          </IconButton>
        )}
        {event.google_html_link && (
          <IconButton label="Open in Google Calendar" href={event.google_html_link}>
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
          </IconButton>
        )}
        <IconButton label="Close" onClick={onClose}>
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </IconButton>
      </div>

      <div className="space-y-4 px-6 pb-5 pt-1">
        <div className="flex gap-4">
          <span className="mt-2 h-4 w-4 shrink-0 rounded" style={{ backgroundColor: colour }} />
          <div className="min-w-0">
            <h2 className="text-xl font-semibold leading-snug text-slate-900">{eventTitle(event.reason)}</h2>
            <p className="mt-1 text-sm text-slate-700">{eventWhen(event)}</p>
          </div>
        </div>

        {event.google_meet_link && (
          <div className="flex gap-4">
            <svg className={ICON} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="6" width="13" height="12" rx="2" /><path d="m16 10 5-3v10l-5-3" /></svg>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <a
                  href={event.google_meet_link}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90"
                >
                  Join with Google Meet
                </a>
                <button
                  type="button"
                  onClick={() => void copy(event.google_meet_link as string, "meet")}
                  aria-label="Copy meeting link"
                  title="Copy meeting link"
                  className="ml-auto flex h-9 w-9 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
                >
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></svg>
                </button>
              </div>
              <p className="mt-1 truncate text-xs text-slate-500">{copied === "meet" ? "Link copied" : event.google_meet_link.replace(/^https?:\/\//, "")}</p>
            </div>
          </div>
        )}

        {event.location && (
          <div className="flex gap-4">
            <svg className={ICON} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
            {/^https?:\/\//.test(event.location) ? (
              <a href={event.location} target="_blank" rel="noreferrer" className="min-w-0 break-words text-sm text-brand-olive hover:underline">{event.location}</a>
            ) : (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.location)}`}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 break-words text-sm text-slate-700 hover:underline"
              >
                {event.location}
              </a>
            )}
          </div>
        )}

        {guests.length > 0 && (
          <div className="flex gap-4">
            <svg className={ICON} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6" /></svg>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {guests.length} {guests.length === 1 ? "guest" : "guests"}
                  </p>
                  {summary && <p className="text-xs text-slate-500">{summary}</p>}
                </div>
                <div className="flex items-center">
                  <button
                    type="button"
                    onClick={() => void copy(guests.map((guest) => guest.email).join(", "), "guests")}
                    aria-label="Copy guest emails"
                    title={copied === "guests" ? "Copied" : "Copy guest emails"}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
                  >
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></svg>
                  </button>
                  <a
                    href={`mailto:${guests.map((guest) => guest.email).join(",")}?subject=${encodeURIComponent(eventTitle(event.reason))}`}
                    aria-label="Email guests"
                    title="Email guests"
                    className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
                  >
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
                  </a>
                </div>
              </div>
              <ul className="mt-2 space-y-2">
                {shownGuests.map((guest) => (
                  <li key={guest.email} className="flex items-center gap-3">
                    <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-olive-tint text-xs font-semibold text-brand-olive">
                      {guest.staffId && avatars[guest.staffId] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={avatars[guest.staffId] as string} alt="" className="h-full w-full rounded-full object-cover" />
                      ) : (
                        initials(guest.name, guest.email)
                      )}
                      <ReplyBadge reply={guest.response} />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-slate-900">{guest.name || guest.email}</span>
                      {(guest.organizer || guest.optional || (guest.name && guest.name !== guest.email)) && (
                        <span className="block truncate text-xs text-slate-500">
                          {[guest.organizer ? "Organiser" : null, guest.optional ? "Optional" : null, guest.name ? guest.email : null].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              {guests.length > 6 && (
                <button type="button" onClick={() => setShowAllGuests((value) => !value)} className="mt-2 text-xs font-semibold text-brand-olive hover:underline">
                  {showAllGuests ? "Show fewer" : `Show all ${guests.length}`}
                </button>
              )}
            </div>
          </div>
        )}

        {description && (
          <div className="flex gap-4">
            <svg className={ICON} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h10" /></svg>
            <p className="min-w-0 whitespace-pre-wrap break-words text-sm text-slate-700">{description}</p>
          </div>
        )}

        {ownerName && (
          <div className="flex gap-4">
            <svg className={ICON} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
            <p className="text-sm text-slate-700">{ownerName}</p>
          </div>
        )}
      </div>

      {canReply && (
        <div className="flex items-center gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3">
          <span className="mr-auto text-sm font-medium text-slate-700">Going?</span>
          {(["accepted", "declined", "tentative"] as const).map((value) => {
            const active = myGuestRow?.response === value;
            return (
              <button
                key={value}
                type="button"
                disabled={replying !== null}
                onClick={() => void reply(value)}
                className={`rounded-full border px-4 py-1.5 text-sm font-semibold disabled:opacity-60 ${
                  active ? "border-brand-olive bg-brand-olive text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                }`}
              >
                {replying === value ? "..." : REPLY_LABEL[value]}
              </button>
            );
          })}
        </div>
      )}
    </div>
    </>,
    document.body,
  );
}
