"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import { projectTypeList, projectTypeMeta } from "@/lib/projectTypes";
import { normaliseProjectStatus, projectStatusPill } from "@/lib/projectStatus";
import CreateTaskDrawer from "@/components/CreateTaskDrawer";
import TaskPanel from "@/components/TaskPanel";
import UserAvatar, { useUserAvatars } from "@/components/UserAvatar";
import Breadcrumbs from "@/components/Breadcrumbs";
import EditableCalendarName from "@/components/EditableCalendarName";
import ProjectTeam from "@/components/team/ProjectTeam";
import ClientAccess from "@/app/social-media/[id]/ClientAccess";

type TaskStatus = "not_started" | "in_progress" | "completed";

type Task = {
  id: string;
  name: string;
  content: string | null;
  status: TaskStatus;
  priority: string | null;
  activity_date: string | null;
  created_at: string;
  completed_at: string | null;
  assigned_user_id: string | null;
  assigned_user_name: string | null;
};

type Project = {
  id: string;
  name: string;
  calendar_name: string | null;
  status: string | null;
  types: string[];
  company: { id: string; name: string } | null;
  links: { social: string | null; seo: string | null; email: string | null };
};

const STATUS_OPTIONS: { value: TaskStatus; label: string; pill: string }[] = [
  {
    value: "not_started",
    label: "New",
    pill: "bg-slate-100 text-slate-700 ring-slate-200",
  },
  {
    value: "in_progress",
    label: "Ongoing",
    pill: "bg-amber-50 text-amber-700 ring-amber-200",
  },
  {
    value: "completed",
    label: "Completed",
    pill: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  },
];

function statusMeta(value: string) {
  return (
    STATUS_OPTIONS.find((option) => option.value === value) ?? STATUS_OPTIONS[0]
  );
}

function formatDate(value: string | null) {
  if (!value) return "No date";
  return new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Oldest task date first: the due date, or the day it was added when there is none. */
function taskDate(task: Task) {
  return task.activity_date ?? task.created_at;
}

type Props = {
  projectId: string;
  /** The list this page was opened from. */
  backHref: string;
  backLabel: string;
  /** Show the Team and Share Project Timeline tabs (Web & App Development). */
  withTeamAndShare?: boolean;
  /** Title is the calendar name (default: company name), editable in place.
   *  Web & App Development; other lists keep the project name. */
  editableTitle?: boolean;
};

type View = "tasks" | "team" | "share";

const VIEWS: { key: View; label: string; icon: string[] }[] = [
  {
    key: "tasks",
    label: "Tasks",
    icon: [
      "M9 11l3 3L22 4",
      "M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11",
    ],
  },
  {
    key: "team",
    label: "Team",
    icon: [
      "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2",
      "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
      "M23 21v-2a4 4 0 0 0-3-3.87",
      "M16 3.13a4 4 0 0 1 0 7.75",
    ],
  },
  {
    key: "share",
    label: "Share Project Timeline",
    icon: [
      "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71",
      "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71",
    ],
  },
];

/** One project's full task list, completed tasks included (Web & App Development, Branding). */
export default function ProjectTaskTable({
  projectId,
  backHref,
  backLabel,
  withTeamAndShare = false,
  editableTitle = false,
}: Props) {
  const [view, setView] = useState<View>("tasks");
  const avatars = useUserAvatars();
  const [project, setProject] = useState<Project | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [users, setUsers] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | TaskStatus>("all");

  const loadTasks = useCallback(async () => {
    const { data, error: tasksError } = await supabaseClient
      .from("tasks")
      .select(
        "id, name, content, status, priority, activity_date, created_at, completed_at, assigned_user_id, assigned_user_name",
      )
      .eq("project_id", projectId)
      .in("source", ["operations", "admin"]);
    if (tasksError) setError(tasksError.message);
    setTasks((data ?? []) as Task[]);
  }, [projectId]);

  useEffect(() => {
    let alive = true;
    async function load() {
      const [projectRes, usersRes] = await Promise.all([
        supabaseClient
          .from("projects")
          .select(
            "id, name, calendar_name, status, project_type, project_types, social_calendar_id, seo_client_id, email_client_id, company:companies(id, name)",
          )
          .eq("id", projectId)
          .maybeSingle(),
        supabaseClient
          .from("users")
          .select("id, full_name, email")
          .or("is_active.is.null,is_active.eq.true")
          .order("full_name"),
        loadTasks(),
      ]);
      if (!alive) return;
      if (projectRes.error) setError(projectRes.error.message);
      const row = projectRes.data as Record<string, unknown> | null;
      if (row) {
        setProject({
          id: row.id as string,
          name: row.name as string,
          calendar_name: (row.calendar_name as string | null) ?? null,
          status: (row.status as string | null) ?? null,
          types: projectTypeList(
            row as {
              project_types?: string[] | null;
              project_type?: string | null;
            },
          ),
          company:
            ((Array.isArray(row.company)
              ? row.company[0]
              : row.company) as Project["company"]) ?? null,
          links: {
            social: (row.social_calendar_id as string | null) ?? null,
            seo: (row.seo_client_id as string | null) ?? null,
            email: (row.email_client_id as string | null) ?? null,
          },
        });
      }
      setUsers(
        (
          (usersRes.data ?? []) as {
            id: string;
            full_name: string | null;
            email: string;
          }[]
        ).map((user) => ({ id: user.id, name: user.full_name || user.email })),
      );
      setLoading(false);
    }
    void load();
    return () => {
      alive = false;
    };
  }, [projectId, loadTasks]);

  const sorted = useMemo(
    () =>
      [...tasks].sort(
        (a, b) =>
          taskDate(a).localeCompare(taskDate(b)) ||
          a.created_at.localeCompare(b.created_at),
      ),
    [tasks],
  );
  const visible =
    filter === "all" ? sorted : sorted.filter((task) => task.status === filter);
  const counts = useMemo(() => {
    const result: Record<TaskStatus, number> = {
      not_started: 0,
      in_progress: 0,
      completed: 0,
    };
    tasks.forEach((task) => {
      result[task.status] = (result[task.status] ?? 0) + 1;
    });
    return result;
  }, [tasks]);
  const progress = tasks.length
    ? Math.round((counts.completed / tasks.length) * 100)
    : null;
  const today = new Date().toISOString().slice(0, 10);

  async function changeStatus(task: Task, status: TaskStatus) {
    if (status === task.status) return;
    setSavingId(task.id);
    const now = new Date().toISOString();
    const patch = {
      status,
      updated_at: now,
      completed_at: status === "completed" ? now : null,
    };
    const { error: updateError } = await supabaseClient
      .from("tasks")
      .update(patch)
      .eq("id", task.id);
    setSavingId(null);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setTasks((current) =>
      current.map((item) =>
        item.id === task.id ? { ...item, ...patch } : item,
      ),
    );
    // The project's own status follows its tasks (database trigger), so refresh it.
    const { data } = await supabaseClient
      .from("projects")
      .select("status")
      .eq("id", projectId)
      .maybeSingle();
    if (data)
      setProject((current) =>
        current
          ? { ...current, status: (data.status as string | null) ?? null }
          : current,
      );
  }

  const th =
    "whitespace-nowrap border-b border-slate-200 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-900";
  const td = "border-b border-slate-100 px-4 py-3 align-top";
  const typeLabel = project?.types
    .map((type) => projectTypeMeta(type)?.label ?? type)
    .join(", ");

  // Web & App Development shows the calendar name (default: company name).
  const title = project
    ? editableTitle
      ? project.calendar_name?.trim() || project.company?.name || project.name
      : project.name
    : undefined;

  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: backLabel, href: backHref }, { label: title ?? (loading ? "Loading…" : "Project not found") }]} />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {editableTitle && project ? (
            <EditableCalendarName
              table="projects"
              id={project.id}
              value={project.calendar_name}
              fallback={project.company?.name || project.name}
              onSaved={(v) => setProject({ ...project, calendar_name: v })}
            />
          ) : (
            <h1 className="text-2xl font-semibold text-slate-900">
              {loading ? "Loading…" : (title ?? "Project not found")}
            </h1>
          )}
          {project && (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
              {project.company && (
                <Link
                  href={`/companies/${project.company.id}`}
                  className="font-medium text-slate-700 hover:text-brand-olive hover:underline"
                >
                  {project.company.name}
                </Link>
              )}
              {typeLabel && <span>· {typeLabel}</span>}
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${projectStatusPill(project.status)}`}
              >
                {normaliseProjectStatus(project.status) ?? "No status"}
              </span>
              <Link
                href={`/projects/${project.id}`}
                className="font-semibold text-brand-olive hover:underline"
              >
                Open project page →
              </Link>
            </div>
          )}
        </div>
        {view === "tasks" && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            disabled={!project}
            className="rounded-lg bg-brand-olive px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            + Add task
          </button>
        )}
      </div>

      {withTeamAndShare && (
        <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 scrollbar-hide">
          {VIEWS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setView(item.key)}
              className={`-mb-px flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${
                view === item.key
                  ? "border-brand-olive text-brand-olive"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                {item.icon.map((d) => (
                  <path key={d} d={d} />
                ))}
              </svg>
              {item.label}
            </button>
          ))}
        </div>
      )}

      {error && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      )}

      {view === "team" && project && (
        <ProjectTeam
          projectId={project.id}
          projectTypes={project.types}
          links={project.links}
        />
      )}

      {view === "share" && project && (
        <ClientAccess
          projectId={project.id}
          projectName={project.company?.name ?? project.name}
          viewPath="/timeline"
          table="project_share_links"
          heading="Share project timeline"
          description={`Create a link ${project.company?.name ?? "the client"} can open without logging in. They see this project's tasks as a timeline: each step, its date and whether it is done. Notes and who is working on each task stay internal. Links stay open until you revoke them.`}
        />
      )}

      {view === "tasks" && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200">
            <div className="flex gap-1 overflow-x-auto overflow-y-hidden scrollbar-hide">
              {(
                [{ value: "all", label: "All" }, ...STATUS_OPTIONS] as {
                  value: "all" | TaskStatus;
                  label: string;
                }[]
              ).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setFilter(option.value)}
                  className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${filter === option.value ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"}`}
                >
                  {option.label}{" "}
                  <span className="text-slate-400">
                    {loading
                      ? ""
                      : option.value === "all"
                        ? tasks.length
                        : counts[option.value]}
                  </span>
                </button>
              ))}
            </div>
            {progress != null && (
              <div className="mb-2 flex items-center gap-2 text-xs text-slate-600">
                <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-brand-olive"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                {counts.completed} of {tasks.length} done
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-0 text-sm">
                <thead>
                  <tr>
                    <th className={`${th} min-w-[220px]`}>Task</th>
                    <th className={th}>Assigned to</th>
                    <th className={`${th} min-w-[260px]`}>Notes</th>
                    <th className={th}>Due date</th>
                    <th className={th}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    Array.from({ length: 5 }).map((_, index) => (
                      <tr key={index}>
                        <td
                          colSpan={5}
                          className="border-b border-slate-100 px-4 py-3"
                        >
                          <div className="h-4 w-1/2 animate-pulse rounded bg-slate-100" />
                        </td>
                      </tr>
                    ))
                  ) : visible.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-12 text-center text-sm text-slate-500"
                      >
                        {tasks.length
                          ? "No tasks with this status."
                          : "No tasks yet. Use Add task to plan the work."}
                      </td>
                    </tr>
                  ) : (
                    visible.map((task) => {
                      const done = task.status === "completed";
                      const overdue =
                        !done &&
                        !!task.activity_date &&
                        task.activity_date.slice(0, 10) < today;
                      const meta = statusMeta(task.status);
                      return (
                        <tr
                          key={task.id}
                          onClick={() => setOpenTaskId(task.id)}
                          className={`cursor-pointer hover:bg-slate-50 ${done ? "bg-slate-50/60" : ""}`}
                        >
                          <td className={td}>
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                setOpenTaskId(task.id);
                              }}
                              className={`text-left font-medium hover:text-brand-olive hover:underline ${done ? "text-slate-500 line-through" : "text-slate-900"}`}
                            >
                              {task.name}
                            </button>
                            {task.priority === "high" && !done && (
                              <span className="ml-2 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-rose-600">
                                High
                              </span>
                            )}
                            {done && task.completed_at && (
                              <span className="mt-0.5 block text-xs text-slate-400">
                                Completed {formatDate(task.completed_at)}
                              </span>
                            )}
                          </td>
                          <td
                            className={`${td} whitespace-nowrap text-slate-700`}
                          >
                            {task.assigned_user_name ? (
                              <span className="inline-flex items-center gap-2">
                                <UserAvatar
                                  name={task.assigned_user_name}
                                  url={
                                    task.assigned_user_id
                                      ? avatars[task.assigned_user_id]
                                      : null
                                  }
                                  size="h-6 w-6 text-[10px]"
                                />
                                {task.assigned_user_name}
                              </span>
                            ) : (
                              <span className="text-slate-400">Unassigned</span>
                            )}
                          </td>
                          <td className={`${td} text-slate-600`}>
                            {task.content ? (
                              <p className="line-clamp-3 whitespace-pre-line">
                                {task.content}
                              </p>
                            ) : (
                              <span className="text-slate-400">No notes</span>
                            )}
                          </td>
                          <td
                            className={`${td} whitespace-nowrap ${overdue ? "font-semibold text-rose-600" : "text-slate-700"}`}
                          >
                            {formatDate(task.activity_date)}
                            {overdue && (
                              <span className="block text-xs font-medium">
                                Overdue
                              </span>
                            )}
                          </td>
                          <td
                            className={td}
                            onClick={(event) => event.stopPropagation()}
                          >
                            <select
                              value={task.status}
                              disabled={savingId === task.id}
                              onChange={(event) =>
                                void changeStatus(
                                  task,
                                  event.target.value as TaskStatus,
                                )
                              }
                              className={`rounded-full border-0 py-1 pl-2.5 pr-7 text-xs font-semibold ring-1 ring-inset focus:ring-2 focus:ring-brand-olive disabled:opacity-50 ${meta.pill}`}
                              aria-label={`Status of ${task.name}`}
                            >
                              {STATUS_OPTIONS.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {openTaskId && (
        <TaskPanel
          taskId={openTaskId}
          onClose={() => {
            setOpenTaskId(null);
            void loadTasks();
          }}
          onStatusChange={() => void loadTasks()}
          onSave={() => void loadTasks()}
        />
      )}

      {adding && project && (
        <CreateTaskDrawer
          companyId={project.company?.id ?? null}
          projectId={project.id}
          users={users}
          onClose={() => setAdding(false)}
          onCreated={() => {
            setAdding(false);
            void loadTasks();
          }}
        />
      )}
    </div>
  );
}
