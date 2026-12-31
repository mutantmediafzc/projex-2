"use client";

import { CLIENT_TEAM_MAP } from "@/lib/projectTeam";
import ContactDrawer from "@/components/ContactDrawer";
import { formatTaskDateTime } from "@/lib/taskDates";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import { companyContactsFilter } from "@/lib/contactCompanies";
import { PROJECT_STATUSES, normaliseProjectStatus, projectStatusPill, type ProjectStatus } from "@/lib/projectStatus";
import { PROJECT_TYPES, projectTypeList, projectTypeMeta } from "@/lib/projectTypes";
import TaskPanel from "@/components/TaskPanel";
import Breadcrumbs from "@/components/Breadcrumbs";
import UserAvatar, { useUserAvatars } from "@/components/UserAvatar";
import FollowUpTaskForm from "@/components/FollowUpTaskForm";
import CreateTaskDrawer from "@/components/CreateTaskDrawer";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import CreateDocumentDrawer from "@/components/documents/CreateDocumentDrawer";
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
  website?: string | null;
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
  mobile?: string | null;
  job_title: string | null;
};

export type WorkspaceView = "overview" | "tasks" | "history";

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

type DocContact = { id: string; first_name: string | null; last_name: string | null; job_title: string | null; is_primary?: boolean | null };

type DoneTask = { id: string; name: string; completed_at: string | null; updated_at: string | null; assigned_user_id: string | null; assigned_user_name: string | null };

type Calendar = { id: string; name: string };

/** Calendars show the same name as their own page: the calendar's title, else the company name. */
const CALENDAR_SELECT = "id, name, calendar_name, company:companies(name)";
function calendarNames(rows: unknown): Calendar[] {
  return ((rows ?? []) as Record<string, unknown>[]).map((row) => {
    const company = (Array.isArray(row.company) ? row.company[0] : row.company) as { name?: string } | null;
    return { id: row.id as string, name: (row.calendar_name as string | null)?.trim() || company?.name || (row.name as string) };
  });
}

const VIEWS: { key: WorkspaceView; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "tasks", label: "Tasks" },
  { key: "history", label: "History" },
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
};

export default function ProjectWorkspace({ project: initialProject, company, contact, initialView }: Props) {
  const router = useRouter();
  const [project, setProject] = useState(initialProject);
  const [doneTasks, setDoneTasks] = useState<DoneTask[]>([]);
  const doneCount = doneTasks.length;
  const [view, setView] = useState<WorkspaceView>(initialView);
  const [error, setError] = useState<string | null>(null);
  const [savedHint, setSavedHint] = useState(false);

  const [tasks, setTasks] = useState<OpenTask[]>([]);
  const [tasksLoading, setTasksLoading] = useState(true);
  const [users, setUsers] = useState<{ id: string; name: string }[]>([]);
  const [calendars, setCalendars] = useState<Calendar[]>([]);
  // "Create a Project Completion Agreement?" after the project becomes Completed, then the document form.
  const [completionPrompt, setCompletionPrompt] = useState(false);
  const [completionDoc, setCompletionDoc] = useState<{ projects: { id: string; name: string }[]; contacts: DocContact[] } | null>(null);
  const lastStatus = useRef<string | null>(initialProject.status);
  // Which linked calendar's dropdown is open (shown only after the pencil is clicked).
  const { role } = useUserRole();
  const isAdmin = role === "admin";
  const [campaigns, setCampaigns] = useState<{ id: string; name: string; is_active: boolean }[]>([]);
  useEffect(() => {
    if (!projectTypeList(initialProject).includes("performance_marketing")) return;
    let alive = true;
    void supabaseClient
      .from("marketing_campaigns")
      .select("id, name, is_active, start_date")
      .eq("project_id", initialProject.id)
      .order("start_date", { ascending: false, nullsFirst: false })
      .then(({ data }) => {
        if (alive) setCampaigns(((data ?? []) as { id: string; name: string; is_active: boolean }[]).sort((a, b) => Number(b.is_active) - Number(a.is_active)));
      });
    return () => {
      alive = false;
    };
  }, [initialProject]);
  const avatars = useUserAvatars();
  const [editingLink, setEditingLink] = useState<"social_calendar_id" | "seo_client_id" | "email_client_id" | null>(null);
  const [seoClients, setSeoClients] = useState<Calendar[]>([]);
  const [emailClients, setEmailClients] = useState<Calendar[]>([]);
  const [siblings, setSiblings] = useState<{ id: string }[]>([]);
  const [reloadKey, setReloadKey] = useState(0);

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [editContactOpen, setEditContactOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [followUpFor, setFollowUpFor] = useState<OpenTask | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const today = useMemo(() => startOfToday(), []);
  const status = normaliseProjectStatus(project.status);
  const types = projectTypeList(project).map((value) => projectTypeMeta(value)).filter(Boolean) as NonNullable<ReturnType<typeof projectTypeMeta>>[];
  const { items: activity, loading: activityLoading } = useProjectActivityFeed(project.id, { reloadKey });

  const loadTasks = useCallback(async () => {
    const [openRes, doneRes, statusRes] = await Promise.all([
      supabaseClient
        .from("tasks")
        .select("id, name, status, priority, type, source, activity_date, assigned_user_id, assigned_user_name, project_id, lead_submission_id")
        .eq("project_id", project.id)
        .neq("status", "completed")
        .in("source", ["operations", "admin"])
        .order("activity_date", { ascending: true, nullsFirst: false }),
      supabaseClient
        .from("tasks")
        .select("id, name, completed_at, updated_at, assigned_user_id, assigned_user_name")
        .eq("project_id", project.id)
        .eq("status", "completed")
        .in("source", ["operations", "admin"])
        .order("completed_at", { ascending: false, nullsFirst: false }),
      // Tasks set the project's status (see 20261220_project_status_from_tasks.sql), so pick up any change.
      supabaseClient.from("projects").select("status").eq("id", project.id).maybeSingle(),
    ]);
    setTasks((openRes.data ?? []) as OpenTask[]);
    setDoneTasks((doneRes.data ?? []) as DoneTask[]);
    const latest = (statusRes.data?.status as string | null | undefined) ?? undefined;
    if (latest !== undefined) setProject((current) => (current.status === latest ? current : { ...current, status: latest }));
    setTasksLoading(false);
  }, [project.id]);

  useEffect(() => {
    let active = true;
    void loadTasks();
    Promise.all([
      supabaseClient.from("users").select("id, full_name, email").or("is_active.is.null,is_active.eq.true").order("full_name"),
      project.company_id
        ? supabaseClient.from("social_projects").select(CALENDAR_SELECT).eq("company_id", project.company_id).eq("service", "social").order("name")
        : Promise.resolve({ data: [] as Calendar[] }),
      supabaseClient.from("projects").select("id, status, created_at, is_archived").eq("is_archived", project.is_archived).order("created_at", { ascending: false }),
      project.company_id
        ? supabaseClient.from("social_projects").select(CALENDAR_SELECT).eq("company_id", project.company_id).eq("service", "seo").order("name")
        : Promise.resolve({ data: [] as Calendar[] }),
      project.company_id
        ? supabaseClient.from("social_projects").select(CALENDAR_SELECT).eq("company_id", project.company_id).eq("service", "email").order("name")
        : Promise.resolve({ data: [] as Calendar[] }),
    ]).then(([usersRes, calendarsRes, siblingsRes, seoRes, emailRes]) => {
      if (!active) return;
      setUsers((usersRes.data ?? []).map((row) => ({ id: row.id as string, name: (row.full_name as string | null) || (row.email as string) })));
      setCalendars(calendarNames(calendarsRes.data));
      setSeoClients(calendarNames(seoRes.data));
      setEmailClients(calendarNames(emailRes.data));
      const mine = normaliseProjectStatus(project.status);
      setSiblings(((siblingsRes.data ?? []) as { id: string; status: string | null }[]).filter((row) => normaliseProjectStatus(row.status) === mine));
    });
    return () => {
      active = false;
    };
    // Siblings follow the status the page opened with, so prev/next stays stable while editing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, project.company_id, loadTasks]);

  // Ask once each time the project moves to Completed (by hand or when its last task is done).
  useEffect(() => {
    const previous = lastStatus.current;
    lastStatus.current = project.status;
     
    if (project.status === "Completed" && previous !== "Completed") setCompletionPrompt(true);
  }, [project.status]);

  async function openCompletionDocument() {
    setCompletionPrompt(false);
    if (!project.company_id) {
      setError("Link this project to a company to create a Project Completion Agreement.");
      return;
    }
    const [projectsRes, contactsRes] = await Promise.all([
      supabaseClient.from("projects").select("id, name").eq("company_id", project.company_id).order("name"),
      supabaseClient.from("contacts").select("id, first_name, last_name, job_title, is_primary").or(await companyContactsFilter(supabaseClient, project.company_id)),
    ]);
    setCompletionDoc({ projects: (projectsRes.data ?? []) as { id: string; name: string }[], contacts: (contactsRes.data ?? []) as DocContact[] });
  }

  function changeView(next: WorkspaceView) {
    setView(next);
    const url = next === "overview" ? `/projects/${project.id}` : `/projects/${project.id}?view=${next}`;
    window.history.replaceState(window.history.state, "", url);
  }

  /** The Open tasks card (Overview and the Tasks tab). */
  function openTasksCard(withLink: boolean) {
    return (
            <section className={card}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-semibold text-slate-900">Open tasks</h2>
                <button
                  type="button"
                  onClick={() => setQuickAddOpen(true)}
                  className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  + Add task
                </button>
              </div>
              {tasksLoading ? (
                <p className="mt-3 text-sm text-slate-500">Loading...</p>
              ) : tasks.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">No open tasks. Add one to plan the next step.</p>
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
                            {task.assigned_user_name ? (
                              <span className="font-normal text-slate-500">
                                {" · "}
                                <UserAvatar name={task.assigned_user_name} url={task.assigned_user_id ? avatars[task.assigned_user_id] : null} size="mr-1 h-4 w-4 text-[8px]" />
                                {task.assigned_user_name}
                              </span>
                            ) : null}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {withLink && tasks.length + doneCount > 0 && (
                <button type="button" onClick={() => changeView("tasks")} className="mt-2 text-sm font-semibold text-brand-olive hover:underline">
                  See all tasks
                </button>
              )}
            </section>
    );
  }

  /** Completed tasks, newest first, in the same style as Open tasks. */
  function completedTasksCard() {
    return (
      <section className={card}>
        <h2 className="font-semibold text-slate-900">Completed tasks {tasksLoading ? "" : `(${doneTasks.length})`}</h2>
        {tasksLoading ? (
          <p className="mt-3 text-sm text-slate-500">Loading...</p>
        ) : doneTasks.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No completed tasks yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {doneTasks.map((task) => {
              const done = task.completed_at ?? task.updated_at;
              return (
                <li key={task.id} className="flex items-center gap-3 py-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-olive text-white" aria-hidden>
                    <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                      <path d="m5 12 5 5L20 7" />
                    </svg>
                  </span>
                  <button type="button" onClick={() => setSelectedTaskId(task.id)} className="min-w-0 flex-1 text-left">
                    <p className="truncate text-sm font-medium text-slate-500 line-through decoration-slate-300 hover:text-slate-900 hover:underline">{task.name}</p>
                    <p className="text-xs text-slate-500">
                      {done ? `Done ${formatDay(done)}` : "Done"}
                      {task.assigned_user_name ? (
                        <>
                          {" · "}
                          <UserAvatar name={task.assigned_user_name} url={task.assigned_user_id ? avatars[task.assigned_user_id] : null} size="mr-1 h-4 w-4 text-[8px]" />
                          {task.assigned_user_name}
                        </>
                      ) : null}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    );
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

  /** A newly linked client takes this project's team, so approvals, notifications and calendar access match the Team page. */
  async function copyTeamTo(field: "social_calendar_id" | "seo_client_id" | "email_client_id", clientId: string) {
    const service = field === "social_calendar_id" ? "social" : field === "seo_client_id" ? "seo" : "email";
    const { data } = await supabaseClient.from("projects").select("team").eq("id", project.id).maybeSingle();
    const team = ((data?.team as Record<string, string[] | undefined> | null) ?? {});
    const updates: Record<string, string[] | null> = {};
    Object.entries(CLIENT_TEAM_MAP[service]).forEach(([column, role]) => {
      if (role && team[role] !== undefined) updates[column] = team[role]?.length ? team[role]! : null;
    });
    if (!Object.keys(updates).length) return;
    const { error: syncError } = await supabaseClient.from("social_projects").update(updates).eq("id", clientId);
    if (syncError) setError(`Linked, but the team could not be copied onto it: ${syncError.message}`);
  }

  async function changeStatus(next: ProjectStatus) {
    if (next === status) return;
    const ok = await save({ status: next });
    const linked = [project.social_calendar_id, project.seo_client_id, project.email_client_id].filter(Boolean) as string[];
    if (ok && linked.length) {
      // Keep the linked Social Media and SEO & GEO clients in step: completed and cancelled projects close them,
      // a paused project pauses them, anything else keeps them active.
      await supabaseClient
        .from("social_projects")
        .update({ status: next === "Cancelled" || next === "Completed" ? "completed" : next === "Paused" ? "paused" : "active" })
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
  const totalTasks = tasks.length + doneCount;
  const progress = totalTasks ? Math.round((doneCount / totalTasks) * 100) : 0;
  const stepIndex = status ? STATUS_STEPS.indexOf(status) : -1;
  const linkedCalendar = calendars.find((calendar) => calendar.id === project.social_calendar_id) ?? null;
  const linkedSeoClient = seoClients.find((client) => client.id === project.seo_client_id) ?? null;
  const linkedEmailClient = emailClients.find((client) => client.id === project.email_client_id) ?? null;
  const contactName = contact ? [contact.first_name, contact.last_name].filter(Boolean).join(" ") : "";
  const contactNumber = contact?.mobile || contact?.phone || "";
  const phoneDigits = contactNumber.replace(/\D/g, "");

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
      <Breadcrumbs items={[{ label: "Projects", href: "/projects" }, { label: project.name }]} />
      {/* Title row */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          {company?.logo_url ? (
            <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] bg-white">
              <Image src={company.logo_url} alt={company.name ?? ""} fill sizes="40px" className="object-cover" />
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

      {view === "tasks" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4">{openTasksCard(false)}</div>
          <div className="space-y-4">{completedTasksCard()}</div>
        </div>
      )}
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
                <label className="block">
                  <span className="text-xs text-slate-500">Project type</span>
                  {(() => {
                    const current = projectTypeList(project)[0] ?? "";
                    const dot = PROJECT_TYPES.find((option) => option.value === current)?.dot ?? "bg-slate-300";
                    return (
                      <div className="relative mt-1">
                        <span className={`pointer-events-none absolute left-3 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full ${dot}`} />
                        <select
                          value={current}
                          onChange={(event) => {
                            // One type per project: picking a type replaces the current one.
                            const value = event.target.value;
                            if (value && value !== current) void save({ project_types: [value], project_type: value });
                          }}
                          className={fieldClass.replace("mt-1 ", "").replace("px-2", "pl-7 pr-2")}
                        >
                          {!current && <option value="">Choose a type</option>}
                          {PROJECT_TYPES.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })()}
                </label>
                <div>
                  <span className="text-xs text-slate-500">Created</span>
                  <p className="mt-1 text-slate-900">{formatDay(project.created_at) ?? "Unknown"}</p>
                </div>
              </div>
            </section>

            {isAdmin && (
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
            )}
          </div>

          {/* Middle: status, tasks, recent activity */}
          <div className="space-y-4">
            <section className={card}>
              <h2 className="font-semibold text-slate-900">Current status</h2>
              {status === "Cancelled" ? (
                <p className="mt-3 font-medium text-rose-700">Cancelled</p>
              ) : status === "Paused" ? (
                <p className="mt-3 font-medium text-zinc-700">Paused</p>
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
                {tasksLoading ? null : totalTasks ? (
                  <>
                    <strong className="text-slate-700">
                      {doneCount} of {totalTasks} {totalTasks === 1 ? "task" : "tasks"} done
                    </strong>{" "}
                    ({progress}%).
                  </>
                ) : (
                  "No tasks yet. Add tasks to track progress."
                )}
              </p>
              {totalTasks > 0 && (
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Task progress">
                  <div className="h-full rounded-full bg-brand-olive" style={{ width: `${progress}%` }} />
                </div>
              )}
              <p className="mt-2 text-[11px] text-slate-500">The status follows the tasks: it moves to Ongoing once a task is done, and to Completed when every task is done.</p>
              {status !== "Cancelled" && (
                <div className="mt-2 flex flex-wrap gap-x-4">
                  {status === "Paused" ? (
                    <button type="button" onClick={() => void changeStatus("Ongoing")} className="text-xs font-medium text-brand-olive hover:underline">
                      Resume as ongoing
                    </button>
                  ) : (
                    status !== "Completed" && (
                      <button type="button" onClick={() => void changeStatus("Paused")} className="text-xs font-medium text-slate-500 hover:text-slate-800 hover:underline">
                        Pause project
                      </button>
                    )
                  )}
                  <button type="button" onClick={() => void changeStatus("Cancelled")} className="text-xs font-medium text-slate-500 hover:text-rose-600 hover:underline">
                    Mark as cancelled
                  </button>
                </div>
              )}
              {status === "Cancelled" && (
                <button type="button" onClick={() => void changeStatus("Ongoing")} className="mt-2 text-xs font-medium text-brand-olive hover:underline">
                  Reopen as ongoing
                </button>
              )}
            </section>

            {openTasksCard(true)}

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
                      <span className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] bg-white">
                        <Image src={company.logo_url} alt="" fill sizes="36px" className="object-cover" />
                      </span>
                    ) : (
                      <Initials name={company.name || "?"} className="h-9 w-9 text-xs" />
                    )}
                    <span className="min-w-0 truncate">{company.name ?? "Unnamed company"}</span>
                  </Link>
                  {company.website && (
                    <a
                      href={/^https?:\/\//i.test(company.website) ? company.website : `https://${company.website}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 block truncate text-sm text-slate-600 hover:text-brand-olive hover:underline"
                    >
                      {company.website.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "")}
                    </a>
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
                  <button type="button" onClick={() => setEditContactOpen(true)} className="block text-left font-medium text-slate-900 hover:text-brand-olive hover:underline" title="Edit contact">
                    {contactName || "Unnamed contact"}
                  </button>
                  {contact.job_title && <p className="text-slate-500">{contact.job_title}</p>}
                  {contact.email && (
                    <a href={`mailto:${contact.email}`} className="block truncate text-slate-600 hover:text-brand-olive hover:underline">
                      {contact.email}
                    </a>
                  )}
                  {[contact.mobile, contact.phone]
                    .filter((value, index, list): value is string => !!value && list.indexOf(value) === index)
                    .map((value) => (
                      <a key={value} href={`tel:${value.replace(/[^\d+]/g, "")}`} className="block text-slate-600 hover:text-brand-olive hover:underline">
                        {value}
                      </a>
                    ))}
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500">No contact for this company yet.</p>
              )}
            </section>

            {/* The calendar for this project's type. The link is changed with the pencil. */}
            {projectTypeList(project).map((projectType) => {
              const linkable =
                projectType === "social_media_seo"
                  ? { title: "Social Media Calendar", field: "social_calendar_id" as const, linked: linkedCalendar, options: calendars, path: "/social-media" }
                  : projectType === "seo_aeo"
                    ? { title: "SEO & GEO Calendar", field: "seo_client_id" as const, linked: linkedSeoClient, options: seoClients, path: "/seo" }
                    : projectType === "email_whatsapp"
                      ? { title: "Email & WhatsApp Calendar", field: "email_client_id" as const, linked: linkedEmailClient, options: emailClients, path: "/email-whatsapp" }
                      : null;
              if (linkable) {
                const editing = editingLink === linkable.field;
                return (
                  <section key={projectType} className={card}>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-semibold text-slate-900">{linkable.title}</h2>
                      {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setEditingLink(editing ? null : linkable.field)}
                        aria-label={editing ? "Done" : `Change the linked ${linkable.title}`}
                        title={editing ? "Done" : "Change"}
                        className={`rounded-lg p-1.5 ${editing ? "bg-brand-olive-tint text-brand-brown" : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"}`}
                      >
                        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          <path d="M12 20h9" />
                          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                        </svg>
                      </button>
                      )}
                    </div>
                    {linkable.linked ? (
                      <Link href={`${linkable.path}/${linkable.linked.id}`} className="mt-3 block font-medium text-brand-olive hover:underline">
                        {linkable.linked.name}
                      </Link>
                    ) : (
                      <p className="mt-3 text-sm text-slate-500">No calendar linked.</p>
                    )}
                    {editing && isAdmin && (
                      <select
                        aria-label={`Linked ${linkable.title}`}
                        value={project[linkable.field] ?? ""}
                        onChange={(event) => {
                          const id = event.target.value || null;
                          void save({ [linkable.field]: id }).then((ok) => {
                            if (ok && id) void copyTeamTo(linkable.field, id);
                          });
                          setEditingLink(null);
                        }}
                        className={fieldClass}
                      >
                        <option value="">No calendar</option>
                        {linkable.options.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </section>
                );
              }
              if (projectType === "performance_marketing") {
                return (
                  <section key={projectType} className={card}>
                    <h2 className="font-semibold text-slate-900">Performance Marketing</h2>
                    {campaigns.length ? (
                      <ul className="mt-3 space-y-1.5 text-sm">
                        {campaigns.map((campaign) => (
                          <li key={campaign.id} className="flex items-center gap-2">
                            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${campaign.is_active ? "bg-emerald-500" : "bg-slate-300"}`} title={campaign.is_active ? "Running" : "Ended"} />
                            <span className={`truncate ${campaign.is_active ? "text-slate-800" : "text-slate-400"}`}>{campaign.name}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-3 text-sm text-slate-500">No campaigns yet.</p>
                    )}
                    <Link href={`/performance-marketing/${project.id}`} className="mt-3 block text-sm font-semibold text-brand-olive hover:underline">
                      Campaigns and creative assets →
                    </Link>
                  </section>
                );
              }
              if (projectType === "brand_development" && project.company_id) {
                return (
                  <section key={projectType} className={card}>
                    <h2 className="font-semibold text-slate-900">Branding Calendar</h2>
                    <Link href={`/creatives/${project.company_id}`} className="mt-3 block font-medium text-brand-olive hover:underline">
                      Creative calendar
                    </Link>
                  </section>
                );
              }
              return null;
            })}
          </div>
        </div>
      )}

      {completionPrompt && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 p-4" role="dialog" aria-modal="true" aria-labelledby="completion-title">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-green-50 text-green-700">
              <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="m5 12 5 5L20 7" />
              </svg>
            </div>
            <h3 id="completion-title" className="text-lg font-semibold text-slate-900">
              Project completed
            </h3>
            <p className="mt-2 text-sm text-slate-600">Would you like to create a Project Completion Agreement?</p>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setCompletionPrompt(false)}
                className="flex-1 rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50"
              >
                Later
              </button>
              <button
                type="button"
                onClick={() => void openCompletionDocument()}
                className="flex-1 rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
              >
                Yes
              </button>
            </div>
          </div>
        </div>
      )}

      {completionDoc && project.company_id && (
        <CreateDocumentDrawer
          companyId={project.company_id}
          projects={completionDoc.projects}
          contacts={completionDoc.contacts}
          initialType="completion"
          initialProjectIds={[project.id]}
          onClose={() => setCompletionDoc(null)}
          onCreated={() => undefined}
        />
      )}

      {editContactOpen && contact && (
        <ContactDrawer contactId={contact.id} onClose={() => setEditContactOpen(false)} onSaved={() => { setEditContactOpen(false); router.refresh(); }} onDeleted={() => router.refresh()} />
      )}

      {quickAddOpen && (
        <CreateTaskDrawer
          companyId={project.company_id}
          projectId={project.id}
          users={users}
          onClose={() => setQuickAddOpen(false)}
          onCreated={() => {
            setQuickAddOpen(false);
            void loadTasks();
            setReloadKey((key) => key + 1);
          }}
        />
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
