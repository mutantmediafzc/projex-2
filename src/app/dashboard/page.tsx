"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import UserAvatar from "@/components/UserAvatar";
import Odometer from "@/app/portal/[token]/Odometer";
import { supabaseClient } from "@/lib/supabaseClient";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import DubaiInfoPill from "@/components/DubaiInfoPill";
import TaskPanel from "@/components/TaskPanel";
import FollowUpTaskForm from "@/components/FollowUpTaskForm";
import { normaliseProjectStatus } from "@/lib/projectStatus";
import { calendarDate } from "@/lib/taskDates";
import NavIcon from "@/components/NavIcon";
import { useVisibleNavGroups } from "@/components/SidebarNav";
import { GROUP_TONE } from "@/components/MobileSidebar";

/**
 * Dashboard: what needs attention today. Your tasks, today's meetings, projects
 * coming due, headline numbers, and (for admins) the team's workload.
 * Notification rows in the tasks table (social media, leave, document requests)
 * are left out, matching To Do.
 */

type MyTask = {
  id: string;
  name: string;
  status: "not_started" | "in_progress" | "completed";
  priority: "low" | "medium" | "high" | null;
  type: string | null;
  source: string | null;
  activity_date: string | null;
  assigned_user_id: string | null;
  project_id: string | null;
  lead_submission_id: string | null;
  project: { id: string; name: string } | null;
};

type Meeting = {
  id: string;
  start_time: string;
  reason: string | null;
  patient: { first_name: string | null; last_name: string | null } | null;
};

type ProjectRow = {
  id: string;
  name: string;
  status: string | null;
  company: { name: string | null; logo_url: string | null } | null;
  /** Share of the project's tasks that are done; null when it has no tasks. */
  progress: number | null;
};

type TeamTask = {
  assigned_user_id: string | null;
  status: string;
  activity_date: string | null;
  completed_at: string | null;
  updated_at: string | null;
};

type DealCounts = { openDeals: number; myOpenDeals: number; newThisWeek: number; wonThisMonth: number };

const DAY_MS = 86_400_000;
const TASK_SOURCES = ["operations", "admin"];
const card = "rounded-[24px] border border-[#ECEAE4] bg-white p-5 md:p-6";

/** Midnight today, local time (module helper keeps render pure). */
function startOfToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

function dayOf(value: string | null) {
  if (!value) return null;
  const date = calendarDate(value);
  return date ? new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() : null;
}

function dueLabel(value: string | null, today: number) {
  const day = dayOf(value);
  if (day == null) return { text: "No date", tone: "text-slate-400" };
  const days = Math.round((day - today) / DAY_MS);
  if (days < 0) return { text: `${-days} ${days === -1 ? "day" : "days"} overdue`, tone: "font-semibold text-rose-600" };
  if (days === 0) return { text: "Today", tone: "font-semibold text-brand-brown" };
  if (days === 1) return { text: "Tomorrow", tone: "text-slate-600" };
  if (days < 7) return { text: `In ${days} days`, tone: "text-slate-600" };
  return { text: new Date(day).toLocaleDateString("en-GB", { day: "numeric", month: "short" }), tone: "text-slate-600" };
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

const STAT_ICONS: Record<string, string[]> = {
  tasks: ["M9 11l3 3 8-8", "M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"],
  today: ["M8 2v4", "M16 2v4", "M3 10h18", "M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z", "M12 14v3"],
  projects: ["M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"],
  deals: ["M3 4h18l-7 8.5V19l-4 2v-8.5z"],
};

/** Headline card with the soft corner circle from the previous dashboard. */
function Stat({
  href,
  label,
  value,
  note,
  noteTone = "text-slate-500",
  icon,
  tile,
  circle,
  tint,
}: {
  href: string;
  label: string;
  value: string;
  note: string;
  noteTone?: string;
  icon: keyof typeof STAT_ICONS;
  tile: string;
  circle: string;
  /** Card background, the pale shade of the icon's colour (the same tints as the Deals columns). */
  tint: string;
}) {
  return (
    /* Bond-style headline card: a coloured kicker, the big number, the note. The icon sits small on the right. */
    <Link href={href} style={{ backgroundColor: tint }} className={`${card} relative block transition-shadow hover:shadow-[0_10px_32px_rgba(17,17,17,0.07)]`}>
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-[11px] font-semibold uppercase leading-snug tracking-[0.12em] text-[#2F4AA8] sm:tracking-[0.16em]">{label}</p>
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${circle} text-[#111111]`} data-tile={tile}>
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            {STAT_ICONS[icon].map((d) => (
              <path key={d} d={d} />
            ))}
          </svg>
        </span>
      </div>
      <p className="mt-3 text-[32px] font-semibold leading-none tracking-[-0.045em] text-[#111111] sm:text-[40px]">{/\d/.test(value) ? <Odometer value={value} /> : value}</p>
      <p className={`mt-3 line-clamp-2 text-[12px] leading-snug sm:text-[13px] ${noteTone}`}>{note}</p>
    </Link>
  );
}

/**
 * Phones: the production services this person can open, four to a row, in the Menu's tile colours; then the
 * finance pages for people who can see them (owners and finance), in the finance tile colour.
 */
function ServiceTiles() {
  const { groups } = useVisibleNavGroups();
  const sections = ["production", "finance"]
    .map((id) => ({ id, items: groups.find((g) => g.id === id)?.items ?? [] }))
    // Finance shows for people with real finance access (owners, finance), not for everyone who logs expenses.
    .filter((section) => (section.id === "finance" ? section.items.some((item) => item.href !== "/financials/expenses") : section.items.length));
  if (!sections.length) return null;
  return (
    <div className="grid grid-cols-4 gap-2 sm:hidden">
      {sections.flatMap((section) => {
        const tone = GROUP_TONE[section.id];
        return section.items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="flex min-h-[5.75rem] flex-col items-center justify-center gap-1.5 rounded-[18px] px-1 py-2.5 text-center transition-transform active:scale-[0.97]"
            style={{ backgroundColor: tone.tint }}
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full" style={{ backgroundColor: tone.circle, color: tone.ink }}>
              <NavIcon name={item.icon} size={18} strokeWidth={2} />
            </span>
            <span className="line-clamp-2 text-[11px] font-medium leading-tight text-[#111111] [overflow-wrap:anywhere]">{item.label}</span>
          </Link>
        ));
      })}
    </div>
  );
}

export default function DashboardPage() {
  const { role } = useUserRole();
  const isAdmin = role === "admin" || role === "hr";
  const [me, setMe] = useState<{ id: string; firstName: string; fullName: string } | null>(null);
  const [tasks, setTasks] = useState<MyTask[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [deals, setDeals] = useState<DealCounts | null>(null);
  const [team, setTeam] = useState<{ users: { id: string; name: string; avatar: string | null }[]; tasks: TeamTask[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [greetingText, setGreetingText] = useState("Hello");

  const [quickName, setQuickName] = useState("");
  const [quickDue, setQuickDue] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [followUpFor, setFollowUpFor] = useState<MyTask | null>(null);
  const [error, setError] = useState<string | null>(null);

  const today = useMemo(() => startOfToday(), []);

  const loadTasks = useCallback(async (userId: string) => {
    const { data } = await supabaseClient
      .from("tasks")
      .select("id, name, status, priority, type, source, activity_date, assigned_user_id, project_id, lead_submission_id, project:projects(id, name)")
      .eq("assigned_user_id", userId)
      .neq("status", "completed")
      .in("source", TASK_SOURCES)
      .order("activity_date", { ascending: true, nullsFirst: false });
    setTasks(
      (data ?? []).map((row) => ({ ...row, project: Array.isArray(row.project) ? row.project[0] ?? null : row.project })) as MyTask[],
    );
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      const [{ data: auth }, sessionRes] = await Promise.all([supabaseClient.auth.getUser(), supabaseClient.auth.getSession()]);
      const user = auth?.user;
      if (!active || !user) {
        setLoading(false);
        return;
      }
      const meta = (user.user_metadata || {}) as Record<string, string | undefined>;
      const { data: dbUser } = await supabaseClient.from("users").select("full_name").eq("id", user.id).maybeSingle();
      const fullName = (dbUser?.full_name as string | undefined) || [meta.first_name, meta.last_name].filter(Boolean).join(" ") || user.email || "";
      if (!active) return;
      setMe({ id: user.id, firstName: meta.first_name || fullName.split(" ")[0] || "there", fullName: fullName || "Unknown" });
      setGreetingText(greeting());

      const now = new Date();
      const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
      const dayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).toISOString();
      const token = sessionRes.data.session?.access_token;

      const [meetingsRes, projectsRes, dealsRes, , projectTasksRes] = await Promise.all([
        supabaseClient
          .from("appointments")
          .select("id, start_time, reason, patient:patients(first_name, last_name)")
          .neq("status", "cancelled")
          .gte("start_time", dayStart)
          .lte("start_time", dayEnd)
          .order("start_time", { ascending: true }),
        supabaseClient
          .from("projects")
          .select("id, name, status, company:companies(name, logo_url)")
          .eq("is_archived", false),
        token ? fetch("/api/dashboard", { headers: { Authorization: `Bearer ${token}` } }).then((res) => (res.ok ? res.json() : null)) : Promise.resolve(null),
        loadTasks(user.id),
        supabaseClient.from("tasks").select("project_id, status").not("project_id", "is", null).in("source", ["operations", "admin"]),
      ]);
      if (!active) return;
      setMeetings(
        (meetingsRes.data ?? []).map((row) => ({ ...row, patient: Array.isArray(row.patient) ? row.patient[0] ?? null : row.patient })) as Meeting[],
      );
      const taskTotals: Record<string, { done: number; total: number }> = {};
      ((projectTasksRes.data ?? []) as { project_id: string; status: string | null }[]).forEach((row) => {
        const entry = (taskTotals[row.project_id] ??= { done: 0, total: 0 });
        entry.total += 1;
        if (row.status === "completed") entry.done += 1;
      });
      setProjects(
        (projectsRes.data ?? []).map((row) => {
          const totals = taskTotals[row.id as string];
          return {
            ...row,
            company: Array.isArray(row.company) ? row.company[0] ?? null : row.company,
            progress: totals?.total ? Math.round((totals.done / totals.total) * 100) : null,
          };
        }) as ProjectRow[],
      );
      setDeals(dealsRes as DealCounts | null);
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [loadTasks]);

  // Team workload for admins.
  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    Promise.all([
      supabaseClient.from("users").select("id, full_name, email, avatar_url").or("is_active.is.null,is_active.eq.true").order("full_name"),
      supabaseClient.from("tasks").select("assigned_user_id, status, activity_date, completed_at, updated_at").in("source", TASK_SOURCES).not("assigned_user_id", "is", null),
    ]).then(([usersRes, tasksRes]) => {
      if (!active) return;
      setTeam({
        users: (usersRes.data ?? []).map((row) => ({ id: row.id as string, name: (row.full_name as string | null) || (row.email as string), avatar: (row.avatar_url as string | null) ?? null })),
        tasks: (tasksRes.data ?? []) as TeamTask[],
      });
    });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  const myStats = useMemo(() => {
    let overdue = 0;
    let dueToday = 0;
    let dueWeek = 0;
    tasks.forEach((task) => {
      const day = dayOf(task.activity_date);
      if (day == null) return;
      if (day < today) overdue += 1;
      if (day === today) dueToday += 1;
      if (day >= today && day < today + 7 * DAY_MS) dueWeek += 1;
    });
    return { open: tasks.length, overdue, dueToday, dueWeek };
  }, [tasks, today]);

  const projectStats = useMemo(() => {
    const ongoing = projects.filter((project) => normaliseProjectStatus(project.status) === "Ongoing");
    const fresh = projects.filter((project) => normaliseProjectStatus(project.status) === "New");
    // Ongoing projects with tasks, least done first.
    const dueSoon = ongoing
      .filter((project) => project.progress != null)
      .sort((a, b) => (a.progress ?? 0) - (b.progress ?? 0))
      .slice(0, 6);
    return { ongoing: ongoing.length, fresh: fresh.length, dueSoon };
  }, [projects]);

  const teamRows = useMemo(() => {
    if (!team) return [];
    const weekAgo = new Date(today - 7 * DAY_MS).toISOString();
    return team.users
      .map((user) => {
        const mine = team.tasks.filter((task) => task.assigned_user_id === user.id);
        const open = mine.filter((task) => task.status !== "completed");
        const overdue = open.filter((task) => {
          const day = dayOf(task.activity_date);
          return day != null && day < today;
        }).length;
        const dueWeek = open.filter((task) => {
          const day = dayOf(task.activity_date);
          return day != null && day >= today && day < today + 7 * DAY_MS;
        }).length;
        const doneWeek = mine.filter((task) => task.status === "completed" && ((task.completed_at || task.updated_at || "") >= weekAgo)).length;
        return { ...user, open: open.length, overdue, dueWeek, doneWeek };
      })
      .filter((row) => row.open > 0 || row.doneWeek > 0)
      .sort((a, b) => b.overdue - a.overdue || b.open - a.open || a.name.localeCompare(b.name));
  }, [team, today]);

  async function addTask() {
    const name = quickName.trim();
    if (!name || !me) return;
    const { error: insertError } = await supabaseClient.from("tasks").insert({
      name,
      status: "not_started",
      priority: "medium",
      type: "todo",
      source: "operations",
      activity_date: quickDue || null,
      assigned_user_id: me.id,
      assigned_user_name: me.fullName,
      created_by_user_id: me.id,
      created_by_name: me.fullName,
    });
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setQuickName("");
    setQuickDue("");
    void loadTasks(me.id);
  }

  async function completeTask(task: MyTask) {
    setTasks((items) => items.filter((item) => item.id !== task.id));
    const now = new Date().toISOString();
    const { error: updateError } = await supabaseClient.from("tasks").update({ status: "completed", completed_at: now, updated_at: now }).eq("id", task.id);
    if (updateError) {
      setError(updateError.message);
      if (me) void loadTasks(me.id);
      return;
    }
    setFollowUpFor(task);
  }

  const visibleTasks = tasks.slice(0, 8);

  return (
    <div className="space-y-6">
      {/* Greeting */}
      <div>
        <DubaiInfoPill />
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">
          {greetingText}
          {me ? `, ${me.firstName}` : ""}
        </h1>
        <p className="text-sm text-slate-500">
          {loading
            ? "Loading your day..."
            : myStats.overdue > 0
              ? `You have ${myStats.overdue} overdue ${myStats.overdue === 1 ? "task" : "tasks"} and ${myStats.dueToday} due today.`
              : myStats.dueToday > 0
                ? `You have ${myStats.dueToday} ${myStats.dueToday === 1 ? "task" : "tasks"} due today.`
                : "Nothing overdue. A clear run today."}
        </p>
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {/* Headline numbers */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat
          href="/tasks"
          icon="tasks"
          tile="bg-brand-olive"
          circle="bg-[color:var(--g-e2efcf)]"
          tint="var(--g-f2f8ea)"
          label="My open tasks"
          value={loading ? "-" : String(myStats.open)}
          note={myStats.overdue > 0 ? `${myStats.overdue} overdue` : "None overdue"}
          noteTone={myStats.overdue > 0 ? "font-semibold text-rose-600" : "text-slate-500"}
        />
        <Stat href="/tasks" icon="today" tile="bg-amber-500" circle="bg-[#F8EBC0]" tint="#FCF7E6" label="Due today" value={loading ? "-" : String(myStats.dueToday)} note={`${myStats.dueWeek} due in the next 7 days`} />
        <Stat href="/projects" icon="projects" tile="bg-blue-500" circle="bg-[#DCE4F7]" tint="#EFF2FB" label="Ongoing projects" value={loading ? "-" : String(projectStats.ongoing)} note={`${projectStats.fresh} new, not started`} />
        <Stat
          href="/lms"
          icon="deals"
          tile="bg-orange-500"
          circle="bg-[#F7E1D8]"
          tint="#FCF4F1"
          label="Open deals"
          value={deals ? String(deals.openDeals) : "-"}
          note={deals ? `${deals.newThisWeek} new in the last 7 days · ${deals.myOpenDeals} yours` : "Loading..."}
        />
      </div>

      <ServiceTiles />

      {/* Phones: Today's meetings comes before My tasks (the right column dissolves into the one column). */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* My tasks */}
        <section className={card}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[#111111]">My tasks</h2>
            <Link href="/tasks" className="text-[13px] font-medium text-[color:var(--g-3b6e1f)] hover:underline">
              Open To Do
            </Link>
          </div>
          <div className="mt-4 flex gap-2">
            <input
              value={quickName}
              onChange={(event) => setQuickName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void addTask();
              }}
              placeholder="Add a task and press Enter"
              className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-olive focus:outline-none"
            />
            <input
              type="date"
              value={quickDue}
              onChange={(event) => setQuickDue(event.target.value)}
              aria-label="Due date"
              className="h-9 w-40 rounded-lg border border-slate-300 px-2 text-sm text-slate-900"
            />
          </div>
          {loading ? (
            <p className="mt-4 text-sm text-slate-500">Loading...</p>
          ) : visibleTasks.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">You&apos;re all caught up.</p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100">
              {visibleTasks.map((task) => {
                const due = dueLabel(task.activity_date, today);
                return (
                  <li key={task.id} className="flex items-center gap-3 py-3">
                    <button
                      type="button"
                      onClick={() => void completeTask(task)}
                      aria-label={`Mark ${task.name} as done`}
                      title="Mark as done"
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-slate-300 text-transparent hover:border-brand-olive hover:text-brand-olive"
                    >
                      <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
                        <path d="m5 12 5 5L20 7" />
                      </svg>
                    </button>
                    <button type="button" onClick={() => setSelectedTaskId(task.id)} className="min-w-0 flex-1 text-left">
                      <p className="truncate text-sm font-medium text-slate-900 hover:underline">{task.name}</p>
                      <p className="truncate text-xs text-slate-500">{task.project?.name ?? (task.lead_submission_id ? "Deal" : "Personal")}</p>
                    </button>
                    <span className={`shrink-0 text-xs ${due.tone}`}>{due.text}</span>
                  </li>
                );
              })}
            </ul>
          )}
          {tasks.length > visibleTasks.length && (
            <Link href="/tasks" className="mt-2 inline-block text-sm font-semibold text-brand-olive hover:underline">
              {tasks.length - visibleTasks.length} more in To Do
            </Link>
          )}
        </section>

        <div className="contents lg:block lg:space-y-4">
          {/* Today's meetings */}
          <section className={`${card} order-first lg:order-none`}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[#111111]">Today&apos;s meetings</h2>
              <Link href="/appointments" className="text-[13px] font-medium text-[color:var(--g-3b6e1f)] hover:underline">
                Calendar
              </Link>
            </div>
            {meetings.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">No meetings today.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {meetings.map((meeting) => {
                  const who = [meeting.patient?.first_name, meeting.patient?.last_name].filter(Boolean).join(" ");
                  return (
                    <li key={meeting.id} className="flex gap-3">
                      <span className="w-12 shrink-0 text-sm font-semibold text-brand-brown">
                        {new Date(meeting.start_time).toLocaleTimeString("en-GB", { hour: "2-digit", hour12: true, minute: "2-digit" }).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase())}
                      </span>
                      <span className="min-w-0 text-sm">
                        <span className="block truncate font-medium text-slate-900">{meeting.reason || "Meeting"}</span>
                        {who && <span className="block truncate text-xs text-slate-500">{who}</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Projects coming due */}
          <section className={card}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[#111111]">Ongoing projects</h2>
              <Link href="/projects" className="text-[13px] font-medium text-[color:var(--g-3b6e1f)] hover:underline">
                All projects
              </Link>
            </div>
            {projectStats.dueSoon.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">No ongoing projects with tasks.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {projectStats.dueSoon.map((project) => {
                  return (
                    <li key={project.id}>
                      <Link href={`/projects/${project.id}`} className="flex items-center gap-3 rounded-lg hover:bg-slate-50">
                        {project.company?.logo_url ? (
                          <span className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] bg-white">
                            <Image src={project.company.logo_url} alt="" fill sizes="32px" className="object-cover" />
                          </span>
                        ) : (
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-olive-tint text-[11px] font-bold text-brand-brown">
                            {(project.company?.name || project.name).slice(0, 2).toUpperCase()}
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-slate-900">{project.name}</span>
                          <span className="block truncate text-xs text-slate-500">{project.company?.name}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2 text-xs text-slate-600" title="Tasks done">
                          <span className="h-1.5 w-12 overflow-hidden rounded-full bg-slate-100">
                            <span className="block h-full rounded-full bg-brand-olive" style={{ width: `${project.progress ?? 0}%` }} />
                          </span>
                          {project.progress}%
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Team workload (admins) */}
      {isAdmin && (
        <section className={card}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[#111111]">Team workload</h2>
              <p className="text-xs text-slate-500">Deal and project tasks per person. Notifications are not counted.</p>
            </div>
            <Link href="/tasks" className="text-[13px] font-medium text-[color:var(--g-3b6e1f)] hover:underline">
              Open To Do
            </Link>
          </div>
          {!team ? (
            <p className="mt-4 text-sm text-slate-500">Loading...</p>
          ) : teamRows.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">No open tasks across the team.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">
                    <th className="border-b border-slate-200 py-2 pr-4">Person</th>
                    <th className="border-b border-slate-200 px-4 py-2">Open</th>
                    <th className="border-b border-slate-200 px-4 py-2">Overdue</th>
                    <th className="border-b border-slate-200 px-4 py-2">Due next 7 days</th>
                    <th className="border-b border-slate-200 px-4 py-2">Done last 7 days</th>
                  </tr>
                </thead>
                <tbody>
                  {teamRows.map((row) => (
                    <tr key={row.id}>
                      <td className="border-b border-slate-100 py-2.5 pr-4 font-medium text-slate-900">
                        <span className="flex items-center gap-3">
                          <UserAvatar name={row.name} url={row.avatar} ringed size="h-9 w-9 text-xs" />
                          {row.name}
                        </span>
                      </td>
                      <td className="border-b border-slate-100 px-4 py-2.5 text-slate-700">{row.open}</td>
                      <td className={`border-b border-slate-100 px-4 py-2.5 ${row.overdue > 0 ? "font-semibold text-rose-600" : "text-slate-400"}`}>{row.overdue}</td>
                      <td className="border-b border-slate-100 px-4 py-2.5 text-slate-700">{row.dueWeek}</td>
                      <td className={`border-b border-slate-100 px-4 py-2.5 ${row.doneWeek > 0 ? "font-semibold text-[color:var(--g-5e9330)]" : "text-slate-400"}`}>{row.doneWeek}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {selectedTaskId && (
        <TaskPanel
          taskId={selectedTaskId}
          onClose={() => {
            setSelectedTaskId(null);
            if (me) void loadTasks(me.id);
          }}
        />
      )}

      {followUpFor && (
        <FollowUpTaskForm
          variant="modal"
          task={followUpFor}
          onSkip={() => setFollowUpFor(null)}
          onCreated={() => {
            setFollowUpFor(null);
            if (me) void loadTasks(me.id);
          }}
        />
      )}
    </div>
  );
}
