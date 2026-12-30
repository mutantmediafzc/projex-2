"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatTime12 } from "@/lib/social/time";

/** Shows its content on top of the whole page (outside the side window), so it sits in the middle of the screen. */
function OnTop({ children }: { children: React.ReactNode }) {
  return typeof document === "undefined" ? null : createPortal(children, document.body);
}

/** What's being approved, as the client reads it: "post", "article", "news release" or "campaign". */
export type ApproveNoun = "post" | "article" | "news release" | "campaign";

/** "Thursday 8 January 2027 at 10:00 AM", or null when there's no date yet. */
export function whenText(date: string | null | undefined, time: string | null | undefined) {
  if (!date) return null;
  const day = new Date(`${date.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return time ? `${day} at ${formatTime12(time)}` : day;
}
const sheetInput = "h-12 w-full rounded-[14px] border border-[#ECEAE4] bg-white px-3.5 text-[15px] text-[#111111] outline-none placeholder:text-[#B8B5AD] focus:border-[#111111]";
const verb = (noun: ApproveNoun) => (noun === "campaign" ? "sent" : noun === "post" ? "posted" : "published");

/** Step 1: a sheet that says what approving will do, with Approve and Cancel. */
export function ApproveConfirm({ token, name, onName, noun, when, busy, error, onApprove, onCancel }: { token: string; name: string; onName: (v: string) => void; noun: ApproveNoun; when: string | null; busy: boolean; error?: string | null; onApprove: () => void; onCancel: () => void }) {
  return (
    <OnTop>
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-[#111111]/40 font-[family-name:var(--font-geist)] sm:items-center sm:p-6" onClick={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div className="portal-sheet w-full rounded-t-[28px] bg-white sm:max-w-md px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_40px_rgba(17,17,17,0.15)] sm:rounded-[28px] sm:pt-6" role="dialog" aria-modal="true" aria-label={`Approve this ${noun}`}>
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[#E8E6E0] sm:hidden" />
        <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-[#111111]">Approve this {noun}?</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-[#55544F]">
          {when ? (
            <>
              Approving this {noun} will {noun === "campaign" ? "send" : noun === "post" ? "post" : "publish"} it automatically on <b className="font-semibold text-[#111111]">{when}</b>.
            </>
          ) : (
            <>Approving this {noun} lets the team schedule it to be {verb(noun)}.</>
          )}
        </p>
        <div className="mt-4">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">Who&apos;s approving?</p>
          <NamePicker token={token} value={name} onChange={onName} down className={sheetInput} />
        </div>
        {error && <p className="mt-3 rounded-xl bg-[#FDE8E4] px-3 py-2 text-[13px] text-[#B3261E]">{error}</p>}
        <div className="mt-6 grid grid-cols-2 gap-3">
          <button type="button" onClick={onCancel} disabled={busy} className="h-12 rounded-full border border-[#ECEAE4] bg-white text-[15px] font-medium text-[#111111] hover:bg-[#F7F6F3] disabled:opacity-50">
            Cancel
          </button>
          <button type="button" onClick={onApprove} disabled={busy || !name.trim()} className="h-12 rounded-full bg-[#111111] text-[15px] font-medium text-white hover:opacity-90 disabled:opacity-40">
            {busy ? "Approving…" : "Approve"}
          </button>
        </div>
      </div>
    </div>
    </OnTop>
  );
}

/** Step 2: the thank-you screen once it's approved, with when it goes out and a Back button. */
export function ApproveDone({ noun, name, title, kind, when, onBack }: { noun: ApproveNoun; name: string; title: string; kind: string | null; when: string | null; onBack: () => void }) {
  const Noun = noun.charAt(0).toUpperCase() + noun.slice(1);
  return (
    <OnTop>
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#111111]/40 font-[family-name:var(--font-geist)] sm:p-6">
      <div className="portal-sheet flex h-full w-full flex-col bg-white px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(2.5rem,env(safe-area-inset-top))] sm:h-auto sm:max-w-md sm:rounded-[28px] sm:py-8" role="dialog" aria-modal="true" aria-label="Approved">
        <div className="flex flex-1 flex-col items-center justify-center text-center sm:flex-none">
          {/* A check in a soft ring, with a few dots around it */}
          <div className="relative mb-7 flex h-36 w-36 items-center justify-center rounded-full bg-[#F4F3EF]">
            <span className="absolute left-1 top-5 h-3 w-3 rounded-full bg-[#111111]" />
            <span className="absolute right-4 top-2 h-2 w-2 rounded-full bg-[#CFCCC5]" />
            <span className="absolute bottom-5 right-1 h-3.5 w-3.5 rotate-12 rounded-[4px] bg-[#D4F26A]" />
            <span className="flex h-20 w-20 items-center justify-center rounded-full bg-[#111111] text-white">
              <svg className="h-9 w-9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
            </span>
          </div>
          <h2 className="text-[28px] font-semibold tracking-[-0.03em] text-[#111111]">{Noun} approved!</h2>
          <p className="mt-2 max-w-xs text-[15px] leading-relaxed text-[#6B6A65]">
            Thank you{name ? `, ${name.split(" ")[0]}` : ""}. {when ? `This ${noun} is scheduled to be ${verb(noun)} on ${when}.` : `The team will schedule this ${noun} and let you know.`}
          </p>
          <dl className="mt-7 w-full space-y-3 rounded-[22px] border border-[#ECEAE4] px-5 py-4 text-left text-[14px]">
            <div className="flex justify-between gap-4">
              <dt className="shrink-0 text-[#8F8D87]">{Noun}</dt>
              <dd className="truncate text-right font-semibold text-[#111111]">{title}</dd>
            </div>
            {kind && (
              <div className="flex justify-between gap-4">
                <dt className="shrink-0 text-[#8F8D87]">Type</dt>
                <dd className="truncate text-right font-semibold text-[#111111]">{kind}</dd>
              </div>
            )}
            <div className="flex justify-between gap-4 border-t border-[#F1F0EC] pt-3">
              <dt className="shrink-0 font-semibold text-[#111111]">{noun === "campaign" ? "Sends" : "Goes live"}</dt>
              <dd className="text-right font-semibold text-[#111111]">{when ?? "To be scheduled"}</dd>
            </div>
          </dl>
        </div>
        <button type="button" onClick={onBack} className="mt-7 flex h-13 w-full items-center justify-center gap-2 rounded-full bg-[#111111] py-3.5 text-[15px] font-medium text-white hover:opacity-90">
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m15 5-7 7 7 7" />
          </svg>
          Back
        </button>
      </div>
    </div>
    </OnTop>
  );
}

/**
 * Who is approving: a list of the client's people (from their company in Cream), with "Someone else" to type a
 * name. Falls back to a plain name box when the company has no people yet.
 */
export function NamePicker({ token, value, onChange, className, down = false }: { token: string; value: string; onChange: (v: string) => void; className: string; down?: boolean }) {
  const [people, setPeople] = useState<string[] | null>(null);
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let alive = true;
    fetch(`/api/share/calendar/${encodeURIComponent(token)}/people`)
      .then((r) => r.json())
      .then((b: { people?: string[] }) => alive && setPeople(b.people ?? []))
      .catch(() => alive && setPeople([]));
    return () => {
      alive = false;
    };
  }, [token]);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", close, true);
    return () => document.removeEventListener("pointerdown", close, true);
  }, [open]);

  const known = people ?? [];
  if (!known.length || typing || (value && !known.includes(value) && !open)) {
    return (
      <div className="flex gap-2">
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="Your name" className={`${className} min-w-0 flex-1`} />
        {known.length > 0 && (
          <button type="button" onClick={() => (setTyping(false), onChange(""), setOpen(true))} className="shrink-0 rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-100">
            Pick from list
          </button>
        )}
      </div>
    );
  }
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} className={`${className} flex w-full items-center justify-between text-left`}>
        <span className={value ? "" : "text-slate-400"}>{value || "Who's reviewing?"}</span>
        <svg className="h-4 w-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className={`absolute inset-x-0 z-20 max-h-56 ${down ? "top-full mt-2" : "bottom-full mb-2"} overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-[0_18px_48px_rgba(17,17,17,0.14)]`}>
          {known.map((n) => (
            <button key={n} type="button" onClick={() => (onChange(n), setOpen(false))} className={`block w-full rounded-xl px-3 py-2 text-left text-sm ${n === value ? "bg-[#D4F26A] text-[#111111]" : "text-slate-800 hover:bg-slate-50"}`}>
              {n}
            </button>
          ))}
          <button type="button" onClick={() => (setTyping(true), onChange(""), setOpen(false))} className="block w-full rounded-xl px-3 py-2 text-left text-sm text-slate-500 hover:bg-slate-50">
            Someone else…
          </button>
        </div>
      )}
    </div>
  );
}

/** Request changes: who is asking and what should change, in the same sheet as Approve. */
export function ChangesSheet({ token, name, onName, comment, onComment, noun, busy, error, onSend, onCancel }: { token: string; name: string; onName: (v: string) => void; comment: string; onComment: (v: string) => void; noun: ApproveNoun; busy: boolean; error?: string | null; onSend: () => void; onCancel: () => void }) {
  return (
    <OnTop>
      <div className="fixed inset-0 z-[70] flex items-end justify-center bg-[#111111]/40 font-[family-name:var(--font-geist)] sm:items-center sm:p-6" onClick={(e) => e.target === e.currentTarget && !busy && onCancel()}>
        <div className="portal-sheet w-full rounded-t-[28px] bg-white px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_40px_rgba(17,17,17,0.15)] sm:max-w-md sm:rounded-[28px] sm:pt-6" role="dialog" aria-modal="true" aria-label="Request changes">
          <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[#E8E6E0] sm:hidden" />
          <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-[#111111]">Request changes</h2>
          <p className="mt-1 text-[15px] text-[#55544F]">Tell the team what to change on this {noun}.</p>
          <div className="mt-4 space-y-3">
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">Who&apos;s asking?</p>
              <NamePicker token={token} value={name} onChange={onName} down className={sheetInput} />
            </div>
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">What should change?</p>
              <textarea value={comment} onChange={(e) => onComment(e.target.value)} rows={4} placeholder="For example: use the second photo and shorten the caption" className="w-full resize-none rounded-[14px] border border-[#ECEAE4] bg-white px-3.5 py-3 text-[15px] text-[#111111] outline-none placeholder:text-[#B8B5AD] focus:border-[#111111]" />
            </div>
          </div>
          {error && <p className="mt-3 rounded-xl bg-[#FDE8E4] px-3 py-2 text-[13px] text-[#B3261E]">{error}</p>}
          <div className="mt-6 grid grid-cols-2 gap-3">
            <button type="button" onClick={onCancel} disabled={busy} className="h-12 rounded-full border border-[#ECEAE4] bg-white text-[15px] font-medium text-[#111111] hover:bg-[#F7F6F3] disabled:opacity-50">
              Cancel
            </button>
            <button type="button" onClick={onSend} disabled={busy || !name.trim() || !comment.trim()} className="h-12 rounded-full bg-[#111111] text-[15px] font-medium text-white hover:opacity-90 disabled:opacity-40">
              {busy ? "Sending…" : "Send"}
            </button>
          </div>
        </div>
      </div>
    </OnTop>
  );
}
