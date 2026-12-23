"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { playDing, unlockNotificationSound } from "@/lib/notifications";

type TasksNotificationsContextValue = {
  openTasksCount: number | null;
  refreshOpenTasksCount: () => Promise<void>;
  setOpenTasksCountOptimistic: (updater: (prev: number) => number) => void;
  /** Goes up whenever a new notification arrives, so open lists can reload. */
  latestVersion: number;
  /** What just arrived, for the pop-up under the bell. Null once dismissed. */
  arrival: { count: number; title: string } | null;
  dismissArrival: () => void;
};

const TasksNotificationsContext =
  createContext<TasksNotificationsContextValue | undefined>(undefined);

export function TasksNotificationsProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [openTasksCount, setOpenTasksCount] = useState<number | null>(null);
  const [latestVersion, setLatestVersion] = useState(0);
  const latestSeen = useRef<string | null>(null);
  const [arrival, setArrival] = useState<{ count: number; title: string } | null>(null);

  const refreshOpenTasksCount = async () => {
    try {
      const { data: authData } = await supabaseClient.auth.getUser();
      const user = authData?.user;

      if (!user) {
        setOpenTasksCount(0);
        return;
      }

      const [{ count, error }, latestRes] = await Promise.all([
        supabaseClient
          .from("tasks")
          .select("id", { count: "exact", head: true })
          .eq("assigned_user_id", user.id)
          .is("lead_submission_id", null)
          .neq("status", "completed")
          .is("assigned_read_at", null),
        supabaseClient
          .from("tasks")
          .select("id, name, created_at")
          .eq("assigned_user_id", user.id)
          .is("lead_submission_id", null)
          .neq("status", "completed")
          .order("created_at", { ascending: false })
          .limit(1),
      ]);

      if (error) {
        setOpenTasksCount(0);
        return;
      }

      setOpenTasksCount(count ?? 0);

      // A notification newer than the last one seen: ding (not on the first load of the page).
      const latest = (latestRes.data?.[0] as { id: string; name: string; created_at: string } | undefined) ?? null;
      const stamp = latest ? `${latest.created_at}|${latest.id}` : "";
      if (latestSeen.current !== null && stamp && latest && stamp > latestSeen.current) {
        const since = latestSeen.current.split("|")[0];
        const { count: newCount } = await supabaseClient
          .from("tasks")
          .select("id", { count: "exact", head: true })
          .eq("assigned_user_id", user.id)
          .is("lead_submission_id", null)
          .neq("status", "completed")
          .gt("created_at", since || "1970-01-01");
        playDing();
        setArrival({ count: Math.max(1, newCount ?? 1), title: latest.name });
        setLatestVersion((version) => version + 1);
      } else if (latestSeen.current === null && (count ?? 0) > 0 && typeof window !== "undefined") {
        // First load of a session with unread notifications: remind once.
        try {
          if (!window.sessionStorage.getItem("cream.notifications.reminded")) {
            window.sessionStorage.setItem("cream.notifications.reminded", "1");
            setArrival({ count: count ?? 0, title: "" });
          }
        } catch {
          // Storage can be unavailable; skip the reminder.
        }
      }
      if (latestSeen.current === null || stamp > latestSeen.current) latestSeen.current = stamp;
    } catch {
      setOpenTasksCount(0);
    }
  };

  useEffect(() => {
    let isMounted = true;

    async function load() {
      if (!isMounted) return;
      await refreshOpenTasksCount();
    }

    void load();

    const intervalId = window.setInterval(() => {
      if (!isMounted) return;
      void refreshOpenTasksCount();
    }, 20000);
    const onFocus = () => void refreshOpenTasksCount();
    window.addEventListener("focus", onFocus);
    window.addEventListener("pointerdown", unlockNotificationSound, { once: true });
    window.addEventListener("keydown", unlockNotificationSound, { once: true });

    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pointerdown", unlockNotificationSound);
      window.removeEventListener("keydown", unlockNotificationSound);
    };
  }, []);

  const setOpenTasksCountOptimistic = (updater: (prev: number) => number) => {
    setOpenTasksCount((prev) => {
      const base = prev ?? 0;
      const next = updater(base);
      return next < 0 ? 0 : next;
    });
  };

  const value: TasksNotificationsContextValue = {
    openTasksCount,
    refreshOpenTasksCount,
    setOpenTasksCountOptimistic,
    latestVersion,
    arrival,
    dismissArrival: () => setArrival(null),
  };

  return (
    <TasksNotificationsContext.Provider value={value}>
      {children}
    </TasksNotificationsContext.Provider>
  );
}

export function useTasksNotifications(): TasksNotificationsContextValue {
  const ctx = useContext(TasksNotificationsContext);
  if (!ctx) {
    throw new Error(
      "useTasksNotifications must be used within TasksNotificationsProvider",
    );
  }
  return ctx;
}
