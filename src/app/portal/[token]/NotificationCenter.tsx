"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PortalNotification } from "@/lib/portal";
import { usePortal } from "./portalData";

const KIND: Record<PortalNotification["kind"], { label: string; tone: string; icon: React.ReactNode }> = {
  approval: { label: "To approve", tone: "bg-[#EEF6E2] text-[#2F5BD3]", icon: <path d="m5 12 5 5 9-10" /> },
  invoice: { label: "Invoice", tone: "bg-[#FDF0E3] text-[#B4600F]", icon: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></> },
  report: { label: "Report", tone: "bg-[#E8F5E5] text-[#2F7D32]", icon: <path d="M5 20V11M12 20V5M19 20v-6" /> },
};

const seenKey = (token: string) => `cream-portal-seen:${token}`;
const clearedKey = (token: string) => `cream-portal-cleared:${token}`;

function readSet(key: string): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(key) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

function writeSet(key: string, value: Set<string>) {
  try {
    localStorage.setItem(key, JSON.stringify([...value].slice(-400)));
  } catch {
    /* private mode: fine */
  }
}

/** "Just now", "25m", "3h", "Yesterday", "12 Dec". */
function ago(iso: string) {
  // Date-only items (invoices, monthly reports) show the day, not a time.
  if (iso.endsWith("T00:00:00Z")) {
    const day = iso.slice(0, 10);
    const local = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const today = new Date();
    const yesterday = new Date(Date.now() - 86400000);
    if (day === local(today)) return "Today";
    if (day === local(yesterday)) return "Yesterday";
    return new Date(`${day}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  }
  const then = new Date(iso).getTime();
  const mins = Math.round((Date.now() - then) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m`;
  if (mins < 24 * 60) return `${Math.round(mins / 60)}h`;
  if (mins < 48 * 60) return "Yesterday";
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** Today, This week or Earlier. */
function bucket(iso: string) {
  const d = iso.endsWith("T00:00:00Z") ? new Date(`${iso.slice(0, 10)}T12:00:00`) : new Date(iso);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (d >= start) return "Today";
  if (Date.now() - d.getTime() < 7 * 86400000) return "This week";
  return "Earlier";
}

/** A short two-note chime, made in the browser (no sound file). Browsers allow it once the page has been tapped. */
function chime(ctx: AudioContext | null) {
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") void ctx.resume();
    const now = ctx.currentTime;
    [880, 1318.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = now + i * 0.14;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.4);
    });
  } catch {
    /* sound is a nicety */
  }
}

/**
 * The portal's notification centre: a bell with the number of new items (approvals waiting, invoices to pay,
 * reports ready). Opening it marks them seen on this device. A chime plays when something new arrives while
 * the portal is open (the shell refreshes every minute).
 */
export default function NotificationCenter() {
  const { token, data } = usePortal();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<Set<string>>(() => (typeof window === "undefined" ? new Set() : readSet(seenKey(token))));
  const [cleared, setCleared] = useState<Set<string>>(() => (typeof window === "undefined" ? new Set() : readSet(clearedKey(token))));
  // What was new when the panel opened, so those rows keep their dot while it's open.
  const [freshAtOpen, setFreshAtOpen] = useState<Set<string>>(new Set());
  const known = useRef<Set<string> | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const all = useMemo(() => data?.notifications ?? [], [data]);
  const items = useMemo(() => all.filter((n) => !cleared.has(n.id)), [all, cleared]);
  const unseen = items.filter((n) => !seen.has(n.id)).length;

  // Unlock sound on the first tap (browsers block audio until then).
  useEffect(() => {
    const unlock = () => {
      if (!audio.current) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctor) audio.current = new Ctor();
      }
      void audio.current?.resume();
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  // A chime when an item appears that wasn't there on the last refresh.
  useEffect(() => {
    const ids = new Set(all.map((n) => n.id));
    if (known.current && all.some((n) => !known.current!.has(n.id))) chime(audio.current);
    known.current = ids;
  }, [all]);

  function toggle() {
    if (!open) {
      setFreshAtOpen(new Set(items.filter((n) => !seen.has(n.id)).map((n) => n.id)));
      const next = new Set([...seen, ...items.map((n) => n.id)]);
      setSeen(next);
      writeSet(seenKey(token), next);
    }
    setOpen((v) => !v);
  }

  /** Clear all: hides what's listed now on this device; anything new still comes in. */
  function clearAll() {
    const next = new Set([...cleared, ...items.map((n) => n.id)]);
    setCleared(next);
    writeSet(clearedKey(token), next);
  }

  function go(n: PortalNotification) {
    setOpen(false);
    router.push(`/portal/${token}${n.href}`);
  }

  const groups = (["Today", "This week", "Earlier"] as const)
    .map((label) => ({ label, list: [...items].sort((a, b) => b.at.localeCompare(a.at)).filter((n) => bucket(n.at) === label) }))
    .filter((g) => g.list.length);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={unseen ? `Notifications, ${unseen} new` : "Notifications"}
        aria-expanded={open}
        className="relative flex h-11 w-11 items-center justify-center gap-2 rounded-full border border-[#E8E6E0] bg-white text-[#111111] md:w-auto md:px-4 md:hover:bg-[#F7F6F3]"
      >
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z" />
          <path d="M10 20.5a2 2 0 0 0 4 0" />
        </svg>
        <span className="hidden text-sm font-medium md:inline">Alerts</span>
        {/* Desktop: the count sits in the pill, lime while some are unseen. Phone: a badge on the bell. */}
        <span className={`hidden text-xs md:inline ${unseen > 0 ? "min-w-[20px] rounded-full bg-[#D4F26A] px-1.5 text-center font-semibold leading-5 text-[#111111]" : "text-[#8F8D87]"}`}>{items.length}</span>
        {unseen > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-[20px] rounded-full bg-[#D4F26A] px-1 text-center text-[11px] font-bold leading-5 text-[#111111] md:hidden">{unseen > 9 ? "9+" : unseen}</span>}
      </button>

      {open && (
        <>
          <button type="button" aria-label="Close notifications" className="portal-backdrop fixed inset-0 z-40 hidden md:block md:bg-transparent" onClick={() => setOpen(false)} />
          {/* Phone: a full page that slides in. Desktop: a panel under the bell. */}
          <div
            role="dialog"
            aria-label="Notifications"
            className="portal-page fixed inset-0 z-50 flex flex-col bg-white md:portal-pop md:absolute md:inset-auto md:right-0 md:top-14 md:max-h-[70vh] md:w-[420px] md:rounded-[24px] md:shadow-[0_16px_40px_rgba(17,17,17,0.16)]"
          >
            <div className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center px-4 pb-3 md:px-5 md:pt-4" style={{ paddingTop: "max(1rem, env(safe-area-inset-top))" }}>
              <div>
                <button type="button" onClick={() => setOpen(false)} aria-label="Back" className="flex h-11 w-11 items-center justify-center rounded-full border border-[#E8E6E0] bg-white md:hidden">
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="m15 5-7 7 7 7" />
                  </svg>
                </button>
              </div>
              <h2 className="text-lg font-semibold">Notifications</h2>
              <div className="flex justify-end">
                <button type="button" onClick={clearAll} disabled={!items.length} className="rounded-full px-3 py-2 text-sm font-semibold text-[#2F5BD3] disabled:text-[#9A9893]">
                  Clear all
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 md:px-5 md:pb-4">
              {groups.length === 0 && (
                <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
                  <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#F3F2EE]">
                    <svg className="h-6 w-6 text-[#6B6A65]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z" />
                      <path d="M10 20.5a2 2 0 0 0 4 0" />
                    </svg>
                  </span>
                  <p className="font-bold">You&apos;re all caught up</p>
                  <p className="text-sm text-[#6B6A65]">Posts to approve, invoices and reports will show here.</p>
                </div>
              )}
              {groups.map((g) => (
                <div key={g.label} className="mb-4">
                  <p className="pb-2 pt-1 text-sm font-semibold text-[#6B6A65]">{g.label}</p>
                  <div className="space-y-2">
                    {g.list.map((n) => (
                      <button key={n.id} type="button" onClick={() => go(n)} className="flex w-full items-start gap-3 rounded-[20px] bg-[#F3F2EE] p-3.5 text-left active:scale-[0.99]">
                        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${KIND[n.kind].tone}`}>
                          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                            {KIND[n.kind].icon}
                          </svg>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-start gap-2">
                            <span className="min-w-0 flex-1 text-sm font-semibold leading-snug text-[#111111]">{n.title}</span>
                            <span className="shrink-0 pt-0.5 text-xs text-[#6B6A65]">{ago(n.at)}</span>
                          </span>
                          <span className="mt-0.5 flex items-center gap-2">
                            <span className="min-w-0 flex-1 truncate text-xs text-[#6B6A65]">
                              {KIND[n.kind].label} · {n.detail}
                            </span>
                            {freshAtOpen.has(n.id) && <span className="h-2 w-2 shrink-0 rounded-full bg-[#A3D65C]" aria-label="New" />}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
