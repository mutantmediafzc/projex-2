"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { supabaseClient } from "@/lib/supabaseClient";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import { ARTICLE_STATUSES } from "@/lib/seoArticles";
import UserAvatar from "@/components/UserAvatar";

type SocialProject = {
  id: string;
  name: string;
  calendar_name?: string | null;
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
  website_blogs_specialist_ids?: string[] | null;
  content_creator_ids?: string[] | null;
};

type TeamUser = { id: string; full_name: string | null; avatar_url: string | null };

/** The people on the account: Technical SEO & GEO, then SEO Content Writing. */
function TeamStack({ project, users }: { project: SocialProject; users: Map<string, TeamUser> }) {
  const roles = [
    { label: "Technical SEO & GEO", ids: project.website_blogs_specialist_ids ?? [] },
    { label: "SEO Content Writing", ids: project.content_creator_ids ?? [] },
  ];
  const seen = new Set<string>();
  const people: { user: TeamUser; roles: string[] }[] = [];
  for (const role of roles) {
    for (const id of role.ids) {
      const user = users.get(id);
      if (!user) continue;
      if (seen.has(id)) {
        people.find((entry) => entry.user.id === id)?.roles.push(role.label);
        continue;
      }
      seen.add(id);
      people.push({ user, roles: [role.label] });
    }
  }
  if (people.length === 0) return <span className="text-slate-400">No one assigned</span>;
  return (
    <div className="flex -space-x-2">
      {people.map(({ user, roles: userRoles }) => (
        <span key={user.id} title={`${user.full_name ?? "Team member"} · ${userRoles.join(", ")}`} className="relative rounded-full">
          <UserAvatar name={user.full_name} url={user.avatar_url} size="h-9 w-9 text-xs" ringed />
        </span>
      ))}
    </div>
  );
}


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

/** The calendar's own name if set, else the client name from Companies (not the legal name), else the list's own name. */
function clientName(project: SocialProject) {
  return project.calendar_name?.trim() || project.company?.name || project.name;
}

function ClientLogo({ project }: { project: SocialProject }) {
  const logo = project.logo_url || project.company?.logo_url;
  if (logo) {
    return (
      <span className="relative flex h-9 w-9 shrink-0 overflow-hidden rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] bg-white">
        <Image src={logo} alt="" fill sizes="36px" className="object-cover" />
      </span>
    );
  }
  const initials = clientName(project)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
  return (
    <span
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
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
  const [posts, setPosts] = useState<PostRow[]>([]);
  const [users, setUsers] = useState<Map<string, TeamUser>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusKey>("active");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");

  const window_ = useMemo(() => timeWindow(), []);

  useEffect(() => {
    if (roleLoading) return;
    let active = true;
    async function load() {
      const [projectsRes, postsRes, usersRes] = await Promise.all([
        supabaseClient
          .from("social_projects")
          .select(
            `id, name, calendar_name, description, brand_color, logo_url, status, platforms, created_at,
            company:companies(id, name, logo_url),
            project_manager_ids, account_manager_ids, creative_team_lead_ids, creative_ids, videographer_ids,
            social_media_specialist_ids, performance_marketer_ids, email_whatsapp_specialist_ids,
            website_blogs_specialist_ids, content_creator_ids, production_traffic_coordinator_ids`,
          )
          .eq("service", "seo")
          .order("name", { ascending: true }),
        supabaseClient.from("website_blogs").select("project_id, scheduled_date, status"),
        supabaseClient.from("users").select("id, full_name, avatar_url"),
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
      setPosts((postsRes.data ?? []) as PostRow[]);
      setUsers(new Map(((usersRes.data ?? []) as TeamUser[]).map((user) => [user.id, user])));
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [roleLoading, userId, isAdmin]);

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
      (project) => !term || [project.name, project.calendar_name, project.company?.name, project.description].filter(Boolean).join(" ").toLowerCase().includes(term),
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
        .sort((a, b) => (sortDirection === "asc" ? clientName(a).localeCompare(clientName(b)) : clientName(b).localeCompare(clientName(a)))),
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
                <th className={th}>Team</th>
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
                    <td colSpan={7} className="border-b border-slate-100 px-4 py-3">
                      <div className="h-4 w-1/2 animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : visible.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-slate-500">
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
                              {clientName(project)}
                            </Link>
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
                      <td className={td}>
                        <TeamStack project={project} users={users} />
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

    </div>
  );
}
