"use client";

/* Shared pieces for Team chat (src/components/chat). */

export type Person = { id: string; name: string; avatar: string | null; title: string | null; active: boolean };

export type Conversation = {
  id: string;
  is_group: boolean;
  name: string | null;
  last_message_at: string;
  last_message_preview: string | null;
  last_message_sender: string | null;
};

export type Member = { conversation_id: string; user_id: string; last_read_at: string };

export type AttachmentKind = "image" | "video" | "audio" | "file";

/** A file in the private team-chat bucket, under <conversation id>/... */
export type Attachment = { path: string; name: string; size: number; mime: string; kind: AttachmentKind; duration?: number };

export type Message = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  attachments: Attachment[];
  gif_url: string | null;
  reply_to: string | null;
  edited_at: string | null;
  deleted_at: string | null;
  pending?: boolean;
};

export type Reaction = { message_id: string; user_id: string; emoji: string };

export const MESSAGE_FIELDS = "id, conversation_id, sender_id, body, created_at, attachments, gif_url, reply_to, edited_at, deleted_at";

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

/** Online if Cream was open in the last two and a half minutes (it checks in every minute). */
export const ONLINE_MS = 150000;

export function normaliseMessage(row: Record<string, unknown>): Message {
  return {
    id: row.id as string,
    conversation_id: row.conversation_id as string,
    sender_id: row.sender_id as string,
    body: (row.body as string | null) ?? "",
    created_at: row.created_at as string,
    attachments: Array.isArray(row.attachments) ? (row.attachments as Attachment[]) : [],
    gif_url: (row.gif_url as string | null) ?? null,
    reply_to: (row.reply_to as string | null) ?? null,
    edited_at: (row.edited_at as string | null) ?? null,
    deleted_at: (row.deleted_at as string | null) ?? null,
  };
}

export function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase())
      .join("") || "?"
  );
}

export function GroupIcon() {
  return (
    <svg className="h-1/2 w-1/2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

export function Avatar({ name, url, group = false, online = false, size = "h-10 w-10 text-sm" }: { name: string; url?: string | null; group?: boolean; online?: boolean; size?: string }) {
  return (
    <span className="relative inline-flex shrink-0">
      <span className={`flex items-center justify-center overflow-hidden rounded-full font-semibold text-white ${group ? "bg-brand-brown" : "bg-brand-olive"} ${size}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : group ? <GroupIcon /> : initials(name)}
      </span>
      {online && <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white" style={{ background: "#25D366" }} aria-label="Online" />}
    </span>
  );
}

export function Icon({ d, className = "h-5 w-5", strokeWidth = 2 }: { d: string[]; className?: string; strokeWidth?: number }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {d.map((path) => (
        <path key={path} d={path} />
      ))}
    </svg>
  );
}

export const ICONS = {
  back: ["m15 18-6-6 6-6"],
  close: ["M18 6 6 18", "M6 6l12 12"],
  send: ["m22 2-7 20-4-9-9-4Z", "M22 2 11 13"],
  smile: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z", "M8 14s1.5 2 4 2 4-2 4-2", "M9 9h.01", "M15 9h.01"],
  clip: ["m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"],
  mic: ["M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z", "M19 10v2a7 7 0 0 1-14 0v-2", "M12 19v3"],
  reply: ["M9 17 4 12l5-5", "M20 18v-2a4 4 0 0 0-4-4H4"],
  copy: ["M20 9h-9a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2Z", "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"],
  edit: ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"],
  trash: ["M3 6h18", "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6", "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"],
  image: ["M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2Z", "M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z", "m21 15-5-5L5 21"],
  file: ["M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z", "M14 2v6h6"],
  download: ["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "m7 10 5 5 5-5", "M12 15V3"],
  chevron: ["m6 9 6 6 6-6"],
  mail: ["M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z", "m22 6-10 7L2 6"],
  phone: ["M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92Z"],
  link: ["M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71", "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"],
  userPlus: ["M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2", "M8.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M20 8v6", "M23 11h-6"],
  logout: ["M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4", "m16 17 5-5-5-5", "M21 12H9"],
  stop: ["M6 6h12v12H6z"],
  search: ["M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z", "m21 21-4.35-4.35"],
};

export function dayKey(value: string) {
  const date = new Date(value);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

export function listTime(value: string) {
  const date = new Date(value);
  const now = new Date();
  if (dayKey(value) === dayKey(now.toISOString())) return date.toLocaleTimeString("en-GB", { hour: "2-digit", hour12: true, minute: "2-digit" }).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase());
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(value) === dayKey(yesterday.toISOString())) return "Yesterday";
  if (now.getTime() - date.getTime() < 6 * 86400000) return date.toLocaleDateString("en-GB", { weekday: "short" });
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function dayLabel(value: string) {
  const now = new Date();
  if (dayKey(value) === dayKey(now.toISOString())) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(value) === dayKey(yesterday.toISOString())) return "Yesterday";
  return new Date(value).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

export function presenceLabel(lastSeen: string | undefined, now: number) {
  if (!lastSeen) return "";
  const seen = new Date(lastSeen);
  if (now - seen.getTime() < ONLINE_MS) return "online";
  const time = seen.toLocaleTimeString("en-GB", { hour: "2-digit", hour12: true, minute: "2-digit" }).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase());
  const today = new Date(now);
  const yesterday = new Date(now);
  yesterday.setDate(today.getDate() - 1);
  if (seen.toDateString() === today.toDateString()) return `last seen today at ${time}`;
  if (seen.toDateString() === yesterday.toDateString()) return `last seen yesterday at ${time}`;
  return `last seen ${seen.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} at ${time}`;
}

export function formatBytes(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

export function kindOf(mime: string): AttachmentKind {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  return "file";
}

/** Short text for a message in previews (replies, chat list). */
export function messageSummary(message: Pick<Message, "body" | "attachments" | "gif_url" | "deleted_at">) {
  if (message.deleted_at) return "This message was deleted";
  if (message.body.trim()) return message.body;
  if (message.gif_url) return "GIF";
  const first = message.attachments[0];
  if (!first) return "";
  if (first.kind === "image") return "Photo";
  if (first.kind === "video") return "Video";
  if (first.kind === "audio") return "Voice message";
  return first.name;
}

export function Ticks({ read, pending }: { read: boolean; pending?: boolean }) {
  if (pending) {
    return (
      <svg className="h-3.5 w-3.5 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-label="Sending">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
    );
  }
  // Two ticks once sent: grey until everyone has read it, then blue.
  return (
    <svg className="h-4 w-4" style={{ color: read ? "#34B7F1" : "#94A3B8" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-label={read ? "Read" : "Sent"}>
      <path d="m2 13 4 4L16 7" />
      <path d="m10 15 2 2L22 7" />
    </svg>
  );
}

/* Notification chime: two soft notes made in the browser (no sound file). Browsers only allow sound after
   the person has clicked or typed on the page, so the audio is unlocked on the first interaction. */
let audioContext: AudioContext | null = null;

export function unlockAudio() {
  if (typeof window === "undefined") return;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return;
  audioContext ??= new Ctor();
  if (audioContext.state === "suspended") void audioContext.resume();
}

export function playChime() {
  const context = audioContext;
  if (!context || context.state !== "running") return;
  const start = context.currentTime;
  [
    { frequency: 880, at: 0 },
    { frequency: 1318.5, at: 0.12 },
  ].forEach(({ frequency, at }) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start + at);
    gain.gain.exponentialRampToValueAtTime(0.18, start + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + at + 0.35);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start + at);
    oscillator.stop(start + at + 0.4);
  });
}
