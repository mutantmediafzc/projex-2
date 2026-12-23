"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import { useTasksNotifications } from "@/components/TasksNotificationsContext";
import { NOTIFICATION_SELECT, SOURCE_LABELS, normaliseNotification, notificationAction, notificationHref, relativeTime, type NotificationItem } from "@/lib/notifications";

type ReadFilter = "all" | "unread" | "read";
type StateFilter = "all" | "open" | "done";

const PAGE = 50;

function groupLabel(value: string, today: number) {
  const date = new Date(value);
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((today - day) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return "This week";
  if (days < 31) return "This month";
  return "Older";
}

const PRIORITY_DOT: Record<string, string> = { high: "bg-rose-500", medium: "bg-amber-400", low: "bg-slate-300" };

export default function NotificationsPage() {
  const { refreshOpenTasksCount, setOpenTasksCountOptimistic, latestVersion } = useTasksNotifications();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [readFilter, setReadFilter] = useState<ReadFilter>("all");
  const [stateFilter, setStateFilter] = useState<StateFilter>("all");
  const [shown, setShown] = useState(PAGE);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const [markingAll, setMarkingAll] = useState(false);

  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data: auth } = await supabaseClient.auth.getUser();
    if (!auth?.user) {
      setError("Sign in to see your notifications.");
      setLoading(false);
      return;
    }
    const { data, error: loadError } = await supabaseClient
      .from("tasks")
      .select(NOTIFICATION_SELECT)
      .eq("assigned_user_id", auth.user.id)
      .is("lead_submission_id", null)
      .order("created_at", { ascending: false })
      .limit(1000);
    if (loadError) setError(loadError.message);
    setItems(((data ?? []) as Record<string, unknown>[]).map(normaliseNotification));
    setLoading(false);
  }, []);

  useEffect(() => {
    // Reloads when a new notification arrives.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load, latestVersion]);

  const unreadCount = items.filter((item) => !item.assigned_read_at).length;
  const openCount = items.filter((item) => item.status !== "completed").length;

  const filtered = useMemo(
    () =>
      items.filter((item) => {
        if (readFilter === "unread" && item.assigned_read_at) return false;
        if (readFilter === "read" && !item.assigned_read_at) return false;
        if (stateFilter === "open" && item.status === "completed") return false;
        if (stateFilter === "done" && item.status !== "completed") return false;
        return true;
      }),
    [items, readFilter, stateFilter],
  );

  const groups = useMemo(() => {
    const result: { label: string; items: NotificationItem[] }[] = [];
    for (const item of filtered.slice(0, shown)) {
      const label = groupLabel(item.created_at, today);
      const last = result[result.length - 1];
      if (last && last.label === label) last.items.push(item);
      else result.push({ label, items: [item] });
    }
    return result;
  }, [filtered, shown, today]);

  function setBusy(id: string, on: boolean) {
    setBusyIds((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function markRead(item: NotificationItem) {
    if (item.assigned_read_at) return;
    const now = new Date().toISOString();
    setItems((current) => current.map((row) => (row.id === item.id ? { ...row, assigned_read_at: now } : row)));
    setOpenTasksCountOptimistic((previous) => previous - 1);
    await supabaseClient.from("tasks").update({ assigned_read_at: now }).eq("id", item.id);
  }

  async function markDone(item: NotificationItem) {
    if (item.status === "completed") return;
    setBusy(item.id, true);
    const now = new Date().toISOString();
    const { error: updateError } = await supabaseClient
      .from("tasks")
      .update({ status: "completed", completed_at: now, updated_at: now, assigned_read_at: item.assigned_read_at ?? now })
      .eq("id", item.id);
    if (!updateError) {
      setItems((current) => current.map((row) => (row.id === item.id ? { ...row, status: "completed", assigned_read_at: row.assigned_read_at ?? now } : row)));
      if (!item.assigned_read_at) setOpenTasksCountOptimistic((previous) => previous - 1);
    } else {
      setError(updateError.message);
    }
    setBusy(item.id, false);
  }

  async function markAllRead() {
    const ids = items.filter((item) => !item.assigned_read_at).map((item) => item.id);
    if (!ids.length) return;
    setMarkingAll(true);
    const now = new Date().toISOString();
    const { error: updateError } = await supabaseClient.from("tasks").update({ assigned_read_at: now }).in("id", ids);
    if (!updateError) {
      setItems((current) => current.map((item) => ({ ...item, assigned_read_at: item.assigned_read_at ?? now })));
      setOpenTasksCountOptimistic(() => 0);
    } else {
      setError(updateError.message);
    }
    setMarkingAll(false);
  }

  const segment = (active: boolean) =>
    `rounded-full px-3 py-1 text-xs font-semibold transition-colors ${active ? "bg-brand-brown text-white" : "text-slate-600 hover:bg-slate-100"}`;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      {/* Title */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-baseline gap-3">
            <h1 className="text-2xl font-semibold text-slate-900">Notifications</h1>
            {!loading && <span className="text-lg text-slate-400">{items.length.toLocaleString("en-GB")}</span>}
          </div>
          {!loading && (
            <p className="mt-0.5 text-sm text-slate-500">
              {unreadCount ? `${unreadCount.toLocaleString("en-GB")} unread` : "All caught up"} · {openCount.toLocaleString("en-GB")} open
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void load();
              void refreshOpenTasksCount();
            }}
            disabled={loading}
            className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void markAllRead()}
            disabled={markingAll || unreadCount === 0}
            className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40"
          >
            Mark all read
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-1" role="group" aria-label="Read filter">
          {(
            [
              ["all", "All"],
              ["unread", `Unread ${unreadCount ? unreadCount : ""}`],
              ["read", "Read"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setReadFilter(key);
                setShown(PAGE);
              }}
              className={segment(readFilter === key)}
            >
              {label.trim()}
            </button>
          ))}
        </div>
        <span className="hidden h-5 w-px bg-slate-200 sm:block" />
        <div className="flex items-center gap-1" role="group" aria-label="Task filter">
          {(
            [
              ["all", "Any state"],
              ["open", "Open"],
              ["done", "Done"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setStateFilter(key);
                setShown(PAGE);
              }}
              className={segment(stateFilter === key)}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="ml-auto text-xs text-slate-500">{filtered.length.toLocaleString("en-GB")} shown</span>
      </div>

      {error && <div className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      {loading ? (
        <p className="py-16 text-center text-sm text-slate-500">Loading notifications...</p>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white py-16 text-center">
          <p className="font-semibold text-slate-800">Nothing here</p>
          <p className="mt-1 text-sm text-slate-500">{readFilter === "unread" ? "You've read everything." : "No notifications match these filters."}</p>
        </div>
      ) : (
        <div className="space-y-5">
          {groups.map((group) => (
            <section key={group.label}>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{group.label}</h2>
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                {group.items.map((item) => {
                  const unread = !item.assigned_read_at;
                  const done = item.status === "completed";
                  const busy = busyIds.has(item.id);
                  return (
                    <li key={item.id} className={`group flex items-start gap-3 px-4 py-3.5 ${unread ? "bg-brand-olive-tint/30" : ""}`}>
                      <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${unread ? "bg-rose-500" : "bg-transparent"}`} aria-label={unread ? "Unread" : undefined} />
                      <Link href={notificationHref(item)} onClick={() => void markRead(item)} className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className={`text-sm ${unread ? "font-semibold text-slate-900" : "font-medium text-slate-700"} ${done ? "line-through decoration-slate-300" : ""}`}>
                            {item.name}
                          </span>
                          {done && <span className="rounded-full bg-green-50 px-2 py-0.5 text-[10px] font-semibold text-green-700">Done</span>}
                        </span>
                        {item.content && <span className="mt-0.5 line-clamp-2 block text-sm text-slate-600">{item.content}</span>}
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                          {item.priority && (
                            <span className="inline-flex items-center gap-1 capitalize">
                              <span className={`h-1.5 w-1.5 rounded-full ${PRIORITY_DOT[item.priority] ?? "bg-slate-300"}`} />
                              {item.priority}
                            </span>
                          )}
                          <span>{relativeTime(item.created_at)}</span>
                          {item.project?.name && <span>· {item.project.name}</span>}
                          {item.source && SOURCE_LABELS[item.source] && !item.project?.name && <span>· {SOURCE_LABELS[item.source]}</span>}
                          <span>· from {item.created_by_name || "Cream"}</span>
                        </span>
                      </Link>
                      {notificationAction(item) && (
                        <Link
                          href={notificationAction(item)!.href}
                          onClick={() => void markRead(item)}
                          className="shrink-0 self-center rounded-full bg-brand-brown px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                        >
                          {notificationAction(item)!.label}
                        </Link>
                      )}
                      <div className="flex shrink-0 items-center gap-1 opacity-100 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                        {unread && (
                          <button type="button" onClick={() => void markRead(item)} className="rounded-full px-2.5 py-1 text-xs font-semibold text-brand-olive hover:bg-brand-olive-tint">
                            Mark read
                          </button>
                        )}
                        {!done && (
                          <button
                            type="button"
                            onClick={() => void markDone(item)}
                            disabled={busy}
                            className="rounded-full border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            {busy ? "Saving..." : "Done"}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {filtered.length > shown && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => setShown((value) => value + PAGE)}
                className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                Show more ({(filtered.length - shown).toLocaleString("en-GB")} left)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
