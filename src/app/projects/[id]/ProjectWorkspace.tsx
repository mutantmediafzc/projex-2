"use client";

import { formatTaskDateTime } from "@/lib/taskDates";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import { PROJECT_STATUSES, normaliseProjectStatus, projectStatusPill, type ProjectStatus } from "@/lib/projectStatus";
import { PROJECT_TYPES, projectTypeList, projectTypeMeta } from "@/lib/projectTypes";
import TaskPanel from "@/components/TaskPanel";
import FollowUpTaskForm from "@/components/FollowUpTaskForm";
import { useProjectActivityFeed } from "./ProjectActivityFeed";

/**
 * Project page laid out like the deal page: Information on the left, status,
 * tasks and recent activity in the middle, company and contact on the right.
 * The existing tools (tasks and notes, workflow, admin) sit in their own tabs.
 */

export type WorkspaceProject = {
  id: string;
  company_id: string;
  name: string;
  description: string | null;
  status: string | null;
  pipeline: string | null;
  project_type: string | null;
  project_types: string[] | null;
  social_calendar_id: string | null;
  seo_client_id: string | null;
  email_client_id: string | null;
  value: number | null;
  start_date: string | null;
  due_date: string | null;
  created_at: string | null;
  is_archived: boolean;
};

export type WorkspaceCompany = {
  id: string;
  name: string | null;
  logo_url: string | null;
  social_instagram: string | null;
  social_facebook: string | null;
  social_twitter: string | null;
  social_linkedin: string | null;
  social_tiktok: string | null;
};

export type WorkspaceContact = {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  job_title: string | null;
};

export type WorkspaceView = "overview" | "tasks" | "workflow" | "history" | "admin";

type OpenTask = {
  id: string;
  name: string;
  status: "not_started" | "in_progress" | "completed";
  priority: "low" | "medium" | "high" | null;
  type: string | null;
  source: string | null;
  activity_date: string | null;
  assigned_user_id: string | null;
  assigned_user_name: string | null;
  project_id: string | null;
  lead_submission_id: string | null;
};

type Calendar = { id: string; name: string };

const VIEWS: { key: WorkspaceView; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "tasks", label: "Tasks & notes" },
  { key: "workflow", label: "Workflow" },
  { key: "history", label: "History" },
  { key: "admin", label: "Admin" },
];

const STATUS_STEPS: ProjectStatus[] = ["New", "Ongoing", "Completed"];
const DAY_MS = 86_400_000;
const card = "rounded-2xl border border-slate-200 bg-white p-5";
const fieldClass = "mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";

function startOfToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

function dayKey(value: string | null) {
  if (!value) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function dayLabel(days: number) {
  return `${days} ${days === 1 ? "day" : "days"}`;
}

function formatDay(value: string | null) {
  const day = dayKey(value);
  return day == null ? null : new Date(day).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function formatDateTime(value: string | null) {
  return formatTaskDateTime(value);
}

function dueText(value: string | null, today: number) {
  const day = dayKey(value);
  if (day == null) return { text: "No date", late: false };
  const days = Math.round((day - today) / DAY_MS);
  if (days < 0) return { text: `${dayLabel(-days)} overdue`, late: true };
  if (days === 0) return { text: "Due today", late: false };
  if (days === 1) return { text: "Due tomorrow", late: false };
  return { text: `Due in ${days} days`, late: false };
}

function Initials({ name, className }: { name: string; className: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
  return <span className={`flex shrink-0 items-center justify-center rounded-xl bg-brand-olive-tint font-bold text-brand-brown ${className}`}>{initials || "?"}</span>;
}

function Timeline({ items }: { items: { id: string; at: string | null; title: string; text: string | null; meta: string }[] }) {
  if (items.length === 0) return <p className="mt-3 text-sm text-slate-500">No activity yet.</p>;
  return (
    <ol className="mt-4 space-y-4 border-l border-slate-200 pl-5">
      {items.map((item) => (
        <li key={item.id} className="relative">
          <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full bg-slate-300" />
          <p className="text-sm font-semibold text-slate-900">{item.title}</p>
          {item.text && <p className="line-clamp-3 whitespace-pre-wrap text-sm text-slate-700">{item.text}</p>}
          <p className="text-xs text-slate-500">
            {formatDateTime(item.at)}
            {item.meta ? ` · ${item.meta}` : ""}
          </p>
        </li>
      ))}
    </ol>
  );
}

type Props = {
  project: WorkspaceProject;
  company: WorkspaceCompany | null;
  contact: WorkspaceContact | null;
  initialView: WorkspaceView;
  tasksTab: ReactNode;
  workflowTab: ReactNode;
  adminTab: ReactNode;
};

export default function ProjectWorkspace({ project: initialProject, company, contact, initialView, tasksTab, workflowTab, adminTab }: Props) {
  const router = useRouter();
  const { role } = useUserRole();
  const isAdmin = role === "admin";
  const [project, setProject] = useState(initialProject);
  const [view, setView] = useState<WorkspaceView>(initialView);
  const [error, setError] = useState<string | null>(null);
  const [savedHint, setSavedHint] = useState(false);

  const [tasks, setTasks] = useState<OpenTask[]>([]);
  const [tasksLoading, setTasksLoading] = useState(true);
  const [users, setUsers] = useState<{ id: string; name: string }[]>([]);
  const [calendars, setCalendars] = useState<Calendar[]>([]);
  const [seoClients, setSeoClients] = useState<Calendar[]>([]);
  const [emailClients, setEmailClients] = useState<Calendar[]>([]);
  const [siblings, setSiblings] = useState<{ id: string }[]>([]);
  const [reloadKey, setReloadKey] = useState(0);

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickName, setQuickName] = useState("");
  const [quickDue, setQuickDue] = useState("");
  const [quickAssignee, setQuickAssignee] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [followUpFor, setFollowUpFor] = useState<OpenTask | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const today = useMemo(() => startOfToday(), []);
  const status = normaliseProjectStatus(project.status);
  const types = projectTypeList(project).map((value) => projectTypeMeta(value)).filter(Boolean) as NonNullable<ReturnType<typeof projectTypeMeta>>[];
  const type = {
    hasCalendar: types.some((item) => item.hasCalendar),
    hasSeoClient: types.some((item) => item.hasSeoClient),
    hasEmailClient: types.some((item) => item.hasEmailClient),
  };
  const { items: activity, loading: activityLoading } = useProjectActivityFeed(project.id, { reloadKey });

  const loadTasks = useCallback(async () => {
    const { data } = await supabaseClient
      .from("tasks")
      .select("id, name, status, priority, type, source, activity_date, assigned_user_id, assigned_user_name, project_id, lead_submission_id")
      .eq("project_id", project.id)
      .neq("status", "completed")
      .in("source", ["operations", "admin"])
      .order("activity_date", { ascending: true, nullsFirst: false });
    setTasks((data ?? []) as OpenTask[]);
    setTasksLoading(false);
  }, [project.id]);

  useEffect(() => {
    let active = true;
    void loadTasks();
    Promise.all([
      supabaseClient.from("users").select("id, full_name, email").or("is_active.is.null,is_active.eq.true").order("full_name"),
      project.company_id
        ? supabaseClient.from("social_projects").select("id, name").eq("company_id", project.company_id).eq("service", "social").order("name")
        : Promise.resolve({ data: [] as Calendar[] }),
      supabaseClient.from("projects").select("id, status, created_at, is_archived").eq("is_archived", project.is_archived).order("created_at", { ascending: false }),
      project.company_id
        ? supabaseClient.from("social_projects").select("id, name").eq("company_id", project.company_id).eq("service", "seo").order("name")
        : Promise.resolve({ data: [] as Calendar[] }),
      project.company_id
        ? supabaseClient.from("social_projects").select("id, name").eq("company_id", project.company_id).eq("service", "email").order("name")
        : Promise.resolve({ data: [] as Calendar[] }),
    ]).then(([usersRes, calendarsRes, siblingsRes, seoRes, emailRes]) => {
      if (!active) return;
      setUsers((usersRes.data ?? []).map((row) => ({ id: row.id as string, name: (row.full_name as string | null) || (row.email as string) })));
      setCalendars((calendarsRes.data ?? []) as Calendar[]);
      setSeoClients((seoRes.data ?? []) as Calendar[]);
      setEmailClients((emailRes.data ?? []) as Calendar[]);
      const mine = normaliseProjectStatus(project.status);
      setSiblings(((siblingsRes.data ?? []) as { id: string; status: string | null }[]).filter((row) => normaliseProjectStatus(row.status) === mine));
    });
    return () => {
      active = false;
    };
    // Siblings follow the status the page opened with, so prev/next stays stable while editing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, project.company_id, loadTasks]);

  function changeView(next: WorkspaceView) {
    setView(next);
    const url = next === "overview" ? `/projects/${project.id}` : next === "admin" ? `/projects/${project.id}?mode=admin` : `/projects/${project.id}?view=${next}`;
    if (next === "admin") router.push(url);
    else window.history.replaceState(null, "", url);
  }

  async function save(changes: Partial<WorkspaceProject>) {
    const previous = project;
    setProject({ ...project, ...changes });
    setError(null);
    const { error: updateError } = await supabaseClient.from("projects").update(changes).eq("id", project.id);
    if (updateError) {
      setProject(previous);
      setError(updateError.message);
      return false;
    }
    setSavedHint(true);
    window.setTimeout(() => setSavedHint(false), 1500);
    return true;
  }

  async function changeStatus(next: ProjectStatus) {
    if (next === status) return;
    const ok = await save({ status: next });
    const linked = [project.social_calendar_id, project.seo_client_id, project.email_client_id].filter(Boolean) as string[];
    if (ok && linked.length) {
      // Keep the linked Social Media and SEO & GEO clients in step: cancelled projects close them, anything else keeps them active.
      await supabaseClient
        .from("social_projects")
        .update({ status: next === "Cancelled" ? "completed" : "active" })
        .in("id", linked);
    }
  }

  async function toggleArchive() {
    setBusy(true);
    const archived = !project.is_archived;
    const ok = await save({ is_archived: archived });
    const linked = [project.social_calendar_id, project.seo_client_id, project.email_client_id].filter(Boolean) as string[];
    if (ok && linked.length) {
      await supabaseClient.from("social_projects").update({ status: archived ? "archived" : "active" }).in("id", linked);
    }
    setBusy(false);
  }

  async function deleteProject() {
    setBusy(true);
    setError(null);
    const { error: deleteError } = await supabaseClient.from("projects").delete().eq("id", project.id);
    // A client can be shared by several projects of the same company, so only remove it when nothing else uses it.
    if (!deleteError) {
      for (const [column, id] of [["social_calendar_id", project.social_calendar_id], ["seo_client_id", project.seo_client_id], ["email_client_id", project.email_client_id]] as const) {
        if (!id) continue;
        const { count } = await supabaseClient.from("projects").select("id", { count: "exact", head: true }).eq(column, id);
        if (!count) await supabaseClient.from("social_projects").delete().eq("id", id);
      }
    }
    if (deleteError) {
      setError(deleteError.message);
      setBusy(false);
      return;
    }
    router.push("/projects");
  }

  async function addTask() {
    const name = quickName.trim();
    if (!name) return;
    const { data: auth } = await supabaseClient.auth.getUser();
    const me = auth?.user;
    if (!me) return;
    const meName = users.find((user) => user.id === me.id)?.name || me.email || "Unknown";
    const assignee = quickAssignee || me.id;
    const { error: insertError } = await supabaseClient.from("tasks").insert({
      project_id: project.id,
      name,
      status: "not_started",
      priority: "medium",
      type: "todo",
      source: "operations",
      activity_date: quickDue || null,
      assigned_user_id: assignee,
      assigned_user_name: users.find((user) => user.id === assignee)?.name || meName,
      created_by_user_id: me.id,
      created_by_name: meName,
    });
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setQuickName("");
    setQuickDue("");
    setQuickAssignee("");
    setQuickAddOpen(false);
    void loadTasks();
    setReloadKey((key) => key + 1);
  }

  async function completeTask(task: OpenTask) {
    setTasks((items) => items.filter((item) => item.id !== task.id));
    const now = new Date().toISOString();
    const { error: updateError } = await supabaseClient.from("tasks").update({ status: "completed", completed_at: now, updated_at: now }).eq("id", task.id);
    if (updateError) {
      setError(updateError.message);
      void loadTasks();
      return;
    }
    setFollowUpFor(task);
    setReloadKey((key) => key + 1);
  }

  const position = siblings.findIndex((item) => item.id === project.id);
  const previous = position > 0 ? siblings[position - 1] : null;
  const next = position >= 0 && position < siblings.length - 1 ? siblings[position + 1] : null;

  const created = dayKey(project.created_at);
  const daysOpen = created != null ? Math.max(0, Math.round((today - created) / DAY_MS)) : null;
  const due = dueText(project.due_date, today);
  const stepIndex = status ? STATUS_STEPS.indexOf(status) : -1;
  const linkedCalendar = calendars.find((calendar) => calendar.id === project.social_calendar_id) ?? null;
  const linkedSeoClient = seoClients.find((client) => client.id === project.seo_client_id) ?? null;
  const linkedEmailClient = emailClients.find((client) => client.id === project.email_client_id) ?? null;
  const contactName = contact ? [contact.first_name, contact.last_name].filter(Boolean).join(" ") : "";
  const phoneDigits = contact?.phone?.replace(/\D/g, "") ?? "";
  const socials = company
    ? ([
        ["Instagram", company.social_instagram],
        ["Facebook", company.social_facebook],
        ["LinkedIn", company.social_linkedin],
        ["TikTok", company.social_tiktok],
        ["X", company.social_twitter],
      ] as const).filter(([, handle]) => Boolean(handle))
    : [];

  const timeline = activity.map((item) => ({
    id: item.id,
    at: item.at,
    title: item.kind === "note" ? "Note" : item.kind === "file" ? "File" : item.taskStatus === "completed" ? "Task completed" : "Task",
    text: item.kind === "task" ? item.title : item.body || item.title,
    meta: item.meta,
  }));

  const actionButton = "flex flex-col items-center gap-1 text-xs font-medium text-brand-olive hover:text-brand-brown";

  return (
    <div className="space-y-4">
      {/* Title row */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/projects" aria-label="Back to Projects" className="rounded-lg p-1.5 text-brand-olive hover:bg-brand-olive-tint">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M9 14 4 9l5-5" />
              <path d="M4 9h11a5 5 0 0 1 0 10h-3" />
            </svg>
          </Link>
          {company?.logo_url ? (
            <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
              <Image src={company.logo_url} alt={company.name ?? ""} fill sizes="40px" className="object-contain p-1" />
            </span>
          ) : (
            <Initials name={company?.name || project.name} className="h-10 w-10 text-sm" />
          )}
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold text-slate-900">{project.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
              <span className={`inline-flex rounded-full px-2.5 py-0.5 font-semibold ring-1 ring-inset ${projectStatusPill(project.status)}`}>{status ?? "No status"}</span>
              {types.map((item) => (
                <span key={item.value} className="inline-flex items-center gap-1.5 rounded-md bg-brand-cream px-2 py-0.5 font-medium text-brand-brown">
                  <span className={`h-2 w-2 rounded-full ${item.dot}`} />
                  {item.label}
                </span>
              ))}
              {project.is_archived && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">Archived</span>}
              {savedHint && <span className="font-medium text-green-700">Saved</span>}
            </div>
          </div>
        </div>
        <div className="flex flex-col items-end gap-3">
          {position >= 0 && siblings.length > 1 && (
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <span>
                {position + 1} of {siblings.length} {status ?? ""}
              </span>
              {previous ? (
                <Link href={`/projects/${previous.id}`} aria-label="Previous project" className="rounded p-1 text-brand-olive hover:bg-brand-olive-tint">
                  ←
                </Link>
              ) : (
                <span className="p-1 text-slate-300">←</span>
              )}
              {next ? (
                <Link href={`/projects/${next.id}`} aria-label="Next project" className="rounded p-1 text-brand-olive hover:bg-brand-olive-tint">
                  →
                </Link>
              ) : (
                <span className="p-1 text-slate-300">→</span>
              )}
            </div>
          )}
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => {
                changeView("overview");
                setQuickAddOpen(true);
              }}
              className={actionButton}
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <rect x="4" y="4" width="16" height="16" rx="3" />
                <path d="m8.5 12 2.5 2.5 4.5-5" />
              </svg>
              Task
            </button>
            <a href={contact?.email ? `mailto:${contact.email}` : undefined} className={`${actionButton} ${contact?.email ? "" : "pointer-events-none opacity-40"}`}>
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="m3 7 9 6 9-6" />
              </svg>
              Email
            </a>
            <a href={phoneDigits ? `tel:+${phoneDigits}` : undefined} className={`${actionButton} ${phoneDigits ? "" : "pointer-events-none opacity-40"}`}>
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z" />
              </svg>
              Call
            </a>
            <a
              href={phoneDigits ? `https://wa.me/${phoneDigits}` : undefined}
              target="_blank"
              rel="noopener noreferrer"
              className={`${actionButton} ${phoneDigits ? "" : "pointer-events-none opacity-40"}`}
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M3 21l1.7-5A8.5 8.5 0 1 1 8 19.4Z" />
              </svg>
              WhatsApp
            </a>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 scrollbar-hide">
        {VIEWS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => changeView(key)}
            className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${
              view === key ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {label}
            {key === "tasks" && tasks.length > 0 && <span className="ml-1 text-slate-400">{tasks.length}</span>}
          </button>
        ))}
      </div>

      {error && <div className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      {view === "tasks" && tasksTab}
      {view === "workflow" && <div className={card}>{workflowTab}</div>}
      {view === "admin" && adminTab}
      {view === "history" && (
        <div className={`${card} max-w-3xl`}>
          <h2 className="font-semibold text-slate-900">Project history</h2>
          {activityLoading ? <p className="mt-3 text-sm text-slate-500">Loading...</p> : <Timeline items={timeline} />}
        </div>
      )}

      {view === "overview" && (
        <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)_280px]">
          {/* Left: information */}
          <div className="space-y-4">
            <section className={card}>
              <h2 className="font-semibold text-slate-900">Information</h2>
              <div className="mt-4 space-y-4 text-sm">
                <label className="block">
                  <span className="text-xs text-slate-500">Project name</span>
                  <input
                    key={`name-${project.name}`}
                    defaultValue={project.name}
                    onBlur={(event) => {
                      const value = event.target.value.trim();
                      if (value && value !== project.name) void save({ name: value });
                    }}
                    className={fieldClass}
                  />
                </label>
                <label className="block">
                  <span className="text-xs text-slate-500">Status</span>
                  <select value={status ?? ""} onChange={(event) => void changeStatus(event.target.value as ProjectStatus)} className={fieldClass}>
                    {!status && <option value="">No status</option>}
                    {PROJECT_STATUSES.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>
                <div>
                  <span className="text-xs text-slate-500">Project types</span>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {PROJECT_TYPES.map((option) => {
                      const current = projectTypeList(project);
                      const on = current.includes(option.value);
                      return (
                        <button
                          key={option.value}
                          type="button"
                          aria-pressed={on}
                          onClick={() => void save({ project_types: on ? current.filter((value) => value !== option.value) : [...current, option.value] })}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-left text-xs font-medium transition-colors ${
                            on ? "border-brand-olive bg-brand-olive text-white" : "border-slate-300 bg-white text-slate-600 hover:border-slate-400"
                          }`}
                        >
                          {on ? (
                            <svg className="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
                              <path d="M20 6 9 17l-5-5" />
                            </svg>
                          ) : (
                            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${option.dot}`} />
                          )}
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="space-y-4">
                  <label className="block">
                    <span className="text-xs text-slate-500">Start date</span>
                    <input
                      type="date"
                      value={project.start_date?.slice(0, 10) ?? ""}
                      onChange={(event) => void save({ start_date: event.target.value || null })}
                      className={fieldClass}
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-slate-500">Due date</span>
                    <input
                      type="date"
                      value={project.due_date?.slice(0, 10) ?? ""}
                      onChange={(event) => void save({ due_date: event.target.value || null })}
                      className={fieldClass}
                    />
                  </label>
                </div>
                <label className="block">
                  <span className="text-xs text-slate-500">Pipeline</span>
                  <input
                    key={`pipeline-${project.pipeline}`}
                    defaultValue={project.pipeline ?? ""}
                    placeholder="e.g. Development"
                    onBlur={(event) => {
                      const value = event.target.value.trim() || null;
                      if (value !== project.pipeline) void save({ pipeline: value });
                    }}
                    className={fieldClass}
                  />
                </label>
                {isAdmin && (
                  <label className="block">
                    <span className="text-xs text-slate-500">Value (AED)</span>
                    <input
                      key={`value-${project.value}`}
                      type="number"
                      min="0"
                      defaultValue={project.value ?? ""}
                      onBlur={(event) => {
                        const value = event.target.value === "" ? null : Number(event.target.value);
                        if (value !== project.value) void save({ value });
                      }}
                      className={fieldClass}
                    />
                  </label>
                )}
                <label className="block">
                  <span className="text-xs text-slate-500">Description</span>
                  <textarea
                    key={`description-${project.description}`}
                    defaultValue={project.description ?? ""}
                    rows={4}
                    placeholder="What this project covers"
                    onBlur={(event) => {
                      const value = event.target.value.trim() || null;
                      if (value !== project.description) void save({ description: value });
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
                  />
                </label>
                <div>
                  <span className="text-xs text-slate-500">Created</span>
                  <p className="mt-1 text-slate-900">{formatDay(project.created_at) ?? "Unknown"}</p>
                </div>
              </div>
            </section>

            {(type?.hasCalendar || project.social_calendar_id) && (
              <section className={card}>
                <h2 className="font-semibold text-slate-900">Social media calendar</h2>
                {linkedCalendar ? (
                  <Link href={`/social-media/${linkedCalendar.id}`} className="mt-3 block font-medium text-brand-olive hover:underline">
                    {linkedCalendar.name}
                  </Link>
                ) : (
                  <p className="mt-3 text-sm text-slate-500">No calendar linked.</p>
                )}
                <select
                  aria-label="Linked calendar"
                  value={project.social_calendar_id ?? ""}
                  onChange={(event) => void save({ social_calendar_id: event.target.value || null })}
                  className={fieldClass}
                >
                  <option value="">No calendar</option>
                  {calendars.map((calendar) => (
                    <option key={calendar.id} value={calendar.id}>
                      {calendar.name}
                    </option>
                  ))}
                </select>
              </section>
            )}

            {(type?.hasSeoClient || project.seo_client_id) && (
              <section className={card}>
                <h2 className="font-semibold text-slate-900">SEO &amp; GEO</h2>
                {linkedSeoClient ? (
                  <Link href={`/seo/${linkedSeoClient.id}`} className="mt-3 block font-medium text-brand-olive hover:underline">
                    {linkedSeoClient.name}
                  </Link>
                ) : (
                  <p className="mt-3 text-sm text-slate-500">Not linked yet.</p>
                )}
                <select
                  aria-label="Linked SEO & GEO client"
                  value={project.seo_client_id ?? ""}
                  onChange={(event) => void save({ seo_client_id: event.target.value || null })}
                  className={fieldClass}
                >
                  <option value="">Not linked</option>
                  {seoClients.map((client) => (
                    <option key={client.id} value={client.id}>
                      {client.name}
                    </option>
                  ))}
                </select>
              </section>
            )}

            {(type?.hasEmailClient || project.email_client_id) && (
              <section className={card}>
                <h2 className="font-semibold text-slate-900">Email &amp; WhatsApp</h2>
                {linkedEmailClient ? (
                  <Link href={`/email-whatsapp/${linkedEmailClient.id}`} className="mt-3 block font-medium text-brand-olive hover:underline">
                    {linkedEmailClient.name}
                  </Link>
                ) : (
                  <p className="mt-3 text-sm text-slate-500">Not linked yet.</p>
                )}
                <select
                  aria-label="Linked Email & WhatsApp client"
                  value={project.email_client_id ?? ""}
                  onChange={(event) => void save({ email_client_id: event.target.value || null })}
                  className={fieldClass}
                >
                  <option value="">Not linked</option>
                  {emailClients.map((client) => (
                    <option key={client.id} value={client.id}>
                      {client.name}
                    </option>
                  ))}
                </select>
              </section>
            )}

            <section className={card}>
              <h2 className="font-semibold text-slate-900">Manage</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void toggleArchive()}
                  disabled={busy}
                  className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                >
                  {project.is_archived ? "Restore project" : "Archive project"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  disabled={busy}
                  className="rounded-full border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                >
                  Delete project
                </button>
              </div>
              {confirmDelete && (
                <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                  <p>
                    Delete &ldquo;{project.name}&rdquo; permanently?{project.social_calendar_id || project.seo_client_id || project.email_client_id ? " Its linked clients are removed too unless another project uses them." : ""} This can&apos;t be
                    undone.
                  </p>
                  <div className="mt-2 flex gap-2">
                    <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-800">
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteProject()}
                      disabled={busy}
                      className="rounded-full bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      {busy ? "Deleting..." : "Delete"}
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Middle: status, tasks, recent activity */}
          <div className="space-y-4">
            <section className={card}>
              <h2 className="font-semibold text-slate-900">Current status</h2>
              {status === "Cancelled" ? (
                <p className="mt-3 font-medium text-rose-700">Cancelled</p>
              ) : (
                <>
                  <div className="mt-3 flex items-center gap-3">
                    <span className="font-medium text-slate-900">
                      {stepIndex >= 0 ? `${stepIndex + 1}/${STATUS_STEPS.length} - ${status}` : "No status set"}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-1.5">
                    {STATUS_STEPS.map((step, index) => (
                      <button
                        key={step}
                        type="button"
                        onClick={() => void changeStatus(step)}
                        title={`Set to ${step}`}
                        className="group text-left"
                      >
                        <span className={`block h-2 rounded-full ${index <= stepIndex ? "bg-brand-olive" : "bg-slate-100 group-hover:bg-slate-200"}`} />
                        <span className={`mt-1 block text-xs ${index === stepIndex ? "font-semibold text-slate-900" : "text-slate-500"}`}>{step}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
              <p className="mt-3 text-xs text-slate-500">
                {daysOpen != null && (
                  <>
                    Open for <strong className="text-slate-700">{dayLabel(daysOpen)}</strong>.{" "}
                  </>
                )}
                {project.due_date ? (
                  <>
                    Due {formatDay(project.due_date)}:{" "}
                    <strong className={due.late && (status === "New" || status === "Ongoing") ? "text-rose-600" : "text-slate-700"}>{due.text}</strong>.
                  </>
                ) : (
                  "No due date set."
                )}
              </p>
              {status !== "Cancelled" && (
                <button type="button" onClick={() => void changeStatus("Cancelled")} className="mt-2 text-xs font-medium text-slate-500 hover:text-rose-600 hover:underline">
                  Mark as cancelled
                </button>
              )}
              {status === "Cancelled" && (
                <button type="button" onClick={() => void changeStatus("Ongoing")} className="mt-2 text-xs font-medium text-brand-olive hover:underline">
                  Reopen as ongoing
                </button>
              )}
            </section>

            <section className={card}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-semibold text-slate-900">Open tasks</h2>
                <button
                  type="button"
                  onClick={() => setQuickAddOpen((open) => !open)}
                  className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  {quickAddOpen ? "Cancel" : "+ Add task"}
                </button>
              </div>
              {quickAddOpen && (
                <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_9rem_10rem_auto]">
                  <input
                    value={quickName}
                    onChange={(event) => setQuickName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") void addTask();
                    }}
                    placeholder="What needs doing?"
                    autoFocus
                    className="h-9 rounded-lg border border-slate-300 px-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
                  />
                  <input
                    type="date"
                    value={quickDue}
                    onChange={(event) => setQuickDue(event.target.value)}
                    aria-label="Due date"
                    className="h-9 rounded-lg border border-slate-300 px-2 text-sm text-slate-900"
                  />
                  <select
                    value={quickAssignee}
                    onChange={(event) => setQuickAssignee(event.target.value)}
                    aria-label="Assign to"
                    className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900"
                  >
                    <option value="">Me</option>
                    {users.map((user) => (
                      <option key={user.id} value={user.id}>
                        {user.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void addTask()}
                    disabled={!quickName.trim()}
                    className="h-9 rounded-full bg-brand-brown px-4 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40"
                  >
                    Add
                  </button>
                </div>
              )}
              {tasksLoading ? (
                <p className="mt-3 text-sm text-slate-500">Loading...</p>
              ) : tasks.length === 0 ? (
                !quickAddOpen && <p className="mt-3 text-sm text-slate-500">No open tasks. Add one to plan the next step.</p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100">
                  {tasks.map((task) => {
                    const taskDue = dueText(task.activity_date, today);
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
                          <p className={`text-xs ${taskDue.late ? "font-semibold text-rose-600" : "text-slate-500"}`}>
                            {taskDue.text}
                            {task.assigned_user_name ? <span className="font-normal text-slate-500"> · {task.assigned_user_name}</span> : null}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {tasks.length > 0 && (
                <button type="button" onClick={() => changeView("tasks")} className="mt-2 text-sm font-semibold text-brand-olive hover:underline">
                  See all tasks & notes
                </button>
              )}
            </section>

            <section className={card}>
              <h2 className="font-semibold text-slate-900">Recent activity</h2>
              {activityLoading ? <p className="mt-3 text-sm text-slate-500">Loading...</p> : <Timeline items={timeline.slice(0, 6)} />}
              {timeline.length > 6 && (
                <button type="button" onClick={() => changeView("history")} className="mt-3 text-sm font-semibold text-brand-olive hover:underline">
                  See all history
                </button>
              )}
            </section>
          </div>

          {/* Right: company and contact */}
          <div className="space-y-4">
            <section className={card}>
              <h2 className="font-semibold text-slate-900">Company</h2>
              {company ? (
                <>
                  <Link href={`/companies/${company.id}`} className="mt-3 flex items-center gap-3 font-medium text-slate-900 hover:text-brand-olive hover:underline">
                    {company.logo_url ? (
                      <span className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white">
                        <Image src={company.logo_url} alt="" fill sizes="36px" className="object-contain p-1" />
                      </span>
                    ) : (
                      <Initials name={company.name || "?"} className="h-9 w-9 text-xs" />
                    )}
                    <span className="min-w-0 truncate">{company.name ?? "Unnamed company"}</span>
                  </Link>
                  {socials.length > 0 && (
                    <ul className="mt-3 space-y-1 text-sm">
                      {socials.map(([label, handle]) => (
                        <li key={label} className="flex justify-between gap-2">
                          <span className="text-slate-500">{label}</span>
                          <span className="truncate text-slate-800">{handle}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <p className="mt-3 text-sm text-slate-500">No company linked.</p>
              )}
            </section>
            <section className={card}>
              <h2 className="font-semibold text-slate-900">Contact</h2>
              {contact ? (
                <div className="mt-3 space-y-1 text-sm">
                  <Link href={`/contacts?edit=${contact.id}`} className="block font-medium text-slate-900 hover:text-brand-olive hover:underline" title="Open to edit">
                    {contactName || "Unnamed contact"}
                  </Link>
                  {contact.job_title && <p className="text-slate-500">{contact.job_title}</p>}
                  {contact.email && (
                    <a href={`mailto:${contact.email}`} className="block truncate text-slate-600 hover:text-brand-olive hover:underline">
                      {contact.email}
                    </a>
                  )}
                  {contact.phone && (
                    <a href={`tel:${contact.phone}`} className="block text-slate-600 hover:text-brand-olive hover:underline">
                      {contact.phone}
                    </a>
                  )}
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500">No contact for this company yet.</p>
              )}
            </section>
          </div>
        </div>
      )}

      {selectedTaskId && (
        <TaskPanel
          taskId={selectedTaskId}
          onClose={() => {
            setSelectedTaskId(null);
            void loadTasks();
            setReloadKey((key) => key + 1);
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
            void loadTasks();
            setReloadKey((key) => key + 1);
          }}
        />
      )}
    </div>
  );
}
