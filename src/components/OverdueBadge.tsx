"use client";

import { useState } from "react";
import { createPortal } from "react-dom";

/** Local YYYY-MM-DD for today. */
export function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** A post or article is overdue when its date has passed and it isn't live yet. */
export function isOverdue(date: string | null | undefined, isLive: boolean) {
  if (!date || isLive) return false;
  return date.slice(0, 10) < todayKey();
}

/** Light red background and border for overdue cards. */
export const OVERDUE_CARD = "border-rose-300 bg-rose-50";

/** Red exclamation circle; hovering shows "Due". The tooltip is portalled so card overflow can't clip it. */
export default function OverdueBadge({ className = "", size = "sm" }: { className?: string; size?: "sm" | "md" }) {
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null);
  const box = size === "md" ? "h-5 w-5 text-[11px]" : "h-4 w-4 text-[10px]";
  return (
    <>
      <span
        role="img"
        aria-label="Due"
        onMouseEnter={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setTip({ x: rect.left + rect.width / 2, y: rect.top });
        }}
        onMouseLeave={() => setTip(null)}
        className={`inline-flex shrink-0 items-center justify-center rounded-full bg-rose-600 font-bold leading-none text-white ring-2 ring-white ${box} ${className}`}
      >
        !
      </span>
      {tip &&
        typeof document !== "undefined" &&
        createPortal(
          <span
            className="pointer-events-none fixed z-[100001] -translate-x-1/2 -translate-y-full rounded-md bg-slate-900 px-2 py-1 text-xs font-semibold text-white shadow-lg"
            style={{ left: tip.x, top: tip.y - 6 }}
          >
            Due
          </span>,
          document.body,
        )}
    </>
  );
}
