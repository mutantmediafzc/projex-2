"use client";

import { useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";

interface TaskStats {
  finishedToday: number;
  pending: number;
  inProgress: number;
  overdue: number;
}

export default function DashboardOverview() {
  const [userId, setUserId] = useState<string | null>(null);
  const [quote, setQuote] = useState<string>("");
  const [quoteLoading, setQuoteLoading] = useState(true);
  const [taskStats, setTaskStats] = useState<TaskStats>({
    finishedToday: 0,
    pending: 0,
    inProgress: 0,
    overdue: 0,
  });
  const [statsLoading, setStatsLoading] = useState(true);
  const [userName, setUserName] = useState<string>("");

  // Get user info
  useEffect(() => {
    async function loadUser() {
      const { data: { user } } = await supabaseClient.auth.getUser();
      if (user) {
        setUserId(user.id);
        const meta = (user.user_metadata || {}) as Record<string, unknown>;
        const firstName = (meta["first_name"] as string) || "";
        const lastName = (meta["last_name"] as string) || "";
        setUserName([firstName, lastName].filter(Boolean).join(" ") || user.email || "");
      }
    }
    loadUser();
  }, []);

  // Fetch daily quote
  useEffect(() => {
    if (!userId) return;

    async function fetchQuote() {
      try {
        const response = await fetch(`/api/ai/daily-quote?userId=${userId}`);
        const data = await response.json();
        setQuote(data.quote || "Every day is a new opportunity to grow and excel!");
      } catch (error) {
        setQuote("Every day is a new opportunity to grow and excel!");
      } finally {
        setQuoteLoading(false);
      }
    }

    fetchQuote();
  }, [userId]);

  // Fetch task stats
  useEffect(() => {
    if (!userId) return;

    async function fetchStats() {
      try {
        const response = await fetch(`/api/tasks/stats?userId=${userId}`);
        const data = await response.json();
        if (data.stats) {
          setTaskStats(data.stats);
        }
      } catch (error) {
        console.error("Error fetching task stats:", error);
      } finally {
        setStatsLoading(false);
      }
    }

    fetchStats();
  }, [userId]);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
  };

  const tiles: { label: string; value: number; tone: "black" | "lime" | "grey" | "white"; alert?: boolean }[] = [
    { label: "Finished today", value: taskStats.finishedToday, tone: "black" },
    { label: "Pending", value: taskStats.pending, tone: "lime" },
    { label: "In progress", value: taskStats.inProgress, tone: "grey" },
    { label: "Overdue", value: taskStats.overdue, tone: "white", alert: taskStats.overdue > 0 },
  ];
  const TONE = {
    black: { card: "bg-[#141413] border-[#141413]", label: "text-white/60", value: "text-white", pulse: "bg-white/10" },
    lime: { card: "bg-[color:var(--g-d4f26a)] border-[color:var(--g-d4f26a)]", label: "text-[#111111]/60", value: "text-[#111111]", pulse: "bg-black/10" },
    grey: { card: "bg-[#6B6A65] border-[#6B6A65]", label: "text-white/65", value: "text-white", pulse: "bg-white/15" },
    white: { card: "bg-white border-[#ECEAE4]", label: "text-[#8F8D87]", value: "text-[#111111]", pulse: "bg-[#F1F0EC]" },
  } as const;
  const actions = [
    { href: "/tasks", title: "View Tasks", note: "Manage your assigned work", icon: <><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></> },
    { href: "/leaves", title: "Holiday Tracker", note: "Your leave balance and requests", icon: <><path d="M12 2v2" /><path d="M12 20v2" /><path d="m4.93 4.93 1.41 1.41" /><path d="m17.66 17.66 1.41 1.41" /><path d="M2 12h2" /><path d="M20 12h2" /><circle cx="12" cy="12" r="4" /></> },
    { href: "/appointments", title: "Calendar", note: "Check your schedule", icon: <><rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></> },
  ];

  return (
    <div className="space-y-4">
      {/* Greeting and the day's motivation */}
      <div className="portal-rise rounded-[24px] bg-[#141413] p-6 text-white md:p-7">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[color:var(--g-d4f26a)]">
          {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        </p>
        <h2 className="mt-2 text-[28px] font-semibold leading-tight tracking-[-0.03em]">
          {getGreeting()}, {userName.split(" ")[0] || "there"}!
        </h2>
        <div className="mt-5 border-t border-white/10 pt-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/50">Daily motivation</p>
          {quoteLoading ? (
            <div className="mt-2 h-4 w-3/4 animate-pulse rounded-full bg-white/10" />
          ) : (
            <p className="mt-1.5 max-w-3xl text-[15px] leading-relaxed text-white/85">&ldquo;{quote}&rdquo;</p>
          )}
        </div>
      </div>

      {/* Task figures */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((tile, index) => {
          const tone = TONE[tile.tone];
          return (
            <div key={tile.label} className={`portal-rise flex min-h-[118px] flex-col rounded-[24px] border px-5 py-4 ${tone.card}`} style={{ "--rise-delay": `${70 * (index + 1)}ms` } as React.CSSProperties}>
              <p className={`text-[11px] font-semibold uppercase tracking-[0.14em] ${tone.label}`}>{tile.label}</p>
              {statsLoading ? (
                <div className={`mt-auto h-9 w-14 animate-pulse rounded-lg ${tone.pulse}`} />
              ) : (
                <p className={`mt-auto text-[36px] font-semibold leading-none tracking-[-0.035em] tabular-nums ${tile.alert ? "text-[#B3261E]" : tone.value}`}>{tile.value}</p>
              )}
            </div>
          );
        })}
      </div>

      {/* Quick Actions */}
      <div className="portal-rise rounded-[24px] border border-[#ECEAE4] bg-white p-5" style={{ "--rise-delay": "350ms" } as React.CSSProperties}>
        <p className="text-[15px] font-semibold text-[#111111]">Quick Actions</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {actions.map((action) => (
            <a key={action.href} href={action.href} className="group flex items-center gap-3 rounded-2xl bg-[#F7F6F3] p-4 transition-colors hover:bg-[#F1F0EC]">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[#111111] shadow-[0_1px_2px_rgba(17,17,17,0.06)] transition-colors group-hover:bg-[color:var(--g-d4f26a)]">
                <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  {action.icon}
                </svg>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium text-[#111111]">{action.title}</span>
                <span className="block truncate text-[12px] text-[#8F8D87]">{action.note}</span>
              </span>
              <svg className="h-4 w-4 shrink-0 text-[#8F8D87] transition-transform group-hover:translate-x-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="m9 18 6-6-6-6" />
              </svg>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
