"use client";

import { useUrlParam } from "@/lib/useUrlParam";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import TaskPanel from "@/components/TaskPanel";
import FollowUpTaskForm from "@/components/FollowUpTaskForm";
import ActionLabel, { PHONE_ICON_BUTTON } from "@/components/ActionLabel";

type TaskStatus = "not_started" | "in_progress" | "completed";
type TaskPriority = "low" | "medium" | "high";
type TaskKind = "deal" | "project" | "personal";

type TodoTask = {
  id: string;
  name: string;
  content: string | null;
  status: TaskStatus;
  priority: TaskPriority | null;
  type: string | null;
  activity_date: string | null;
  created_at: string;
  completed_at: string | null;
  source: string | null;
  assigned_user_id: string | null;
  assigned_user_name: string | null;
  created_by_name: string | null;
  project_id: string | null;
  lead_submission_id: string | null;
  project: { id: string; name: string } | null;
  deal: { id: string; name: string } | null;
};

type TodoUser = { id: string; name: string };
type ProjectOption = { id: string; name: string };

type ViewKey = "all" | "today" | "week" | "month" | "overdue" | "anytime";
type StatusFilter = "open" | "done";
type SortKey = "name" | "status" | "due" | "priority";

const DAY_MS = 86_400_000;

const VIEWS: { key: ViewKey; label: string }[] = [
  { key: "all", label: "All tasks" },
  { key: "today", label: "Today" },
  { key: "week", label: "Next 7 days" },
  { key: "month", label: "Next 30 days" },
  { key: "overdue", label: "Overdue" },
  { key: "anytime", label: "Anytime" },
];

const STATUS_OPTIONS: { value: TaskStatus; label: string }[] = [
  { value: "not_started", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "completed", label: "Done" },
];

const STATUS_PILL: Record<TaskStatus, string> = {
  not_started: "bg-rose-50 text-rose-700 ring-rose-200",
  in_progress: "bg-amber-50 text-amber-800 ring-amber-200",
  completed: "bg-emerald-50 text-emerald-700 ring-emerald-200",
};

const STATUS_DOT: Record<TaskStatus, string> = {
  not_started: "bg-rose-500",
  in_progress: "bg-amber-500",
  completed: "bg-emerald-500",
};

const PRIORITY_META: Record<TaskPriority, { label: string; dot: string; rank: number }> = {
  high: { label: "High", dot: "bg-brand-terracotta", rank: 0 },
  medium: { label: "Medium", dot: "bg-brand-gold", rank: 1 },
  low: { label: "Low", dot: "bg-slate-300", rank: 2 },
};

const KIND_META: Record<TaskKind, { label: string; pill: string }> = {
  deal: { label: "Deal", pill: "bg-brand-olive-tint text-brand-brown" },
  project: { label: "Project", pill: "bg-brand-sand text-brand-brown" },
  personal: { label: "Personal", pill: "bg-slate-100 text-slate-600" },
};

const TYPE_LABELS: Record<string, string> = {
  todo: "To do",
  email: "Email",
  call: "Call",
  whatsapp: "WhatsApp",
  online_meeting: "Online meeting",
  in_person_meeting: "In-person meeting",
  lunch: "Lunch",
  deadline: "Deadline",
};

/** Midnight today in the viewer's time zone (module helper keeps render pure). */
function startOfToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

function dueDay(value: string | null): number | null {
  if (!value) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function daysUntil(task: TodoTask, today: number): number | null {
  const day = dueDay(task.activity_date);
  return day == null ? null : Math.round((day - today) / DAY_MS);
}

function kindOf(task: TodoTask): TaskKind {
  if (task.deal) return "deal";
  if (task.project) return "project";
  return "personal";
}

function formatDue(value: string | null) {
  const day = dueDay(value);
  if (day == null) return "No date";
  return new Date(day).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function deadlineLabel(task: TodoTask, today: number): { text: string; tone: string; icon: "done" | "pin" | "late" | "clock" | "none" } {
  if (task.status === "completed") return { text: "Done", tone: "text-emerald-700", icon: "done" };
  const days = daysUntil(task, today);
  if (days == null) return { text: "Anytime", tone: "text-slate-400", icon: "none" };
  if (days < 0) {
    const late = Math.abs(days);
    return { text: `${late} ${late === 1 ? "day" : "days"} overdue`, tone: "text-rose-600 font-semibold", icon: "late" };
  }
  if (days === 0) return { text: "Do today", tone: "text-brand-brown font-semibold", icon: "pin" };
  if (days === 1) return { text: "Due tomorrow", tone: "text-slate-700", icon: "clock" };
  return { text: `Due in ${days} days`, tone: "text-slate-600", icon: "clock" };
}

function matchesView(task: TodoTask, view: ViewKey, today: number) {
  const days = daysUntil(task, today);
  switch (view) {
    case "all":
      return true;
    case "today":
      return days === 0;
    case "week":
      return days != null && days >= 0 && days <= 6;
    case "month":
      return days != null && days >= 0 && days <= 29;
    case "overdue":
      return task.status !== "completed" && days != null && days < 0;
    case "anytime":
      return days == null;
  }
}

/** Portal-style source tile: a soft coloured square with a line icon, one colour per kind of task. */
const KIND_TILE: Record<TaskKind, { label: string; tone: string; icon: React.ReactNode }> = {
  // Deals: rose, with the funnel used for Deals in the sidebar.
  deal: { label: "Deal", tone: "bg-[#FBE7EE] text-[#B23A68]", icon: <path d="M3 5h18l-7 8v6l-4 2v-8Z" /> },
  project: { label: "Project", tone: "bg-[#E6EEFB] text-[#2F5BD3]", icon: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /> },
  personal: { label: "Personal", tone: "bg-[color:var(--g-eef7d8)] text-[color:var(--g-3b6212)]", icon: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></> },
};

function KindIcon({ kind }: { kind: TaskKind }) {
  const tile = KIND_TILE[kind];
  return (
    <span title={tile.label} className={`flex h-8 w-8 items-center justify-center rounded-xl ${tile.tone}`}>
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {tile.icon}
      </svg>
    </span>
  );
}

function DeadlineIcon({ icon }: { icon: "done" | "pin" | "late" | "clock" | "none" }) {
  if (icon === "none") return null;
  if (icon === "done") {
    return (
      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
        <path d="m5 12 5 5L20 7" />
      </svg>
    );
  }
  if (icon === "late") {
    return (
      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5M12 16h.01" />
      </svg>
    );
  }
  if (icon === "pin") {
    return (
      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="M12 17v5M9 3h6l-1 7 3 3H7l3-3Z" />
      </svg>
    );
  }
  return (
    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M6 2h12M6 22h12M7 2c0 5 5 6 5 10s-5 5-5 10M17 2c0 5-5 6-5 10s5 5 5 10" />
    </svg>
  );
}

const EMPTY_DRAFT = { name: "", content: "", due: "", priority: "medium" as TaskPriority, projectId: "", assigneeId: "" };

export default function TodoPage() {
  const [tasks, setTasks] = useState<TodoTask[]>([]);
  const [users, setUsers] = useState<TodoUser[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [view, setView] = useUrlParam<ViewKey>("view", "all", VIEWS.map((v) => v.key));
  const [assignee, setAssignee] = useState("me");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("open");
  const [kindFilter, setKindFilter] = useState<"all" | TaskKind>("all");
  const [priorityFilter, setPriorityFilter] = useState<"all" | TaskPriority>("all");
  const [linkFilter, setLinkFilter] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; direction: "asc" | "desc" }>({ key: "due", direction: "asc" });
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [followUpFor, setFollowUpFor] = useState<TodoTask | null>(null);

  const [draft, setDraft] = useState<typeof EMPTY_DRAFT | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const today = useMemo(() => startOfToday(), []);

  const authFetch = useCallback(async (url: string) => {
    const { data } = await supabaseClient.auth.getSession();
    if (!data.session?.access_token) throw new Error("You need to be signed in.");
    return fetch(url, { headers: { Authorization: `Bearer ${data.session.access_token}` } });
  }, []);

  const loadTasks = useCallback(
    async (who: string) => {
      setLoading(true);
      setError(null);
      try {
        const response = await authFetch(`/api/todo?assignee=${encodeURIComponent(who)}`);
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Failed to load tasks.");
        setTasks(body.tasks as TodoTask[]);
        setUsers(body.users as TodoUser[]);
        setIsAdmin(Boolean(body.isAdmin));
        setUserId(body.userId as string);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Failed to load tasks.");
        setTasks([]);
      } finally {
        setLoading(false);
      }
    },
    [authFetch],
  );

  useEffect(() => {
    void loadTasks(assignee);
  }, [assignee, loadTasks]);

  useEffect(() => {
    let active = true;
    supabaseClient
      .from("projects")
      .select("id, name")
      .order("name", { ascending: true })
      .then(({ data }) => {
        if (active && data) setProjects(data as ProjectOption[]);
      });
    return () => {
      active = false;
    };
  }, []);

  const linkOptions = useMemo(() => {
    const map = new Map<string, string>();
    tasks.forEach((task) => {
      if (task.deal) map.set(`deal:${task.deal.id}`, `Deal: ${task.deal.name}`);
      if (task.project) map.set(`project:${task.project.id}`, task.project.name);
    });
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [tasks]);

  const baseFiltered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return tasks.filter((task) => {
      if ((task.status === "completed") !== (statusFilter === "done")) return false;
      if (kindFilter !== "all" && kindOf(task) !== kindFilter) return false;
      if (priorityFilter !== "all" && task.priority !== priorityFilter) return false;
      if (linkFilter) {
        const key = task.deal ? `deal:${task.deal.id}` : task.project ? `project:${task.project.id}` : "";
        if (key !== linkFilter) return false;
      }
      if (term) {
        const haystack = [task.name, task.content, task.deal?.name, task.project?.name, task.assigned_user_name]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    });
  }, [tasks, statusFilter, kindFilter, priorityFilter, linkFilter, search]);

  const counts = useMemo(() => {
    const result = {} as Record<ViewKey, number>;
    VIEWS.forEach(({ key }) => {
      result[key] = baseFiltered.filter((task) => matchesView(task, key, today)).length;
    });
    return result;
  }, [baseFiltered, today]);

  const visible = useMemo(() => {
    const rows = baseFiltered.filter((task) => matchesView(task, view, today));
    const factor = sort.direction === "asc" ? 1 : -1;
    const statusRank: Record<TaskStatus, number> = { not_started: 0, in_progress: 1, completed: 2 };
    return [...rows].sort((a, b) => {
      let result = 0;
      if (sort.key === "name") result = a.name.localeCompare(b.name);
      if (sort.key === "status") result = statusRank[a.status] - statusRank[b.status];
      if (sort.key === "priority") result = (PRIORITY_META[a.priority ?? "low"].rank) - (PRIORITY_META[b.priority ?? "low"].rank);
      if (sort.key === "due") {
        const dayA = dueDay(a.activity_date);
        const dayB = dueDay(b.activity_date);
        if (dayA == null && dayB == null) result = 0;
        else if (dayA == null) return 1;
        else if (dayB == null) return -1;
        else result = dayA - dayB;
      }
      return result * factor || a.name.localeCompare(b.name);
    });
  }, [baseFiltered, view, today, sort]);

  function toggleSort(key: SortKey) {
    setSort((current) => (current.key === key ? { key, direction: current.direction === "asc" ? "desc" : "asc" } : { key, direction: "asc" }));
  }

  const sortIndicator = (key: SortKey) => (sort.key === key ? (sort.direction === "asc" ? " ↑" : " ↓") : "");

  async function updateStatus(task: TodoTask, status: TaskStatus) {
    const now = new Date().toISOString();
    const previous = task;
    setTasks((items) =>
      items.map((item) => (item.id === task.id ? { ...item, status, completed_at: status === "completed" ? now : null } : item)),
    );
    const { error: updateError } = await supabaseClient
      .from("tasks")
      .update({ status, updated_at: now, completed_at: status === "completed" ? now : null })
      .eq("id", task.id);
    if (updateError) {
      setTasks((items) => items.map((item) => (item.id === task.id ? previous : item)));
      setError(updateError.message);
      return;
    }
    if (status === "completed" && task.status !== "completed") setFollowUpFor({ ...task, status });
  }

  async function createTask() {
    if (!draft) return;
    if (!draft.name.trim()) {
      setSaveError("Give the task a name.");
      return;
    }
    setSaving(true);
    setSaveError(null);
    const { data: auth } = await supabaseClient.auth.getUser();
    const me = auth?.user;
    if (!me) {
      setSaving(false);
      setSaveError("You need to be signed in.");
      return;
    }
    const meta = (me.user_metadata || {}) as Record<string, string | undefined>;
    const myName = users.find((user) => user.id === me.id)?.name || [meta.first_name, meta.last_name].filter(Boolean).join(" ") || me.email || "Unknown";
    const assigneeId = draft.assigneeId || me.id;
    const assigneeName = users.find((user) => user.id === assigneeId)?.name || myName;

    const { error: insertError } = await supabaseClient.from("tasks").insert({
      name: draft.name.trim(),
      content: draft.content.trim() || null,
      status: "not_started",
      priority: draft.priority,
      type: "todo",
      activity_date: draft.due || null,
      project_id: draft.projectId || null,
      assigned_user_id: assigneeId,
      assigned_user_name: assigneeName,
      created_by_user_id: me.id,
      created_by_name: myName,
      source: "operations",
    });
    setSaving(false);
    if (insertError) {
      setSaveError(insertError.message);
      return;
    }
    setDraft(null);
    void loadTasks(assignee);
  }

  const showAssignee = assignee !== "me";
  const hasFilters = kindFilter !== "all" || priorityFilter !== "all" || Boolean(linkFilter);

  return (
    <div className="space-y-4">
      {/* Title */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-semibold text-slate-900">To Do</h1>
          <span className="text-lg text-slate-400">{loading ? "" : counts.all.toLocaleString("en-GB")}</span>
        </div>
        <button
          type="button"
          onClick={() => {
            setSaveError(null);
            setDraft({ ...EMPTY_DRAFT, assigneeId: assignee !== "me" && assignee !== "all" && assignee !== "unassigned" ? assignee : "" });
          }}
          aria-label="Create a task" title="Create a task" className={`${PHONE_ICON_BUTTON} rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90`}
        >
          <ActionLabel icon="plus" label="Create a task" />
        </button>
      </div>

      {/* View tabs */}
      <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 scrollbar-hide">
        {VIEWS.filter(({ key }) => statusFilter === "open" || key !== "overdue").map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setView(key)}
            className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${
              view === key ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {label}{" "}
            <span className={key === "overdue" && counts.overdue > 0 ? "text-rose-500" : "text-slate-400"}>{loading ? "" : counts[key]}</span>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <select
              value={assignee}
              onChange={(event) => setAssignee(event.target.value)}
              className="h-9 max-w-56 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900"
              aria-label="Assigned to"
            >
              <option value="me">My tasks</option>
              <option value="all">Everyone</option>
              <option value="unassigned">Unassigned</option>
              {users
                .filter((user) => user.id !== userId)
                .map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
            </select>
          )}
          <select
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value as StatusFilter);
              if (event.target.value === "done" && view === "overdue") setView("all");
              // Open tasks read soonest first; done tasks read most recent first.
              setSort({ key: "due", direction: event.target.value === "done" ? "desc" : "asc" });
            }}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900"
            aria-label="Open or done"
          >
            <option value="open">Open tasks</option>
            <option value="done">Done tasks</option>
          </select>
          <select
            value={kindFilter}
            onChange={(event) => setKindFilter(event.target.value as "all" | TaskKind)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900"
            aria-label="Task type"
          >
            <option value="all">All task types</option>
            <option value="deal">Deal tasks</option>
            <option value="project">Project tasks</option>
            <option value="personal">Personal tasks</option>
          </select>
          <select
            value={linkFilter}
            onChange={(event) => setLinkFilter(event.target.value)}
            className="h-9 max-w-64 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900"
            aria-label="Deal or project"
          >
            <option value="">All deals and projects</option>
            {linkOptions.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <select
            value={priorityFilter}
            onChange={(event) => setPriorityFilter(event.target.value as "all" | TaskPriority)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900"
            aria-label="Priority"
          >
            <option value="all">Any priority</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setKindFilter("all");
                setPriorityFilter("all");
                setLinkFilter("");
              }}
              className="text-sm font-semibold text-brand-olive hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
        <div className="relative">
          <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.35-4.35" />
          </svg>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search tasks"
            className="h-9 w-64 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-olive focus:outline-none"
          />
        </div>
      </div>

      <div className="text-sm text-slate-500">
        {loading ? "Loading tasks..." : `${visible.length.toLocaleString("en-GB")} ${visible.length === 1 ? "task" : "tasks"}`}
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="text-left">
                <th className="sticky left-0 z-10 min-w-[280px] border-b border-r border-slate-200 bg-white px-4 py-3">
                  <button type="button" onClick={() => toggleSort("name")} className="text-xs font-semibold uppercase tracking-wide text-slate-900">
                    Task{sortIndicator("name")}
                  </button>
                </th>
                <th className="w-36 border-b border-slate-200 px-4 py-3">
                  <button type="button" onClick={() => toggleSort("status")} className="text-xs font-semibold uppercase tracking-wide text-slate-900">
                    Status{sortIndicator("status")}
                  </button>
                </th>
                <th className="w-36 border-b border-slate-200 px-4 py-3">
                  <button type="button" onClick={() => toggleSort("due")} className="text-xs font-semibold uppercase tracking-wide text-slate-900">
                    Due date{sortIndicator("due")}
                  </button>
                </th>
                <th className="w-40 border-b border-slate-200 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-900">To deadline</th>
                <th className="min-w-[180px] border-b border-slate-200 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-900">Linked to</th>
                <th className="w-28 border-b border-slate-200 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-900">Type</th>
                <th className="w-28 border-b border-slate-200 px-4 py-3">
                  <button type="button" onClick={() => toggleSort("priority")} className="text-xs font-semibold uppercase tracking-wide text-slate-900">
                    Priority{sortIndicator("priority")}
                  </button>
                </th>
                {showAssignee && (
                  <th className="w-40 border-b border-slate-200 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-900">Assigned to</th>
                )}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 6 }).map((_, index) => (
                  <tr key={index}>
                    <td colSpan={showAssignee ? 8 : 7} className="border-b border-slate-100 px-4 py-3">
                      <div className="h-4 w-1/2 animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : visible.length === 0 ? (
                <tr>
                  <td colSpan={showAssignee ? 8 : 7} className="px-4 py-12 text-center text-sm text-slate-500">
                    {statusFilter === "done" ? "No done tasks here." : "Nothing to do here."}
                  </td>
                </tr>
              ) : (
                visible.map((task) => {
                  const kind = kindOf(task);
                  const deadline = deadlineLabel(task, today);
                  const done = task.status === "completed";
                  const priority = task.priority ? PRIORITY_META[task.priority] : null;
                  return (
                    <tr key={task.id} className="group hover:bg-slate-50">
                      <td className="sticky left-0 z-10 border-b border-r border-slate-200 bg-white px-4 py-3 group-hover:bg-slate-50">
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() => void updateStatus(task, done ? "not_started" : "completed")}
                            aria-label={done ? "Mark as to do" : "Mark as done"}
                            title={done ? "Mark as to do" : "Mark as done"}
                            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                              done ? "border-brand-olive bg-brand-olive text-white" : "border-slate-300 text-transparent hover:border-brand-olive hover:text-brand-olive"
                            }`}
                          >
                            <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
                              <path d="m5 12 5 5L20 7" />
                            </svg>
                          </button>
                          <span className="-mt-1 shrink-0">
                            <KindIcon kind={kind} />
                          </span>
                          <button type="button" onClick={() => setSelectedTaskId(task.id)} className="min-w-0 text-left">
                            <span className={`block font-medium hover:underline ${done ? "text-slate-400 line-through" : "text-slate-900"}`}>{task.name}</span>
                            {task.type && task.type !== "todo" && TYPE_LABELS[task.type] && (
                              <span className="mt-0.5 block text-xs text-slate-500">{TYPE_LABELS[task.type]}</span>
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="border-b border-slate-100 px-4 py-3">
                        <label className={`relative inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${STATUS_PILL[task.status]}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[task.status]}`} />
                          {STATUS_OPTIONS.find((option) => option.value === task.status)?.label}
                          <select
                            value={task.status}
                            onChange={(event) => void updateStatus(task, event.target.value as TaskStatus)}
                            className="absolute inset-0 cursor-pointer opacity-0"
                            aria-label="Change status"
                          >
                            {STATUS_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      </td>
                      <td className="whitespace-nowrap border-b border-slate-100 px-4 py-3 text-slate-700">{formatDue(task.activity_date)}</td>
                      <td className={`whitespace-nowrap border-b border-slate-100 px-4 py-3 ${deadline.tone}`}>
                        <span className="inline-flex items-center gap-1.5">
                          <DeadlineIcon icon={deadline.icon} />
                          {deadline.text}
                        </span>
                      </td>
                      <td className="max-w-[220px] truncate border-b border-slate-100 px-4 py-3">
                        {task.deal ? (
                          <Link href={`/lms/${task.deal.id}`} className="font-medium text-brand-olive hover:underline">
                            {task.deal.name}
                          </Link>
                        ) : task.project ? (
                          <Link href={`/projects/${task.project.id}`} className="font-medium text-brand-olive hover:underline">
                            {task.project.name}
                          </Link>
                        ) : (
                          <span className="text-slate-400">None</span>
                        )}
                      </td>
                      <td className="border-b border-slate-100 px-4 py-3">
                        <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${KIND_META[kind].pill}`}>{KIND_META[kind].label}</span>
                      </td>
                      <td className="whitespace-nowrap border-b border-slate-100 px-4 py-3 text-slate-700">
                        {priority ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span className={`h-2 w-2 rounded-full ${priority.dot}`} />
                            {priority.label}
                          </span>
                        ) : (
                          <span className="text-slate-400">None</span>
                        )}
                      </td>
                      {showAssignee && (
                        <td className="whitespace-nowrap border-b border-slate-100 px-4 py-3 text-slate-700">
                          {task.assigned_user_name || <span className="text-slate-400">Unassigned</span>}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create task (portalled so it sits above the app header) */}
      {draft &&
        createPortal(
          <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 sm:p-6" onClick={(event) => event.target === event.currentTarget && setDraft(null)}>
            <div className="flex h-full w-full max-w-md flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[92vh] sm:rounded-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
                <h2 className="text-lg font-semibold text-slate-900">Create a task</h2>
                <button type="button" onClick={() => setDraft(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close">
                  ×
                </button>
              </div>
              <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-600">Task name *</span>
                  <input
                    value={draft.name}
                    onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
                    autoFocus
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-600">Project</span>
                  <select
                    value={draft.projectId}
                    onChange={(event) => setDraft({ ...draft, projectId: event.target.value })}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                  >
                    <option value="">No project (personal task)</option>
                    {projects.map((project) => (
                      <option key={project.id} value={project.id}>
                        {project.name}
                      </option>
                    ))}
                  </select>
                  <span className="mt-1 block text-xs text-slate-500">Deal tasks are added from the deal page.</span>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-slate-600">Due date</span>
                    <input
                      type="date"
                      value={draft.due}
                      onChange={(event) => setDraft({ ...draft, due: event.target.value })}
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-slate-600">Priority</span>
                    <select
                      value={draft.priority}
                      onChange={(event) => setDraft({ ...draft, priority: event.target.value as TaskPriority })}
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                    >
                      <option value="high">High</option>
                      <option value="medium">Medium</option>
                      <option value="low">Low</option>
                    </select>
                  </label>
                </div>
                {isAdmin && (
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-slate-600">Assign to</span>
                    <select
                      value={draft.assigneeId}
                      onChange={(event) => setDraft({ ...draft, assigneeId: event.target.value })}
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                    >
                      <option value="">Me</option>
                      {users
                        .filter((user) => user.id !== userId)
                        .map((user) => (
                          <option key={user.id} value={user.id}>
                            {user.name}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-600">Notes</span>
                  <textarea
                    value={draft.content}
                    onChange={(event) => setDraft({ ...draft, content: event.target.value })}
                    rows={4}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
                  />
                </label>
                {saveError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{saveError}</p>}
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
                <button type="button" onClick={() => setDraft(null)} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void createTask()}
                  disabled={saving}
                  className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Create task"}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {selectedTaskId && (
        <TaskPanel
          taskId={selectedTaskId}
          dealName={tasks.find((item) => item.id === selectedTaskId)?.deal?.name ?? null}
          onClose={() => {
            setSelectedTaskId(null);
            void loadTasks(assignee);
          }}
          onStatusChange={(taskId, status) =>
            setTasks((items) => items.map((item) => (item.id === taskId ? { ...item, status: status as TaskStatus } : item)))
          }
        />
      )}

      {followUpFor && (
        <FollowUpTaskForm
          variant="modal"
          task={{
            id: followUpFor.id,
            name: followUpFor.name,
            priority: followUpFor.priority,
            type: followUpFor.type,
            source: followUpFor.source,
            project_id: followUpFor.project_id,
            lead_submission_id: followUpFor.lead_submission_id,
            assigned_user_id: followUpFor.assigned_user_id,
          }}
          onSkip={() => setFollowUpFor(null)}
          onCreated={() => {
            setFollowUpFor(null);
            void loadTasks(assignee);
          }}
        />
      )}
    </div>
  );
}
