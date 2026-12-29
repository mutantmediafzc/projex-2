"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PortalNotification } from "@/lib/portal";
import { usePortal } from "./portalData";

const KIND: Record<PortalNotification["kind"], { label: string; tone: string; icon: React.ReactNode }> = {
  approval: { label: "To approve", tone: "bg-[#E6F7FB] text-[#0A7D9A]", icon: <path d="m5 12 5 5 9-10" /> },
  invoice: { label: "Invoices", tone: "bg-[#FDF3E1] text-[#8A5A00]", icon: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></> },
  report: { label: "Reports", tone: "bg-[#E3F6EC] text-[#187A4F]", icon: <path d="M5 20V11M12 20V5M19 20v-6" /> },
};

const seenKey = (token: string) => `cream-portal-seen:${token}`;

function readSeen(token: string): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(seenKey(token)) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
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
  const [seen, setSeen] = useState<Set<string>>(() => (typeof window === "undefined" ? new Set() : readSeen(token)));
  const known = useRef<Set<string> | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const items = useMemo(() => data?.notifications ?? [], [data]);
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
    const ids = new Set(items.map((n) => n.id));
    if (known.current && items.some((n) => !known.current!.has(n.id))) chime(audio.current);
    known.current = ids;
  }, [items]);

  function markAllSeen() {
    const next = new Set([...seen, ...items.map((n) => n.id)]);
    setSeen(next);
    try {
      localStorage.setItem(seenKey(token), JSON.stringify([...next].slice(-300)));
    } catch {
      /* private mode: fine */
    }
  }

  function toggle() {
    if (!open) markAllSeen();
    setOpen((v) => !v);
  }

  function go(n: PortalNotification) {
    setOpen(false);
    router.push(`/portal/${token}${n.href}`);
  }

  const groups = (["approval", "invoice", "report"] as const).map((k) => ({ kind: k, list: items.filter((n) => n.kind === k) })).filter((g) => g.list.length);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={unseen ? `Notifications, ${unseen} new` : "Notifications"}
        aria-expanded={open}
        className="relative flex h-11 w-11 items-center justify-center rounded-full border border-[#E2E8EE] bg-white text-[#0E2338] md:border-transparent md:bg-[#F3F6F9]"
      >
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z" />
          <path d="M10 20.5a2 2 0 0 0 4 0" />
        </svg>
        {unseen > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-[20px] rounded-full bg-[#22C1E1] px-1 text-center text-[11px] font-bold leading-5 text-[#0E2338]">{unseen > 9 ? "9+" : unseen}</span>}
      </button>

      {open && (
        <>
          <button type="button" aria-label="Close notifications" className="portal-backdrop fixed inset-0 z-40 bg-[#0E2338]/20 md:bg-transparent" onClick={() => setOpen(false)} />
          <div className="portal-sheet fixed inset-x-0 bottom-0 z-50 max-h-[80vh] overflow-y-auto rounded-t-[28px] bg-white px-4 pb-8 pt-3 shadow-[0_-8px_28px_rgba(14,35,56,0.14)] md:portal-pop md:absolute md:inset-x-auto md:bottom-auto md:right-0 md:top-14 md:w-[400px] md:rounded-[24px] md:pb-4 md:shadow-[0_16px_40px_rgba(14,35,56,0.16)]">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#E2E8EE] md:hidden" />
            <div className="flex items-center justify-between px-1 pb-2">
              <h2 className="text-lg font-extrabold">Notifications</h2>
              <span className="text-xs text-[#647382]">{items.length} {items.length === 1 ? "item" : "items"}</span>
            </div>
            {groups.length === 0 && <p className="rounded-2xl bg-[#F3F6F9] p-6 text-center text-sm text-[#647382]">Nothing needs you right now.</p>}
            {groups.map((g) => (
              <div key={g.kind} className="mb-3">
                <p className="px-1 pb-1.5 pt-2 text-xs font-semibold text-[#647382]">{KIND[g.kind].label}</p>
                <div className="space-y-1.5">
                  {g.list.map((n) => (
                    <button key={n.id} type="button" onClick={() => go(n)} className="flex w-full items-center gap-3 rounded-2xl bg-[#F3F6F9] px-3 py-3 text-left active:scale-[0.99]">
                      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${KIND[n.kind].tone}`}>
                        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          {KIND[n.kind].icon}
                        </svg>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-[#0E2338]">{n.title}</span>
                        <span className="block truncate text-xs text-[#647382]">{n.detail}</span>
                      </span>
                      <svg className="h-4 w-4 shrink-0 text-[#8A97A4]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                        <path d="m9 6 6 6-6 6" />
                      </svg>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
