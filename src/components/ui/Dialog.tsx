"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Cream's standard pop-up, matching the "Task done. What's next?" follow-up window: a white card with
 * rounded corners, the title and a one-line subtitle at the top (no header band), a white body, and
 * rounded pill buttons on the right of the footer. Use the class names below inside it so every
 * pop-up's fields and buttons look the same.
 */

const SIZES = { sm: "max-w-sm", md: "max-w-md", lg: "max-w-lg", xl: "max-w-xl", "2xl": "max-w-2xl", "3xl": "max-w-3xl", "4xl": "max-w-4xl" } as const;

export const dialogLabel = "mb-1 block text-sm font-medium text-slate-700";
export const dialogInput =
  "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-olive focus:outline-none disabled:bg-slate-50 disabled:text-slate-500";
export const dialogTextarea =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-olive focus:outline-none";
export const dialogPrimary =
  "rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60";
export const dialogSecondary =
  "rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60";
export const dialogDanger =
  "rounded-full bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60";
export const dialogFooter = "mt-5 flex flex-wrap items-center justify-end gap-2";
export const dialogError = "rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700";

export default function Dialog({
  title,
  subtitle,
  icon,
  onClose,
  size = "md",
  children,
  zIndex = 100,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  onClose: () => void;
  size?: keyof typeof SIZES;
  children: ReactNode;
  zIndex?: number;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    // Portals need the document, which only exists after the first client render.
    const id = requestAnimationFrame(() => setMounted(true));
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  if (!mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center bg-black/30 p-4"
      style={{ zIndex }}
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" className={`max-h-[calc(100vh-2rem)] w-full ${SIZES[size]} overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl`}>
        <div className="mb-5 flex items-start gap-3">
          {icon && <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-olive-tint text-brand-olive">{icon}</span>}
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
