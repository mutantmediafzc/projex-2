"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import NotificationIcon from "@/components/NotificationIcon";
import { useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import { useTasksNotifications } from "@/components/TasksNotificationsContext";
import {
  NOTIFICATION_SELECT,
  normaliseNotification,
  notificationAction,
  notificationHref,
  relativeTime,
  type NotificationItem,
} from "@/lib/notifications";

const PREVIEW_COUNT = 5;

export default function HeaderNotificationsButton() {
  const router = useRouter();
  const {
    openTasksCount,
    latestVersion,
    setOpenTasksCountOptimistic,
    refreshOpenTasksCount,
    arrival,
    dismissArrival,
  } = useTasksNotifications();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const count = openTasksCount ?? 0;

  // The arrival pop-up hides itself after a while.
  useEffect(() => {
    if (!arrival) return;
    const timer = window.setTimeout(dismissArrival, 10000);
    return () => window.clearTimeout(timer);
  }, [arrival, dismissArrival]);
  const displayCount = count > 9 ? "9+" : count;

  const load = useCallback(async () => {
    setLoading(true);
    const { data: auth } = await supabaseClient.auth.getUser();
    if (!auth?.user) {
      setLoading(false);
      return;
    }
    const { data, count: all } = await supabaseClient
      .from("tasks")
      .select(NOTIFICATION_SELECT, { count: "exact" })
      .eq("assigned_user_id", auth.user.id)
      .is("lead_submission_id", null)
      .neq("status", "completed")
      .order("created_at", { ascending: false })
      .limit(PREVIEW_COUNT);
    setItems(
      ((data ?? []) as Record<string, unknown>[]).map(normaliseNotification),
    );
    setTotal(all ?? 0);
    setLoading(false);
  }, []);

  useEffect(() => {
    // Loads when the drop-down opens, and again when a new notification arrives while it is open.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (open) void load();
  }, [open, load, latestVersion]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(event.target as Node)
      )
        setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function openItem(item: NotificationItem, href = notificationHref(item)) {
    setOpen(false);
    if (!item.assigned_read_at) {
      setOpenTasksCountOptimistic((previous) => previous - 1);
      await supabaseClient
        .from("tasks")
        .update({ assigned_read_at: new Date().toISOString() })
        .eq("id", item.id);
    }
    router.push(href);
  }

  async function markAllRead() {
    const { data: auth } = await supabaseClient.auth.getUser();
    if (!auth?.user) return;
    const now = new Date().toISOString();
    setItems((current) =>
      current.map((item) => ({
        ...item,
        assigned_read_at: item.assigned_read_at ?? now,
      })),
    );
    setOpenTasksCountOptimistic(() => 0);
    await supabaseClient
      .from("tasks")
      .update({ assigned_read_at: now })
      .eq("assigned_user_id", auth.user.id)
      .is("lead_submission_id", null)
      .neq("status", "completed")
      .is("assigned_read_at", null);
    void refreshOpenTasksCount();
  }

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={() => {
          dismissArrival();
          setOpen((value) => !value);
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`group relative inline-flex h-10 items-center justify-center gap-2 rounded-full border bg-white px-2.5 text-[#111111] transition-colors hover:bg-[#F7F6F3] md:px-4 ${
          open ? "border-[#DCD9D2]" : "border-[#ECEAE4]"
        }`}
      >
        <span className="sr-only">Notifications</span>
        <svg
          className="h-4 w-4 sm:h-5 sm:w-5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {/* Desktop: "Alerts" with the count in the pill, lime while there are some. Phone: a badge on the bell. */}
        <span className="hidden text-sm font-medium md:inline">Alerts</span>
        <span className={`hidden text-xs md:inline ${count > 0 ? "min-w-[20px] rounded-full bg-[color:var(--g-d4f26a)] px-1.5 text-center font-semibold leading-5 text-[#111111]" : "text-[#8F8D87]"}`}>{count > 0 ? displayCount : 0}</span>
        {count > 0 && (
          <span className="absolute -right-1.5 -top-1.5 inline-flex min-h-[22px] min-w-[22px] items-center justify-center rounded-full bg-[color:var(--g-d4f26a)] px-1.5 text-[12px] font-bold leading-none ring-2 ring-white text-[#111111] md:hidden">
            {displayCount}
          </span>
        )}
      </button>

      {arrival && !open && (
        <div
          role="status"
          className="absolute right-0 top-full z-[1000] mt-3 w-[min(19rem,calc(100vw-1.5rem))]"
        >
          <span
            className="absolute -top-1.5 right-3.5 h-3 w-3 rotate-45 rounded-[2px] bg-brand-brown sm:right-4"
            aria-hidden
          />
          <div className="relative rounded-xl bg-brand-brown px-4 py-3 pr-9 text-white shadow-xl">
            <button
              type="button"
              onClick={dismissArrival}
              aria-label="Close"
              className="absolute right-2 top-2 rounded p-1 text-white/70 hover:bg-white/10 hover:text-white"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => {
                dismissArrival();
                setOpen(true);
              }}
              className="text-left"
            >
              <span className="block text-sm font-semibold">
                {arrival.title
                  ? arrival.count > 1
                    ? `${arrival.count} new notifications`
                    : "New notification"
                  : `You have ${arrival.count} unread notification${arrival.count === 1 ? "" : "s"}`}
              </span>
              {arrival.title && (
                <span className="mt-0.5 line-clamp-2 block text-sm text-white/80">
                  {arrival.title}
                </span>
              )}
              <span className="mt-1.5 block text-xs font-semibold text-white/90 underline underline-offset-2">
                Open
              </span>
            </button>
          </div>
        </div>
      )}

      {open && (
        <div
          role="dialog"
          aria-label="Latest notifications"
          // Phone: a full page sliding in from the right, as in the client portal. Larger screens: a dropdown.
          className="cream-page fixed inset-0 z-[1000] overflow-y-auto bg-white sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:mt-3 sm:w-[min(22rem,calc(100vw-1.5rem))] sm:overflow-visible sm:bg-transparent"
          style={{ paddingTop: "env(safe-area-inset-top)" }}
        >
          <span
            className="absolute -top-1.5 right-3.5 hidden h-3 w-3 rotate-45 rounded-[2px] border-l border-t border-slate-200 bg-white sm:right-4 sm:block"
            aria-hidden
          />
          <div className="relative overflow-hidden bg-white sm:rounded-2xl sm:border sm:border-slate-200 sm:shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Back"
                className="-ml-1 mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F4F3EF] text-[#111111] sm:hidden"
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="m15 18-6-6 6-6" />
                </svg>
              </button>
              <p className="flex-1 text-sm font-semibold text-slate-900 max-sm:text-[20px] max-sm:tracking-[-0.02em]">
                Notifications
                {count > 0 && (
                  <span className="ml-1.5 font-normal text-slate-500">
                    {count} unread
                  </span>
                )}
              </p>
              {count > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="text-xs font-semibold text-brand-olive hover:underline"
                >
                  Mark all read
                </button>
              )}
            </div>

            {loading && items.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-slate-500">
                Loading...
              </p>
            ) : items.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-slate-500">
                You&apos;re all caught up.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {items.map((item) => {
                  const unread = !item.assigned_read_at;
                  const action = notificationAction(item);
                  return (
                    <li key={item.id} className={action && unread ? "bg-brand-olive-tint/40" : undefined}>
                      <button
                        type="button"
                        onClick={() => void openItem(item)}
                        className={`flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-brand-cream/60 ${unread ? "bg-brand-olive-tint/40" : ""}`}
                      >
                        <NotificationIcon item={item} unread={unread} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span
                            className={`block truncate text-sm ${unread ? "font-semibold text-slate-900" : "font-medium text-slate-700"}`}
                          >
                            {item.name}
                          </span>
                          {item.content && (
                            <span className="mt-0.5 line-clamp-2 block text-xs text-slate-600">
                              {item.content}
                            </span>
                          )}
                          <span className="mt-1 block text-[11px] text-slate-500">
                            {relativeTime(item.created_at)}
                            {item.project?.name
                              ? ` · ${item.project.name}`
                              : ""}
                            {item.status === "completed" ? " · Done" : ""}
                          </span>
                        </span>
                      </button>
                      {action && (
                        <div className="-mt-1 pb-3 pl-[3.75rem] pr-4">
                          <button
                            type="button"
                            onClick={() => void openItem(item, action.href)}
                            className="rounded-full bg-brand-brown px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
                          >
                            {action.label}
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {items.length > 0 && (
              <Link
                href="/notifications"
                onClick={() => setOpen(false)}
                className="block border-t border-slate-100 bg-slate-50 px-4 py-3 text-center text-sm font-semibold text-brand-olive hover:bg-brand-cream"
              >
                View all notifications
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
