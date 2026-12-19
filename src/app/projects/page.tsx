"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import MergeProjectsModal from "@/components/MergeProjectsModal";
import { useUserRole } from "@/app/profile/hooks/useUserRole";

type Project = {
  id: string;
  name: string;
  description: string | null;
  status: string | null;
  pipeline: string | null;
  project_type: string | null;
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
  { value: "social_media_seo", label: "Social Media Marketing & SEO", color: "from-pink-500 to-fuchsia-500", icon: "📱", hasCalendar: true },
  { value: "performance_marketing", label: "Performance Marketing", color: "from-orange-500 to-red-500", icon: "🚀", hasCalendar: false },
  { value: "seo_aeo", label: "SEO & AEO", color: "from-emerald-500 to-green-500", icon: "🔍", hasCalendar: false },
  { value: "app_design", label: "App Design & Development", color: "from-violet-500 to-purple-500", icon: "📲", hasCalendar: false },
  { value: "brand_development", label: "Brand Development", color: "from-amber-500 to-orange-500", icon: "🎨", hasCalendar: false },
  { value: "content_creation", label: "Content Creation", color: "from-rose-500 to-pink-500", icon: "✍️", hasCalendar: false },
  { value: "digital_marketing", label: "Digital Marketing", color: "from-cyan-500 to-blue-500", icon: "📊", hasCalendar: false },
  { value: "event_services", label: "Event Services", color: "from-emerald-500 to-teal-500", icon: "🎪", hasCalendar: false },
  { value: "studio_rental", label: "Studio Rental / Production / Editing", color: "from-indigo-500 to-violet-500", icon: "🎬", hasCalendar: false },
  { value: "technical_assistance", label: "Technical Assistance & Configuration", color: "from-slate-500 to-gray-600", icon: "🔧", hasCalendar: false },
  { value: "web_design", label: "Web Design & Development", color: "from-blue-500 to-cyan-500", icon: "🌐", hasCalendar: false },
] as const;

type Company = {
  id: string;
  name: string;
  logo_url: string | null;
  industry: string | null;
  town: string | null;
  country: string | null;
};

const INDUSTRY_COLORS: Record<string, string> = {
  Healthcare: "from-pink-500 to-rose-500",
  Finance: "from-emerald-500 to-teal-500",
  Technology: "from-violet-500 to-purple-500",
  Hospitality: "from-amber-500 to-orange-500",
  Retail: "from-sky-500 to-cyan-500",
  Education: "from-indigo-500 to-blue-500",
  Manufacturing: "from-slate-500 to-gray-500",
  "Real Estate": "from-lime-500 to-green-500",
};

type ViewKey = "all" | "ongoing" | "delivered" | "pipeline" | "archived";
type SortKey = "name" | "type" | "status" | "tasks" | "due" | "created";

const ONGOING_STATUSES = ["Project Ongoing", "Project Started"];
const PIPELINE_STATUSES = ["New Lead", "Processed", "Discovery", "Proposal", "Quotation", "Invoice"];
const STATUS_ORDER = [...PIPELINE_STATUSES, "Project Started", "Project Ongoing", "Project Delivered", "Project Lost"];

const VIEWS: { key: ViewKey; label: string }[] = [
  { key: "all", label: "All projects" },
  { key: "ongoing", label: "Ongoing" },
  { key: "pipeline", label: "Leads & proposals" },
  { key: "delivered", label: "Delivered" },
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

function typeLabel(value: string | null) {
  if (!value) return null;
  return PROJECT_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? value.replace(/_/g, " ");
}

function statusPill(status: string | null) {
  if (!status) return "bg-slate-100 text-slate-500 ring-slate-200";
  if (ONGOING_STATUSES.includes(status)) return "bg-amber-50 text-amber-800 ring-amber-200";
  if (status === "Project Delivered") return "bg-green-50 text-green-700 ring-green-200";
  if (status === "Project Lost") return "bg-rose-50 text-rose-700 ring-rose-200";
  return "bg-blue-50 text-blue-700 ring-blue-200";
}

function statusLabel(status: string | null) {
  if (!status) return "No status";
  return status.replace(/^Project /, "");
}

function matchesView(project: Project, view: ViewKey) {
  if (view === "archived") return project.is_archived;
  if (project.is_archived) return false;
  if (view === "ongoing") return ONGOING_STATUSES.includes(project.status ?? "");
  if (view === "pipeline") return PIPELINE_STATUSES.includes(project.status ?? "");
  if (view === "delivered") return project.status === "Project Delivered";
  return true;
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
      <span className="relative flex h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white">
        <Image src={company.logo_url} alt={name} fill sizes="36px" className="object-contain p-1" />
      </span>
    );
  }
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-olive-tint text-xs font-bold text-brand-brown">
      {initials || "?"}
    </span>
  );
}

type TaskCount = { open: number; overdue: number };

export default function ProjectsPage() {
  const { role } = useUserRole();
  const isAdmin = role === "admin";
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [taskCounts, setTaskCounts] = useState<Record<string, TaskCount>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [view, setView] = useState<ViewKey>("all");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; direction: "asc" | "desc" }>({ key: "created", direction: "desc" });
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [showNewProjectModal, setShowNewProjectModal] = useState(false);

  const today = useMemo(() => startOfToday(), []);

  useEffect(() => {
    let active = true;
    async function load() {
      const [projectsRes, tasksRes] = await Promise.all([
        supabaseClient
          .from("projects")
          .select(
            "id, name, description, status, pipeline, project_type, social_calendar_id, value, start_date, due_date, created_at, is_archived, company:companies(id, name, logo_url)",
          )
          .order("created_at", { ascending: false }),
        supabaseClient
          .from("tasks")
          .select("project_id, activity_date")
          .not("project_id", "is", null)
          .neq("status", "completed")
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
        counts[id] ??= { open: 0, overdue: 0 };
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
    const present = new Set(projects.map((project) => project.project_type).filter(Boolean) as string[]);
    return PROJECT_TYPE_OPTIONS.filter((option) => present.has(option.value));
  }, [projects]);

  const statusOptions = useMemo(() => {
    const present = new Set(projects.map((project) => project.status).filter(Boolean) as string[]);
    return [...STATUS_ORDER.filter((status) => present.has(status)), ...[...present].filter((status) => !STATUS_ORDER.includes(status)).sort()];
  }, [projects]);

  const baseFiltered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return projects.filter((project) => {
      if (typeFilter === "__none" ? project.project_type : typeFilter && project.project_type !== typeFilter) return false;
      if (statusFilter && project.status !== statusFilter) return false;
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
      const index = STATUS_ORDER.indexOf(status ?? "");
      return index === -1 ? STATUS_ORDER.length : index;
    };
    return [...rows].sort((a, b) => {
      let result = 0;
      if (sort.key === "name") result = a.name.localeCompare(b.name);
      if (sort.key === "type") result = (typeLabel(a.project_type) ?? "~").localeCompare(typeLabel(b.project_type) ?? "~");
      if (sort.key === "status") result = statusRank(a.status) - statusRank(b.status);
      if (sort.key === "tasks") result = (taskCounts[a.id]?.open ?? 0) - (taskCounts[b.id]?.open ?? 0);
      if (sort.key === "created") result = (dayKey(a.created_at) ?? 0) - (dayKey(b.created_at) ?? 0);
      if (sort.key === "due") {
        const dayA = dayKey(a.due_date);
        const dayB = dayKey(b.due_date);
        if (dayA == null && dayB == null) result = 0;
        else if (dayA == null) return 1;
        else if (dayB == null) return -1;
        else result = dayA - dayB;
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
          className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
        >
          Create a project
        </button>
      </div>

      {/* View tabs */}
      <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200">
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
            {statusOptions.map((status) => (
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
                <th className="sticky left-0 z-10 min-w-[320px] border-b border-r border-slate-200 bg-white px-4 py-3">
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
                  <button type="button" onClick={() => toggleSort("due")} className={headerClass}>
                    Due date{sortIndicator("due")}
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
                  const type = typeLabel(project.project_type);
                  const due = dayKey(project.due_date);
                  const dueLate =
                    due != null && due < today && !["Project Delivered", "Project Lost"].includes(project.status ?? "") && !project.is_archived;
                  const isSelected = selected.has(project.id);
                  return (
                    <tr
                      key={project.id}
                      onClick={() => router.push(`/projects/${project.id}`)}
                      className={`group cursor-pointer ${isSelected ? "bg-brand-cream/60" : "hover:bg-slate-50"}`}
                    >
                      <td
                        className={`sticky left-0 z-10 border-b border-r border-slate-200 px-4 py-2.5 ${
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
                              className="block truncate font-medium text-slate-900 hover:underline"
                            >
                              {project.name}
                            </Link>
                            <span className="block truncate text-xs text-slate-500">{project.company?.name || "No company"}</span>
                          </div>
                        </div>
                      </td>
                      <td className="border-b border-slate-100 px-4 py-2.5">
                        {type ? (
                          <span className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-brand-cream px-2 py-1 text-xs font-medium text-brand-brown">
                            <span className={`h-2 w-2 rounded-full ${TYPE_DOT[project.project_type ?? ""] ?? "bg-slate-400"}`} />
                            {type}
                          </span>
                        ) : (
                          <span className="text-slate-400">Not set</span>
                        )}
                      </td>
                      <td className="border-b border-slate-100 px-4 py-2.5">
                        <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${statusPill(project.status)}`}>
                          {statusLabel(project.status)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap border-b border-slate-100 px-4 py-2.5 text-slate-700">
                        {tasks ? (
                          <>
                            {tasks.open}
                            {tasks.overdue > 0 && <span className="ml-1.5 font-semibold text-rose-600">· {tasks.overdue} overdue</span>}
                          </>
                        ) : (
                          <span className="text-slate-400">None</span>
                        )}
                      </td>
                      <td className={`whitespace-nowrap border-b border-slate-100 px-4 py-2.5 ${dueLate ? "font-semibold text-rose-600" : "text-slate-700"}`}>
                        {formatDay(project.due_date) ?? <span className="font-normal text-slate-400">No date</span>}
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
        <NewProjectModal
          onClose={() => setShowNewProjectModal(false)}
          onCreated={(newProject) => {
            setProjects((previous) => [newProject, ...previous]);
            setShowNewProjectModal(false);
          }}
        />
      )}
    </div>
  );
}

// New Project Modal Component
function NewProjectModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (project: Project) => void;
}) {
  const [step, setStep] = useState<"company" | "project">("company");
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loadingCompanies, setLoadingCompanies] = useState(true);
  const [companySearch, setCompanySearch] = useState("");
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load companies
  useEffect(() => {
    async function loadCompanies() {
      setLoadingCompanies(true);
      try {
        const { data, error } = await supabaseClient
          .from("companies")
          .select("id, name, logo_url, industry, town, country")
          .order("name", { ascending: true })
          .limit(200);

        if (!error && data) {
          setCompanies(data as Company[]);
        }
      } catch {
        // Ignore error
      }
      setLoadingCompanies(false);
    }
    loadCompanies();
  }, []);

  const filteredCompanies = companies.filter((company) => {
    if (!companySearch.trim()) return true;
    const search = companySearch.toLowerCase();
    return (
      company.name.toLowerCase().includes(search) ||
      company.industry?.toLowerCase().includes(search) ||
      company.town?.toLowerCase().includes(search) ||
      company.country?.toLowerCase().includes(search)
    );
  });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCompany) return;

    const form = event.currentTarget;
    const formData = new FormData(form);

    const name = (formData.get("name") as string | null)?.trim();
    const description = (formData.get("description") as string | null)?.trim();
    const status = (formData.get("status") as string | null)?.trim();
    const pipeline = (formData.get("pipeline") as string | null)?.trim();
    const projectType = (formData.get("project_type") as string | null)?.trim();
    const valueRaw = (formData.get("value") as string | null)?.trim();
    const startDate = (formData.get("start_date") as string | null)?.trim();
    const dueDate = (formData.get("due_date") as string | null)?.trim();

    if (!name) {
      setError("Project name is required.");
      return;
    }

    if (!projectType) {
      setError("Project type is required.");
      return;
    }

    let value: number | null = null;
    if (valueRaw) {
      const parsed = Number(valueRaw.replace(/,/g, ""));
      if (!Number.isNaN(parsed) && parsed >= 0) {
        value = parsed;
      }
    }

    setLoading(true);
    setError(null);

    try {
      const { data, error: insertError } = await supabaseClient
        .from("projects")
        .insert({
          company_id: selectedCompany.id,
          name,
          description: description || null,
          status: status || "New Lead",
          pipeline: pipeline || null,
          project_type: projectType,
          value,
          start_date: startDate || null,
          due_date: dueDate || null,
        })
        .select(`
          id, name, description, status, pipeline, project_type, social_calendar_id, value, start_date, due_date, created_at, is_archived,
          company:companies(id, name, logo_url)
        `)
        .single();

      if (insertError || !data) {
        setError(insertError?.message ?? "Failed to create project.");
        setLoading(false);
        return;
      }

      // Transform to match Project type
      const newProject = {
        ...data,
        company: Array.isArray(data.company) ? data.company[0] || null : data.company,
      } as Project;

      onCreated(newProject);
    } catch {
      setError("Failed to create project.");
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[99999] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="relative w-full sm:max-w-2xl max-h-[95vh] sm:max-h-[90vh] overflow-hidden rounded-t-2xl sm:rounded-2xl bg-white shadow-2xl safe-area-inset-bottom">
        {/* Decorative gradients */}
        <div className="pointer-events-none absolute -right-20 -top-20 h-40 w-40 rounded-full bg-gradient-to-br from-emerald-200/40 to-teal-200/30 blur-3xl" />
        <div className="pointer-events-none absolute -left-10 -bottom-10 h-32 w-32 rounded-full bg-gradient-to-br from-cyan-200/30 to-sky-200/20 blur-2xl" />

        {/* Header */}
        <div className="relative flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-slate-50 to-white px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 shadow-lg shadow-emerald-500/30">
              <svg className="h-5 w-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                <path d="M12 11v6" />
                <path d="M9 14h6" />
              </svg>
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Create New Project</h2>
              <p className="text-[12px] text-slate-500">
                {step === "company" ? "Step 1: Select a company" : "Step 2: Project details"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-all hover:bg-red-100 hover:text-red-600"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        {/* Progress indicator */}
        <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/50 px-6 py-3">
          <div className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${step === "company" ? "bg-emerald-500 text-white" : "bg-emerald-100 text-emerald-600"}`}>
            {selectedCompany ? "✓" : "1"}
          </div>
          <div className={`h-0.5 flex-1 rounded-full ${selectedCompany ? "bg-emerald-500" : "bg-slate-200"}`} />
          <div className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${step === "project" ? "bg-emerald-500 text-white" : "bg-slate-200 text-slate-500"}`}>
            2
          </div>
        </div>

        {/* Content */}
        <div className="relative overflow-y-auto max-h-[calc(90vh-180px)] p-6">
          {step === "company" ? (
            <div className="space-y-4">
              {/* Search */}
              <div className="relative">
                <div className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
                  <svg className="h-4 w-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="11" cy="11" r="8" />
                    <path d="m21 21-4.3-4.3" />
                  </svg>
                </div>
                <input
                  type="text"
                  value={companySearch}
                  onChange={(e) => setCompanySearch(e.target.value)}
                  placeholder="Search companies by name, industry, or location..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-4 text-sm text-black placeholder:text-slate-400 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              {/* Company list */}
              {loadingCompanies ? (
                <div className="flex items-center justify-center py-12">
                  <div className="h-8 w-8 animate-spin rounded-full border-4 border-emerald-200 border-t-emerald-500" />
                </div>
              ) : filteredCompanies.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100">
                    <svg className="h-7 w-7 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M3 21h18" />
                      <path d="M5 21V7l8-4v18" />
                      <path d="M19 21V11l-6-4" />
                    </svg>
                  </div>
                  <p className="mt-3 text-sm font-medium text-slate-700">No companies found</p>
                  <p className="mt-1 text-[13px] text-slate-500">Try adjusting your search</p>
                </div>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {filteredCompanies.map((company) => {
                    const location = [company.town, company.country].filter(Boolean).join(", ");
                    const industryColor = INDUSTRY_COLORS[company.industry || ""] || "from-slate-400 to-slate-500";
                    const isSelected = selectedCompany?.id === company.id;

                    return (
                      <button
                        key={company.id}
                        type="button"
                        onClick={() => {
                          setSelectedCompany(company);
                          setStep("project");
                        }}
                        className={`group relative overflow-hidden rounded-xl border p-3 text-left transition-all ${
                          isSelected
                            ? "border-emerald-500 bg-emerald-50 shadow-md shadow-emerald-100"
                            : "border-slate-200 bg-white hover:border-emerald-300 hover:shadow-md"
                        }`}
                      >
                        <div className={`absolute left-0 top-0 h-1 w-full bg-gradient-to-r ${industryColor}`} />
                        <div className="flex items-center gap-3">
                          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br from-slate-100 to-slate-200">
                            {company.logo_url ? (
                              <Image
                                src={company.logo_url}
                                alt={company.name}
                                fill
                                className="object-contain p-1.5"
                              />
                            ) : (
                              <span className="text-sm font-bold text-slate-600">
                                {company.name.charAt(0).toUpperCase()}
                              </span>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-slate-900 truncate">{company.name}</p>
                            <div className="flex items-center gap-2 mt-0.5">
                              {company.industry && (
                                <span className={`inline-flex rounded-full bg-gradient-to-r px-1.5 py-0.5 text-[9px] font-semibold text-white ${industryColor}`}>
                                  {company.industry}
                                </span>
                              )}
                              {location && (
                                <span className="text-[10px] text-slate-500">{location}</span>
                              )}
                            </div>
                          </div>
                          {isSelected && (
                            <div className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white">
                              <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                                <path d="M20 6 9 17l-5-5" />
                              </svg>
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <form id="project-form" onSubmit={handleSubmit} className="space-y-5">
              {/* Selected company preview */}
              {selectedCompany && (
                <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                  <div className="flex items-center gap-3">
                    <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white border border-emerald-200">
                      {selectedCompany.logo_url ? (
                        <Image
                          src={selectedCompany.logo_url}
                          alt={selectedCompany.name}
                          fill
                          className="object-contain p-1.5"
                        />
                      ) : (
                        <span className="text-sm font-bold text-emerald-600">
                          {selectedCompany.name.charAt(0).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-slate-900">{selectedCompany.name}</p>
                      <p className="text-[11px] text-slate-500">Selected company</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep("company")}
                    className="text-[12px] font-medium text-emerald-600 hover:text-emerald-700"
                  >
                    Change
                  </button>
                </div>
              )}

              {/* Project form fields */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2 space-y-1.5">
                  <label htmlFor="name" className="block text-[12px] font-semibold text-slate-700 uppercase tracking-wide">
                    Project Name *
                  </label>
                  <input
                    id="name"
                    name="name"
                    type="text"
                    required
                    placeholder="Enter project name"
                    className="block w-full rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-2.5 text-sm text-black placeholder:text-slate-400 shadow-sm transition-all focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>

                {/* Project Type Selection */}
                <div className="sm:col-span-2 space-y-2">
                  <label className="block text-[12px] font-semibold text-slate-700 uppercase tracking-wide">
                    Project Type *
                  </label>
                  <div className="grid grid-cols-3 gap-3">
                    {PROJECT_TYPE_OPTIONS.map((type) => (
                      <label
                        key={type.value}
                        className="relative cursor-pointer"
                      >
                        <input
                          type="radio"
                          name="project_type"
                          value={type.value}
                          className="peer sr-only"
                          required
                        />
                        <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-slate-200 bg-white p-4 transition-all peer-checked:border-emerald-500 peer-checked:bg-emerald-50/50 peer-checked:shadow-lg peer-checked:shadow-emerald-500/10 hover:border-slate-300 hover:bg-slate-50">
                          <div className={`flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${type.color} text-white text-lg shadow-lg`}>
                            {type.icon}
                          </div>
                          <span className="text-[12px] font-semibold text-slate-700">{type.label}</span>
                        </div>
                        <div className="absolute -top-1 -right-1 hidden h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white peer-checked:flex">
                          <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                            <path d="M20 6 9 17l-5-5" />
                          </svg>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="status" className="block text-[12px] font-semibold text-slate-700 uppercase tracking-wide">
                    Status
                  </label>
                  <select
                    id="status"
                    name="status"
                    defaultValue="New Lead"
                    className="block w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-black shadow-sm transition-all focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  >
                    <option value="New Lead">New Lead</option>
                    <option value="Processed">Processed</option>
                    <option value="Discovery">Discovery</option>
                    <option value="Proposal">Proposal</option>
                    <option value="Quotation">Quotation</option>
                    <option value="Invoice">Invoice</option>
                    <option value="Project Started">Project Started</option>
                    <option value="Project Ongoing">Project Ongoing</option>
                    <option value="Project Delivered">Project Delivered</option>
                    <option value="Project Lost">Project Lost</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="pipeline" className="block text-[12px] font-semibold text-slate-700 uppercase tracking-wide">
                    Pipeline
                  </label>
                  <select
                    id="pipeline"
                    name="pipeline"
                    className="block w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-black shadow-sm transition-all focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  >
                    <option value="">Select pipeline</option>
                    <option value="Sales">Sales</option>
                    <option value="Marketing">Marketing</option>
                    <option value="Development">Development</option>
                    <option value="Support">Support</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="value" className="block text-[12px] font-semibold text-slate-700 uppercase tracking-wide">
                    Value (AED)
                  </label>
                  <input
                    id="value"
                    name="value"
                    type="text"
                    placeholder="0"
                    className="block w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-black placeholder:text-slate-400 shadow-sm transition-all focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="start_date" className="block text-[12px] font-semibold text-slate-700 uppercase tracking-wide">
                    Start Date
                  </label>
                  <input
                    id="start_date"
                    name="start_date"
                    type="date"
                    className="block w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-black shadow-sm transition-all focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="due_date" className="block text-[12px] font-semibold text-slate-700 uppercase tracking-wide">
                    Due Date
                  </label>
                  <input
                    id="due_date"
                    name="due_date"
                    type="date"
                    className="block w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-black shadow-sm transition-all focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1.5">
                  <label htmlFor="description" className="block text-[12px] font-semibold text-slate-700 uppercase tracking-wide">
                    Description
                  </label>
                  <textarea
                    id="description"
                    name="description"
                    rows={3}
                    placeholder="Brief description of the project..."
                    className="block w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-black placeholder:text-slate-400 shadow-sm transition-all focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 resize-none"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">
                  {error}
                </div>
              )}
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="relative border-t border-slate-100 bg-slate-50/50 px-6 py-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                if (step === "project") {
                  setStep("company");
                } else {
                  onClose();
                }
              }}
              className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-[13px] font-medium text-slate-600 transition-all hover:bg-slate-100"
            >
              {step === "project" ? (
                <>
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m15 18-6-6 6-6" />
                  </svg>
                  Back
                </>
              ) : (
                "Cancel"
              )}
            </button>
            {step === "project" && (
              <button
                type="submit"
                form="project-form"
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 px-6 py-2.5 text-[13px] font-medium text-white shadow-lg shadow-emerald-500/25 transition-all hover:shadow-xl hover:shadow-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                    Creating...
                  </>
                ) : (
                  <>
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 5v14" />
                      <path d="M5 12h14" />
                    </svg>
                    Create Project
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
