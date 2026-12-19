"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { supabaseClient } from "@/lib/supabaseClient";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import { ARTICLE_STATUSES } from "@/lib/seoArticles";

type SocialProject = {
  id: string;
  name: string;
  description: string | null;
  brand_color: string | null;
  logo_url: string | null;
  status: string | null;
  platforms: string[];
  created_at: string | null;
  company: {
    id: string;
    name: string | null;
    logo_url: string | null;
  } | null;
  _postCount?: number;
  _articleCount?: number;
};

type Company = {
  id: string;
  name: string;
  logo_url: string | null;
};

type StatusKey = "active" | "paused" | "completed" | "all";

const STATUS_TABS: { key: StatusKey; label: string }[] = [
  { key: "active", label: "Active" },
  { key: "paused", label: "Paused" },
  { key: "completed", label: "Completed" },
  { key: "all", label: "All" },
];

const STATUS_PILL: Record<string, string> = {
  active: "bg-green-50 text-green-700 ring-green-200",
  paused: "bg-amber-50 text-amber-800 ring-amber-200",
  completed: "bg-slate-100 text-slate-600 ring-slate-200",
};

/** Article stages still in progress (Live is counted in the month column). */
const STAGES = ARTICLE_STATUSES.filter((item) => item.key !== "live").map((item) => ({ key: item.key, label: item.label, statuses: [item.key as string], chip: item.chip }));

type PostRow = { project_id: string; scheduled_date: string | null; status: string | null };
type ClientStats = { stages: Record<string, number>; monthTotal: number; monthLive: number; nextPost: string | null };

/** Month window and today as YYYY-MM-DD (article dates are plain dates). */
function timeWindow() {
  const now = new Date();
  const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return {
    monthStart: iso(new Date(now.getFullYear(), now.getMonth(), 1)),
    nextMonth: iso(new Date(now.getFullYear(), now.getMonth() + 1, 1)),
    today: iso(now),
    monthName: now.toLocaleDateString("en-GB", { month: "long" }),
  };
}

function formatDay(value: string) {
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function ClientLogo({ project }: { project: SocialProject }) {
  const logo = project.logo_url || project.company?.logo_url;
  if (logo) {
    return (
      <span className="relative flex h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white">
        <Image src={logo} alt="" fill sizes="36px" className="object-contain p-1" />
      </span>
    );
  }
  const initials = project.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
  return (
    <span
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
      style={{ backgroundColor: project.brand_color || "#66683F" }}
    >
      {initials || "?"}
    </span>
  );
}

export default function SeoClientsPage() {
  const router = useRouter();
  const { role, userId, loading: roleLoading } = useUserRole();
  const isAdmin = role === "admin" || role === "hr";

  const [projects, setProjects] = useState<SocialProject[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [posts, setPosts] = useState<PostRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusKey>("active");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [showNewProjectModal, setShowNewProjectModal] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const window_ = useMemo(() => timeWindow(), []);

  useEffect(() => {
    if (roleLoading) return;
    let active = true;
    async function load() {
      const [projectsRes, companiesRes, postsRes] = await Promise.all([
        supabaseClient
          .from("social_projects")
          .select(
            `id, name, description, brand_color, logo_url, status, platforms, created_at,
            company:companies(id, name, logo_url),
            project_manager_ids, account_manager_ids, creative_team_lead_ids, creative_ids, videographer_ids,
            social_media_specialist_ids, performance_marketer_ids, email_whatsapp_specialist_ids,
            website_blogs_specialist_ids, content_creator_ids, production_traffic_coordinator_ids`,
          )
          .eq("service", "seo")
          .order("name", { ascending: true }),
        supabaseClient.from("companies").select("id, name, logo_url").order("name"),
        supabaseClient.from("website_blogs").select("project_id, scheduled_date, status"),
      ]);
      if (!active) return;
      if (projectsRes.error) {
        setError(projectsRes.error.message);
        setProjects([]);
      } else {
        const teamFields = [
          "project_manager_ids",
          "account_manager_ids",
          "creative_team_lead_ids",
          "creative_ids",
          "videographer_ids",
          "social_media_specialist_ids",
          "performance_marketer_ids",
          "email_whatsapp_specialist_ids",
          "website_blogs_specialist_ids",
          "content_creator_ids",
          "production_traffic_coordinator_ids",
        ];
        // Admins see every client; everyone else sees the clients they are on the team for.
        const visible = (projectsRes.data ?? []).filter(
          (row) => isAdmin || (userId && teamFields.some((field) => ((row as Record<string, unknown>)[field] as string[] | null)?.includes(userId))),
        );
        setProjects(
          visible.map((row) => ({
            ...(row as unknown as SocialProject),
            platforms: (row.platforms as string[] | null) || [],
            company: Array.isArray(row.company) ? row.company[0] ?? null : row.company,
          })) as SocialProject[],
        );
      }
      setCompanies((companiesRes.data ?? []) as Company[]);
      setPosts((postsRes.data ?? []) as PostRow[]);
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [roleLoading, userId, isAdmin, reloadKey]);

  const stats = useMemo(() => {
    const byProject: Record<string, ClientStats> = {};
    posts.forEach((post) => {
      const entry = (byProject[post.project_id] ??= { stages: {}, monthTotal: 0, monthLive: 0, nextPost: null });
      const stage = STAGES.find((item) => item.statuses.includes(post.status || ""));
      if (stage) entry.stages[stage.key] = (entry.stages[stage.key] || 0) + 1;
      const date = post.scheduled_date;
      if (date && date >= window_.monthStart && date < window_.nextMonth) {
        entry.monthTotal += 1;
        if (post.status === "live") entry.monthLive += 1;
      }
      if (date && date >= window_.today && post.status !== "live" && (!entry.nextPost || date < entry.nextPost)) entry.nextPost = date;
    });
    return { byProject };
  }, [posts, window_]);

  const searched = useMemo(() => {
    const term = search.trim().toLowerCase();
    return projects.filter(
      (project) => !term || [project.name, project.company?.name, project.description].filter(Boolean).join(" ").toLowerCase().includes(term),
    );
  }, [projects, search]);

  const counts = useMemo(() => {
    const result = {} as Record<StatusKey, number>;
    STATUS_TABS.forEach(({ key }) => {
      result[key] = key === "all" ? searched.length : searched.filter((project) => (project.status || "active") === key).length;
    });
    return result;
  }, [searched]);

  const visible = useMemo(
    () =>
      searched
        .filter((project) => status === "all" || (project.status || "active") === status)
        .sort((a, b) => (sortDirection === "asc" ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name))),
    [searched, status, sortDirection],
  );

  async function updateProjectStatus(projectId: string, newStatus: string) {
    const previous = projects;
    setProjects((items) => items.map((project) => (project.id === projectId ? { ...project, status: newStatus } : project)));
    const { error: updateError } = await supabaseClient.from("social_projects").update({ status: newStatus }).eq("id", projectId);
    if (updateError) {
      setProjects(previous);
      setError(updateError.message);
    }
  }

  const th = "whitespace-nowrap border-b border-slate-200 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-900";
  const td = "border-b border-slate-100 px-4 py-2.5";

  return (
    <div className="space-y-4">
      {/* Title */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-semibold text-slate-900">SEO &amp; GEO</h1>
          <span className="text-lg text-slate-400">{loading ? "" : counts.active}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowNewProjectModal(true)}
            className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50"
          >
            Add a client
          </button>
          <Link
            href="/seo/calendar"
            className="inline-flex items-center gap-2 rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18" />
            </svg>
            All clients calendar
          </Link>
        </div>
      </div>

      {/* Status tabs */}
      <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 scrollbar-hide">
        {STATUS_TABS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setStatus(key)}
            className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${
              status === key ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {label} <span className="text-slate-400">{loading ? "" : counts[key]}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">Open a client to go to their articles. Counts for {window_.monthName} include every stage.</p>
        <div className="relative">
          <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.35-4.35" />
          </svg>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search clients"
            className="h-9 w-64 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-olive focus:outline-none"
          />
        </div>
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {/* Clients */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className={`${th} sticky left-0 z-10 min-w-[280px] border-r bg-white`}>
                  <button type="button" className="uppercase tracking-wide" onClick={() => setSortDirection((direction) => (direction === "asc" ? "desc" : "asc"))}>
                    Client {sortDirection === "asc" ? "↑" : "↓"}
                  </button>
                </th>
                <th className={th}>{window_.monthName}</th>
                <th className={`${th} min-w-[340px]`}>In the pipeline</th>
                <th className={th}>Next article</th>
                <th className={th}>Status</th>
                <th className={th}>
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 6 }).map((_, index) => (
                  <tr key={index}>
                    <td colSpan={6} className="border-b border-slate-100 px-4 py-3">
                      <div className="h-4 w-1/2 animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : visible.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-slate-500">
                    {projects.length === 0 && !isAdmin ? "You're not on the team for any SEO & GEO client yet." : "No clients here."}
                  </td>
                </tr>
              ) : (
                visible.map((project) => {
                  const clientStats = stats.byProject[project.id];
                  const pipeline = STAGES.filter((stage) => (clientStats?.stages[stage.key] || 0) > 0);
                  return (
                    <tr key={project.id} onClick={() => router.push(`/seo/${project.id}`)} className="group cursor-pointer hover:bg-slate-50">
                      <td className="sticky left-0 z-10 border-b border-r border-slate-200 bg-white px-4 py-2.5 group-hover:bg-slate-50">
                        <div className="flex items-center gap-3">
                          <ClientLogo project={project} />
                          <div className="min-w-0">
                            <Link
                              href={`/seo/${project.id}`}
                              onClick={(event) => event.stopPropagation()}
                              className="block truncate font-medium text-slate-900 hover:underline"
                            >
                              {project.name}
                            </Link>
                            <span className="block truncate text-xs text-slate-500">{project.company?.name || "No company linked"}</span>
                          </div>
                        </div>
                      </td>
                      <td className={`${td} whitespace-nowrap text-slate-700`}>
                        {clientStats?.monthTotal ? (
                          <>
                            {clientStats.monthTotal} {clientStats.monthTotal === 1 ? "article" : "articles"}
                            <span className="text-slate-400"> · {clientStats.monthLive} live</span>
                          </>
                        ) : (
                          <span className="text-slate-400">No articles</span>
                        )}
                      </td>
                      <td className={td}>
                        {pipeline.length === 0 ? (
                          <span className="text-slate-400">Nothing in progress</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {pipeline.map((stage) => (
                              <span key={stage.key} className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${stage.chip}`}>
                                {stage.label} {clientStats!.stages[stage.key]}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className={`${td} whitespace-nowrap text-slate-700`}>
                        {clientStats?.nextPost ? formatDay(clientStats.nextPost) : <span className="text-slate-400">None planned</span>}
                      </td>
                      <td className={td} onClick={(event) => event.stopPropagation()}>
                        <label className={`relative inline-flex cursor-pointer rounded-full px-2.5 py-1 text-xs font-semibold capitalize ring-1 ring-inset ${STATUS_PILL[project.status || "active"] || STATUS_PILL.active}`}>
                          {project.status || "active"}
                          <select
                            value={project.status || "active"}
                            onChange={(event) => void updateProjectStatus(project.id, event.target.value)}
                            className="absolute inset-0 cursor-pointer opacity-0"
                            aria-label={`Status for ${project.name}`}
                          >
                            <option value="active">Active</option>
                            <option value="paused">Paused</option>
                            <option value="completed">Completed</option>
                          </select>
                        </label>
                      </td>
                      <td className={`${td} whitespace-nowrap text-right`}>
                        <span className="text-sm font-semibold text-brand-olive group-hover:underline">Open →</span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showNewProjectModal && (
        <NewProjectModal
          companies={companies}
          onClose={() => setShowNewProjectModal(false)}
          onCreated={() => {
            setShowNewProjectModal(false);
            setReloadKey((key) => key + 1);
          }}
        />
      )}
    </div>
  );
}

function NewProjectModal({
  companies,
  onClose,
  onCreated,
}: {
  companies: Company[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [brandColor, setBrandColor] = useState("#66683F");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !companyId) {
      setError("Choose a company and give the client a name");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const { error: insertError } = await supabaseClient
        .from("social_projects")
        .insert({
          name: name.trim(),
          description: description.trim() || null,
          company_id: companyId,
          brand_color: brandColor,
          platforms: [],
          service: "seo",
          status: "active",
        });

      if (insertError) {
        setError(insertError.message);
      } else {
        onCreated();
      }
    } catch {
      setError("Failed to create project");
    } finally {
      setSaving(false);
    }
  }

  const field = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none";
  const label = "mb-1.5 block text-xs font-medium text-slate-600";
  const company = companies.find((item) => item.id === companyId);
  const swatches = ["#66683F", "#3B2A20", "#B8893C", "#C0583A", "#2563EB", "#0F766E", "#DB2777", "#111827"];

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/40 p-4" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <form onSubmit={handleSubmit} className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white" style={{ backgroundColor: brandColor }}>
              {(company?.name || name || "+").trim().charAt(0).toUpperCase()}
            </span>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Add an SEO &amp; GEO client</h2>
              <p className="text-xs text-slate-500">They will appear in the Active list with their own articles calendar.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-xl leading-none text-slate-500 hover:bg-slate-100">
            ×
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}

          <section className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-900">Client</p>
            <div>
              <label className={label}>
                Company <span className="text-rose-500">*</span>
              </label>
              <select
                value={companyId}
                onChange={(e) => {
                  const id = e.target.value;
                  setCompanyId(id);
                  const picked = companies.find((item) => item.id === id);
                  if (picked && !name.trim()) setName(picked.name);
                }}
                className={field}
                required
              >
                <option value="">Choose a company</option>
                {companies.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={label}>
                Name on the list <span className="text-rose-500">*</span>
              </label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Usually the brand name" className={field} required />
            </div>
            <div>
              <label className={label}>Notes</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Scope, articles per month, anything the team should know"
                rows={3}
                className="w-full resize-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
              />
            </div>
          </section>

          <section className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-900">Calendar colour</p>
            <div className="flex flex-wrap items-center gap-2">
              {swatches.map((colour) => (
                <button
                  key={colour}
                  type="button"
                  onClick={() => setBrandColor(colour)}
                  aria-label={`Use ${colour}`}
                  className={`h-8 w-8 rounded-full border-2 ${brandColor.toLowerCase() === colour.toLowerCase() ? "border-slate-900 ring-2 ring-white ring-inset" : "border-transparent"}`}
                  style={{ backgroundColor: colour }}
                />
              ))}
              <label className="flex h-8 items-center gap-2 rounded-full border border-slate-300 pl-1 pr-3 text-xs text-slate-600">
                <input type="color" value={brandColor} onChange={(e) => setBrandColor(e.target.value)} className="h-6 w-6 cursor-pointer rounded-full border-0 bg-transparent p-0" />
                <input
                  type="text"
                  value={brandColor}
                  onChange={(e) => setBrandColor(e.target.value)}
                  aria-label="Hex colour"
                  className="w-16 bg-transparent font-mono uppercase text-slate-900 focus:outline-none"
                />
              </label>
            </div>
            <p className="text-xs text-slate-500">Used to tell this client apart on the All clients calendar.</p>
          </section>

        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 px-6 py-3">
          <button type="button" onClick={onClose} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {saving ? "Adding..." : "Add client"}
          </button>
        </div>
      </form>
    </div>
  );
}
