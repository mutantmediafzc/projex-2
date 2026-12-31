"use client";

import { useUrlParam } from "@/lib/useUrlParam";
import NewProjectDrawer from "@/components/NewProjectDrawer";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import MergeProjectsModal from "@/components/MergeProjectsModal";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import { PROJECT_STATUSES, normaliseProjectStatus, projectStatusPill } from "@/lib/projectStatus";
import ActionLabel, { PHONE_ICON_BUTTON } from "@/components/ActionLabel";

type Project = {
  id: string;
  name: string;
  description: string | null;
  status: string | null;
  pipeline: string | null;
  project_type: string | null;
  project_types: string[] | null;
  social_calendar_id: string | null;
  value: number | null;
  start_date: string | null;
  due_date: string | null;
  created_at: string | null;
  is_archived: boolean;
  company: {
    id: string;
    name: string | null;
    logo_url: string | null;
  } | null;
};

const PROJECT_TYPE_OPTIONS = [
  { value: "social_media_seo", label: "Social Media Marketing", color: "from-pink-500 to-fuchsia-500", icon: "📱", hasCalendar: true },
  { value: "performance_marketing", label: "Performance Marketing", color: "from-orange-500 to-red-500", icon: "🚀", hasCalendar: false },
  { value: "seo_aeo", label: "SEO & GEO", color: "from-emerald-500 to-green-500", icon: "🔍", hasCalendar: false },
  { value: "email_whatsapp", label: "Email & WhatsApp Marketing", color: "from-emerald-500 to-teal-500", icon: "✉️", hasCalendar: false },
  { value: "app_design", label: "App Design & Development", color: "from-violet-500 to-purple-500", icon: "📲", hasCalendar: false },
  { value: "brand_development", label: "Brand Development", color: "from-amber-500 to-orange-500", icon: "🎨", hasCalendar: false },
  { value: "content_creation", label: "Content Creation", color: "from-rose-500 to-pink-500", icon: "✍️", hasCalendar: false },
  { value: "digital_marketing", label: "Digital Marketing", color: "from-cyan-500 to-blue-500", icon: "📊", hasCalendar: false },
  { value: "event_services", label: "Event Services", color: "from-emerald-500 to-teal-500", icon: "🎪", hasCalendar: false },
  { value: "studio_rental", label: "Studio Rental / Production / Editing", color: "from-indigo-500 to-violet-500", icon: "🎬", hasCalendar: false },
  { value: "technical_assistance", label: "Technical Assistance & Configuration", color: "from-slate-500 to-gray-600", icon: "🔧", hasCalendar: false },
  { value: "web_design", label: "Web Design & Development", color: "from-blue-500 to-cyan-500", icon: "🌐", hasCalendar: false },
] as const;

type ViewKey = "all" | "new" | "ongoing" | "paused" | "completed" | "cancelled" | "archived";
type SortKey = "name" | "type" | "status" | "tasks" | "progress" | "created";

const VIEWS: { key: ViewKey; label: string }[] = [
  { key: "all", label: "All projects" },
  { key: "new", label: "New" },
  { key: "ongoing", label: "Ongoing" },
  { key: "paused", label: "Paused" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
  { key: "archived", label: "Archived" },
];

const PAGE_SIZE = 50;

// Tailwind's sky / emerald / violet / indigo are re-mapped to brand colours in globals.css,
// so the dots use hues that keep their own colour.
const TYPE_DOT: Record<string, string> = {
  web_design: "bg-blue-500",
  social_media_seo: "bg-pink-500",
  brand_development: "bg-amber-500",
  performance_marketing: "bg-orange-500",
  seo_aeo: "bg-green-600",
  app_design: "bg-fuchsia-500",
  digital_marketing: "bg-cyan-500",
  content_creation: "bg-rose-400",
  event_services: "bg-teal-500",
  studio_rental: "bg-lime-600",
  technical_assistance: "bg-stone-500",
};

function typesOf(project: { project_types?: string[] | null; project_type?: string | null }) {
  if (project.project_types && project.project_types.length) return project.project_types;
  return project.project_type ? [project.project_type] : [];
}

function typeLabel(value: string | null) {
  if (!value) return null;
  return PROJECT_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? value.replace(/_/g, " ");
}

function matchesView(project: Project, view: ViewKey) {
  if (view === "archived") return project.is_archived;
  if (project.is_archived) return false;
  if (view === "all") return true;
  return normaliseProjectStatus(project.status)?.toLowerCase() === view;
}

function dayKey(value: string | null): number | null {
  if (!value) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function formatDay(value: string | null) {
  const day = dayKey(value);
  if (day == null) return null;
  return new Date(day).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** Midnight today in the viewer's time zone (module helper keeps render pure). */
function startOfToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

function CompanyLogo({ company }: { company: Project["company"] }) {
  const name = company?.name || "?";
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
  if (company?.logo_url) {
    return (
      <span className="relative flex h-9 w-9 shrink-0 overflow-hidden rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] bg-white">
        <Image src={company.logo_url} alt={name} fill sizes="36px" className="object-cover" />
      </span>
    );
  }
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-olive-tint text-xs font-bold text-brand-brown">
      {initials || "?"}
    </span>
  );
}

type TaskCount = { open: number; overdue: number; done: number };

/** Share of a project's tasks that are done, or null when it has no tasks. */
function progressOf(count: TaskCount | undefined) {
  const total = (count?.open ?? 0) + (count?.done ?? 0);
  return total ? Math.round(((count?.done ?? 0) / total) * 100) : null;
}

export default function ProjectsPage() {
  const { role } = useUserRole();
  const isAdmin = role === "admin";
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [taskCounts, setTaskCounts] = useState<Record<string, TaskCount>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [view, setView] = useUrlParam<ViewKey>("view", "all", VIEWS.map((v) => v.key));
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; direction: "asc" | "desc" }>({ key: "name", direction: "asc" });
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [showNewProjectModal, setShowNewProjectModal] = useState(false);


  useEffect(() => {
    let active = true;
    async function load() {
      const [projectsRes, tasksRes] = await Promise.all([
        supabaseClient
          .from("projects")
          .select(
            "id, name, description, status, pipeline, project_type, project_types, social_calendar_id, value, start_date, due_date, created_at, is_archived, company:companies(id, name, logo_url)",
          )
          .order("created_at", { ascending: false }),
        supabaseClient
          .from("tasks")
          .select("project_id, activity_date, status")
          .not("project_id", "is", null)
          .in("source", ["operations", "admin"]),
      ]);
      if (!active) return;
      if (projectsRes.error) {
        setError(projectsRes.error.message);
        setProjects([]);
      } else {
        setProjects(
          (projectsRes.data ?? []).map((row) => {
            const company = Array.isArray(row.company) ? row.company[0] ?? null : row.company;
            return { ...row, company } as Project;
          }),
        );
      }
      const counts: Record<string, TaskCount> = {};
      const todayKey = startOfToday();
      (tasksRes.data ?? []).forEach((row) => {
        const id = row.project_id as string;
        counts[id] ??= { open: 0, overdue: 0, done: 0 };
        if (row.status === "completed") {
          counts[id].done += 1;
          return;
        }
        counts[id].open += 1;
        const due = dayKey(row.activity_date as string | null);
        if (due != null && due < todayKey) counts[id].overdue += 1;
      });
      setTaskCounts(counts);
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  const typeOptions = useMemo(() => {
    const present = new Set(projects.flatMap((project) => typesOf(project)));
    return PROJECT_TYPE_OPTIONS.filter((option) => present.has(option.value));
  }, [projects]);

  const baseFiltered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return projects.filter((project) => {
      if (typeFilter === "__none" ? typesOf(project).length : typeFilter && !typesOf(project).includes(typeFilter)) return false;
      if (statusFilter && normaliseProjectStatus(project.status) !== statusFilter) return false;
      if (term) {
        const haystack = [project.name, project.company?.name, project.description].filter(Boolean).join(" ").toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    });
  }, [projects, typeFilter, statusFilter, search]);

  const counts = useMemo(() => {
    const result = {} as Record<ViewKey, number>;
    VIEWS.forEach(({ key }) => {
      result[key] = baseFiltered.filter((project) => matchesView(project, key)).length;
    });
    return result;
  }, [baseFiltered]);

  const visible = useMemo(() => {
    const rows = baseFiltered.filter((project) => matchesView(project, view));
    const factor = sort.direction === "asc" ? 1 : -1;
    const statusRank = (status: string | null) => {
      const normalised = normaliseProjectStatus(status);
      const index = normalised ? PROJECT_STATUSES.indexOf(normalised) : -1;
      return index === -1 ? PROJECT_STATUSES.length : index;
    };
    return [...rows].sort((a, b) => {
      let result = 0;
      if (sort.key === "name") result = a.name.localeCompare(b.name);
      if (sort.key === "type") result = (typeLabel(a.project_type) ?? "~").localeCompare(typeLabel(b.project_type) ?? "~");
      if (sort.key === "status") result = statusRank(a.status) - statusRank(b.status);
      if (sort.key === "tasks") result = (taskCounts[a.id]?.open ?? 0) - (taskCounts[b.id]?.open ?? 0);
      if (sort.key === "created") result = (dayKey(a.created_at) ?? 0) - (dayKey(b.created_at) ?? 0);
      if (sort.key === "progress") {
        const progressA = progressOf(taskCounts[a.id]);
        const progressB = progressOf(taskCounts[b.id]);
        if (progressA == null && progressB == null) result = 0;
        else if (progressA == null) return 1;
        else if (progressB == null) return -1;
        else result = progressA - progressB;
      }
      return result * factor || a.name.localeCompare(b.name);
    });
  }, [baseFiltered, view, sort, taskCounts]);

  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = visible.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  function toggleSort(key: SortKey) {
    setSort((current) =>
      current.key === key ? { key, direction: current.direction === "asc" ? "desc" : "asc" } : { key, direction: key === "created" ? "desc" : "asc" },
    );
  }
  const sortIndicator = (key: SortKey) => (sort.key === key ? (sort.direction === "asc" ? " ↑" : " ↓") : "");

  function toggleSelected(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const allOnPageSelected = pageRows.length > 0 && pageRows.every((project) => selected.has(project.id));
  const hasFilters = Boolean(typeFilter || statusFilter);
  const headerClass = "text-xs font-semibold uppercase tracking-wide text-slate-900";

  return (
    <div className="space-y-4">
      {/* Title */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-semibold text-slate-900">Projects</h1>
          <span className="text-lg text-slate-400">{loading ? "" : counts.all.toLocaleString("en-GB")}</span>
        </div>
        <button
          type="button"
          onClick={() => setShowNewProjectModal(true)}
          aria-label="Create a project" title="Create a project" className={`${PHONE_ICON_BUTTON} rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90`}
        >
          <ActionLabel icon="plus" label="Create a project" />
        </button>
      </div>

      {/* View tabs */}
      <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 scrollbar-hide">
        {VIEWS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setView(key);
              setPage(1);
              setSelected(new Set());
            }}
            className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${
              view === key ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {label} <span className="text-slate-400">{loading ? "" : counts[key]}</span>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={typeFilter}
            onChange={(event) => {
              setTypeFilter(event.target.value);
              setPage(1);
            }}
            className="h-9 max-w-72 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900"
            aria-label="Project type"
          >
            <option value="">All project types</option>
            {typeOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
            <option value="__none">No type set</option>
          </select>
          <select
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value);
              setPage(1);
            }}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900"
            aria-label="Status"
          >
            <option value="">All statuses</option>
            {PROJECT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setTypeFilter("");
                setStatusFilter("");
                setPage(1);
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
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search projects or companies"
            className="h-9 w-72 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-olive focus:outline-none"
          />
        </div>
      </div>

      <div className="flex items-center gap-3 text-sm text-slate-500">
        {isAdmin && selected.size > 0 ? (
          <>
            <span className="font-medium text-slate-900">{selected.size} selected</span>
            {selected.size >= 2 && (
              <button type="button" onClick={() => setShowMergeModal(true)} className="font-semibold text-brand-olive hover:underline">
                Merge projects
              </button>
            )}
            <button type="button" onClick={() => setSelected(new Set())} className="hover:underline">
              Clear
            </button>
          </>
        ) : (
          <span>{loading ? "Loading projects..." : `${visible.length.toLocaleString("en-GB")} ${visible.length === 1 ? "project" : "projects"}`}</span>
        )}
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="text-left">
                <th className="sticky left-0 z-10 min-w-[320px] border-b border-r border-slate-200 bg-white px-4 py-3 max-sm:w-[240px] max-sm:min-w-[240px] max-sm:max-w-[240px] max-sm:px-3">
                  <div className="flex items-center gap-3">
                    {isAdmin && (
                      <input
                        type="checkbox"
                        checked={allOnPageSelected}
                        onChange={() =>
                          setSelected((current) => {
                            const next = new Set(current);
                            pageRows.forEach((project) => (allOnPageSelected ? next.delete(project.id) : next.add(project.id)));
                            return next;
                          })
                        }
                        aria-label="Select all on this page"
                        className="h-4 w-4 rounded border-slate-300"
                      />
                    )}
                    <button type="button" onClick={() => toggleSort("name")} className={headerClass}>
                      Project{sortIndicator("name")}
                    </button>
                  </div>
                </th>
                <th className="min-w-[200px] border-b border-slate-200 px-4 py-3">
                  <button type="button" onClick={() => toggleSort("type")} className={headerClass}>
                    Type{sortIndicator("type")}
                  </button>
                </th>
                <th className="w-36 border-b border-slate-200 px-4 py-3">
                  <button type="button" onClick={() => toggleSort("status")} className={headerClass}>
                    Status{sortIndicator("status")}
                  </button>
                </th>
                <th className="w-36 border-b border-slate-200 px-4 py-3">
                  <button type="button" onClick={() => toggleSort("tasks")} className={headerClass}>
                    Open tasks{sortIndicator("tasks")}
                  </button>
                </th>
                <th className="w-36 border-b border-slate-200 px-4 py-3">
                  <button type="button" onClick={() => toggleSort("progress")} className={headerClass}>
                    Progress{sortIndicator("progress")}
                  </button>
                </th>
                <th className="w-36 border-b border-slate-200 px-4 py-3">
                  <button type="button" onClick={() => toggleSort("created")} className={headerClass}>
                    Created{sortIndicator("created")}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 8 }).map((_, index) => (
                  <tr key={index}>
                    <td colSpan={6} className="border-b border-slate-100 px-4 py-3">
                      <div className="h-4 w-1/2 animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : pageRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-slate-500">
                    No projects match these filters.
                  </td>
                </tr>
              ) : (
                pageRows.map((project) => {
                  const tasks = taskCounts[project.id];
                  const projectTypes = typesOf(project);
                  const status = normaliseProjectStatus(project.status);
                  const progress = progressOf(tasks);
                  const isSelected = selected.has(project.id);
                  return (
                    <tr
                      key={project.id}
                      onClick={() => router.push(`/projects/${project.id}`)}
                      className={`group cursor-pointer ${isSelected ? "bg-brand-cream/60" : "hover:bg-slate-50"}`}
                    >
                      <td
                        className={`sticky left-0 z-10 border-b border-r border-slate-200 px-4 py-2.5 max-sm:w-[240px] max-sm:min-w-[240px] max-sm:max-w-[240px] max-sm:px-3 ${
                          isSelected ? "bg-brand-cream" : "bg-white group-hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          {isAdmin && (
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onClick={(event) => event.stopPropagation()}
                              onChange={() => toggleSelected(project.id)}
                              aria-label={`Select ${project.name}`}
                              className="h-4 w-4 shrink-0 rounded border-slate-300"
                            />
                          )}
                          <CompanyLogo company={project.company} />
                          <div className="min-w-0">
                            <Link
                              href={`/projects/${project.id}`}
                              onClick={(event) => event.stopPropagation()}
                              className="block truncate font-medium text-slate-900 hover:underline max-sm:line-clamp-2 max-sm:whitespace-normal"
                            >
                              {project.name}
                            </Link>
                            <span className="block truncate text-xs text-slate-500">{project.company?.name || "No company"}</span>
                          </div>
                        </div>
                      </td>
                      <td className="border-b border-slate-100 px-4 py-2.5">
                        {projectTypes.length ? (
                          <div className="flex flex-wrap gap-1">
                            {projectTypes.map((value) => (
                              <span key={value} className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-brand-cream px-2 py-1 text-xs font-medium text-brand-brown">
                                <span className={`h-2 w-2 rounded-full ${TYPE_DOT[value] ?? "bg-slate-400"}`} />
                                {typeLabel(value)}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">Not set</span>
                        )}
                      </td>
                      <td className="border-b border-slate-100 px-4 py-2.5">
                        <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${projectStatusPill(project.status)}`}>
                          {status ?? "No status"}
                        </span>
                      </td>
                      <td className="whitespace-nowrap border-b border-slate-100 px-4 py-2.5 text-slate-700">
                        {tasks?.open ? (
                          <>
                            {tasks.open}
                            {tasks.overdue > 0 && <span className="ml-1.5 font-semibold text-rose-600">· {tasks.overdue} overdue</span>}
                          </>
                        ) : (
                          <span className="text-slate-400">None</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap border-b border-slate-100 px-4 py-2.5 text-slate-700">
                        {progress == null ? (
                          <span className="text-slate-400">No tasks</span>
                        ) : (
                          <div className="flex items-center gap-2" title={`${tasks?.done ?? 0} of ${(tasks?.open ?? 0) + (tasks?.done ?? 0)} tasks done`}>
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                              <div className="h-full rounded-full bg-brand-olive" style={{ width: `${progress}%` }} />
                            </div>
                            <span className="text-xs">{progress}%</span>
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap border-b border-slate-100 px-4 py-2.5 text-slate-500">{formatDay(project.created_at) ?? ""}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Paging */}
      {pageCount > 1 && (
        <div className="flex items-center justify-between text-sm text-slate-500">
          <span>
            {(currentPage - 1) * PAGE_SIZE + 1} to {Math.min(currentPage * PAGE_SIZE, visible.length)} of {visible.length}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage(currentPage - 1)}
              disabled={currentPage === 1}
              className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-40"
            >
              Previous
            </button>
            <span>
              Page {currentPage} of {pageCount}
            </span>
            <button
              type="button"
              onClick={() => setPage(currentPage + 1)}
              disabled={currentPage === pageCount}
              className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {showMergeModal && (
        <MergeProjectsModal
          projects={projects.filter((project) => selected.has(project.id))}
          onClose={() => setShowMergeModal(false)}
          onMergeComplete={() => {
            setShowMergeModal(false);
            setSelected(new Set());
            window.location.reload();
          }}
        />
      )}

      {showNewProjectModal && (
        <NewProjectDrawer
          onClose={() => setShowNewProjectModal(false)}
          onCreated={(newProject) => {
            setProjects((previous) => [newProject as unknown as Project, ...previous]);
            setShowNewProjectModal(false);
          }}
        />
      )}
    </div>
  );
}
