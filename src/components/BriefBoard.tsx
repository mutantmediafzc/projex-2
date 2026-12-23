"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import DanoteCanvas from "@/app/danote/[boardId]/DanoteCanvas";

type Props = {
  boardId: string;
  title: string;
  clientName?: string | null;
  onClose: () => void;
};

/** The shoot brief board (a Milanote-style canvas), opened full screen over the post window. */
export default function BriefBoard({ boardId, title, clientName, onClose }: Props) {
  // Escape closes the board unless someone is typing on it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (event.key === "Escape" && !typing) onClose();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[100000] flex flex-col bg-brand-cream">
      <header className="grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b border-slate-200 bg-white px-4">
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <button type="button" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100" aria-label="Back to the post">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>
          {clientName && (
            <>
              <span className="truncate text-slate-500">{clientName}</span>
              <span className="text-slate-300">/</span>
            </>
          )}
          <span className="truncate text-slate-900">Shoot brief</span>
        </div>
        <h1 className="max-w-[40vw] truncate text-center font-serif text-lg font-semibold text-slate-900">{title}</h1>
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="inline-flex h-9 items-center rounded-full bg-brand-brown px-4 text-sm font-semibold text-white hover:opacity-90">
            Done
          </button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <DanoteCanvas boardId={boardId} />
      </div>
    </div>,
    document.body,
  );
}
