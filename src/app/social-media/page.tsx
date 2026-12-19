"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { supabaseClient } from "@/lib/supabaseClient";
import { useUserRole } from "@/app/profile/hooks/useUserRole";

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

const PLATFORM_ICONS: Record<string, { icon: React.ReactNode; color: string }> = {
  instagram: {
    icon: (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
      </svg>
    ),
    color: "from-pink-500 to-purple-600",
  },
  linkedin: {
    icon: (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
        <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/>
      </svg>
    ),
    color: "from-blue-600 to-blue-700",
  },
  tiktok: {
    icon: (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
        <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z"/>
      </svg>
    ),
    color: "from-gray-900 to-gray-700",
  },
  x: {
    icon: (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
      </svg>
    ),
    color: "from-gray-900 to-black",
  },
  facebook: {
    icon: (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
        <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
      </svg>
    ),
    color: "from-blue-600 to-blue-500",
  },
  youtube: {
    icon: (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
        <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
      </svg>
    ),
    color: "from-red-600 to-red-500",
  },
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

/** Post workflow stages grouped the way the teams talk about them (labels match the client calendar). */
const STAGES: { key: string; label: string; statuses: string[]; chip: string }[] = [
  { key: "production", label: "Production", statuses: ["production"], chip: "bg-orange-50 text-orange-700 ring-orange-200" },
  { key: "creative", label: "Creative", statuses: ["creatives_approval", "creative_approval"], chip: "bg-blue-50 text-blue-700 ring-blue-200" },
  { key: "approval", label: "Copy & approval", statuses: ["captions", "final_approval"], chip: "bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-200" },
  { key: "scheduled", label: "Scheduled", statuses: ["for_publishing"], chip: "bg-green-50 text-green-700 ring-green-200" },
];

type PostRow = { project_id: string; scheduled_date: string | null; workflow_status: string | null };
type ClientStats = { stages: Record<string, number>; monthTotal: number; monthLive: number; nextPost: string | null };

/** Month window and today as ISO strings (module helper keeps render pure). */
function timeWindow() {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return { monthStart: monthStart.toISOString(), nextMonth: nextMonth.toISOString(), today: today.toISOString(), monthName: now.toLocaleDateString("en-GB", { month: "long" }) };
}

function formatDay(value: string) {
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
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

export default function SocialMediaPage() {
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
          .order("name", { ascending: true }),
        supabaseClient.from("companies").select("id, name, logo_url").order("name"),
        supabaseClient.from("social_posts").select("project_id, scheduled_date, workflow_status"),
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
    const totals: Record<string, number> = Object.fromEntries(STAGES.map((stage) => [stage.key, 0]));
    const visibleIds = new Set(projects.filter((project) => project.status !== "completed").map((project) => project.id));
    posts.forEach((post) => {
      const entry = (byProject[post.project_id] ??= { stages: {}, monthTotal: 0, monthLive: 0, nextPost: null });
      const stage = STAGES.find((item) => item.statuses.includes(post.workflow_status || ""));
      if (stage) {
        entry.stages[stage.key] = (entry.stages[stage.key] || 0) + 1;
        if (visibleIds.has(post.project_id)) totals[stage.key] += 1;
      }
      const date = post.scheduled_date;
      if (date && date >= window_.monthStart && date < window_.nextMonth) {
        entry.monthTotal += 1;
        if (post.workflow_status === "published") entry.monthLive += 1;
      }
      if (date && date >= window_.today && post.workflow_status !== "published" && (!entry.nextPost || date < entry.nextPost)) entry.nextPost = date;
    });
    return { byProject, totals };
  }, [posts, projects, window_]);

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

  async function downloadAllReports() {
    try {
      // Fetch all subscriptions
      const { data: subscriptions } = await supabaseClient
        .from("project_subscriptions")
        .select(`
          id, name, amount, start_month, start_year, end_month, end_year,
          project:social_projects(id, name)
        `)
        .order("start_year", { ascending: false })
        .order("start_month", { ascending: false });

      // Fetch all boosted posts only (never organic)
      const { data: boostedPosts } = await supabaseClient
        .from("social_posts")
        .select(`
          id, subject, caption, platforms, post_type, platform_budgets, scheduled_date,
          project:social_projects(id, name)
        `)
        .eq("post_type", "boosted")
        .order("scheduled_date", { ascending: true });

      const months = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

      // Create subscriptions CSV
      const subHeaders = ["Project", "Subscription Name", "Amount", "Start Month", "Start Year", "End Month", "End Year"];
      const subRows = (subscriptions || []).map((sub: any) => [
        sub.project?.name || "Unknown",
        sub.name,
        sub.amount?.toFixed(2) || "0.00",
        months[sub.start_month] || sub.start_month,
        sub.start_year,
        months[sub.end_month] || sub.end_month,
        sub.end_year,
      ]);
      const subCsvContent = [
        subHeaders.join(","),
        ...subRows.map((row: any) => row.map((cell: any) => `"${cell}"`).join(",")),
      ].join("\n");

      // Create boost report CSV — columns: Account, Subject, Date, Platform, Amount (AED)
      // One row per platform per post (e.g. boosted on IG + TikTok = 2 rows)
      const boostHeaders = ["Account", "Subject", "Date", "Platform", "Amount (AED)"];
      const boostRows: string[] = [];

      for (const post of (boostedPosts || []) as any[]) {
        const budgets = post.platform_budgets || {};
        const accountName = (post.project?.name || "Unknown").replace(/"/g, '""');
        const subject = (post.subject || post.caption?.slice(0, 50) || "Untitled").replace(/"/g, '""');
        const dateStr = post.scheduled_date
          ? new Date(post.scheduled_date).toLocaleDateString("en-GB")
          : "";
        const platforms: string[] = post.platforms || [];

        if (platforms.length === 0) {
          boostRows.push([`"${accountName}"`, `"${subject}"`, `"${dateStr}"`, "", "0.00"].join(","));
        } else {
          for (const platform of platforms) {
            const amount = Number(budgets[platform] || 0);
            boostRows.push([
              `"${accountName}"`,
              `"${subject}"`,
              `"${dateStr}"`,
              `"${platform.charAt(0).toUpperCase() + platform.slice(1)}"`,
              amount.toFixed(2),
            ].join(","));
          }
        }
      }

      const grandTotal = (boostedPosts || []).reduce((sum: number, post: any) => {
        return sum + Object.values(post.platform_budgets || {}).reduce((s: number, v: any) => s + (Number(v) || 0), 0);
      }, 0);
      boostRows.push("");
      boostRows.push([`"TOTAL"`, `"${(boostedPosts || []).length} boosted posts"`, "", "", grandTotal.toFixed(2)].join(","));

      const boostCsvContent = [boostHeaders.join(","), ...boostRows].join("\n");

      // Download both CSVs
      const date = new Date().toISOString().split("T")[0];
      
      // Subscriptions CSV
      const subBlob = new Blob([subCsvContent], { type: "text/csv;charset=utf-8;" });
      const subLink = document.createElement("a");
      subLink.href = URL.createObjectURL(subBlob);
      subLink.download = `all_subscriptions_${date}.csv`;
      subLink.click();

      // Boost CSV
      setTimeout(() => {
        const boostBlob = new Blob([boostCsvContent], { type: "text/csv;charset=utf-8;" });
        const boostLink = document.createElement("a");
        boostLink.href = URL.createObjectURL(boostBlob);
        boostLink.download = `all_boost_spent_${date}.csv`;
        boostLink.click();
      }, 500);

    } catch (err) {
      console.error("Error downloading reports:", err);
      alert("Failed to download reports. Please try again.");
    }
  }

  const th = "whitespace-nowrap border-b border-slate-200 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-900";
  const td = "border-b border-slate-100 px-4 py-2.5";

  return (
    <div className="space-y-4">
      {/* Title */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-semibold text-slate-900">Social Media</h1>
          <span className="text-lg text-slate-400">{loading ? "" : counts.active}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void downloadAllReports()}
            className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50"
          >
            Download reports
          </button>
          <button
            type="button"
            onClick={() => setShowNewProjectModal(true)}
            className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50"
          >
            Add a client
          </button>
          <Link
            href="/social-media/calendar"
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

      {/* Pipeline across active and paused clients, for the creative team */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {STAGES.map((stage) => (
          <Link
            key={stage.key}
            href="/social-media/calendar"
            className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 transition-colors hover:border-brand-olive"
          >
            <span className="text-sm text-slate-600">{stage.label}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ring-1 ring-inset ${stage.chip}`}>{loading ? "-" : stats.totals[stage.key]}</span>
          </Link>
        ))}
      </div>

      {/* Status tabs */}
      <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200">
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
        <p className="text-sm text-slate-500">Open a client to go to their content calendar. Post counts for {window_.monthName} include every stage.</p>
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
                <th className={th}>Platforms</th>
                <th className={th}>{window_.monthName}</th>
                <th className={`${th} min-w-[340px]`}>In the pipeline</th>
                <th className={th}>Next post</th>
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
                    {projects.length === 0 && !isAdmin ? "You're not on the team for any social media client yet." : "No clients here."}
                  </td>
                </tr>
              ) : (
                visible.map((project) => {
                  const clientStats = stats.byProject[project.id];
                  const pipeline = STAGES.filter((stage) => (clientStats?.stages[stage.key] || 0) > 0);
                  return (
                    <tr key={project.id} onClick={() => router.push(`/social-media/${project.id}`)} className="group cursor-pointer hover:bg-slate-50">
                      <td className="sticky left-0 z-10 border-b border-r border-slate-200 bg-white px-4 py-2.5 group-hover:bg-slate-50">
                        <div className="flex items-center gap-3">
                          <ClientLogo project={project} />
                          <div className="min-w-0">
                            <Link
                              href={`/social-media/${project.id}`}
                              onClick={(event) => event.stopPropagation()}
                              className="block truncate font-medium text-slate-900 hover:underline"
                            >
                              {project.name}
                            </Link>
                            <span className="block truncate text-xs text-slate-500">{project.company?.name || "No company linked"}</span>
                          </div>
                        </div>
                      </td>
                      <td className={td}>
                        <div className="flex items-center gap-1.5 text-slate-500">
                          {project.platforms.length === 0 ? (
                            <span className="text-slate-400">None</span>
                          ) : (
                            project.platforms.map((platform) => {
                              const meta = PLATFORM_ICONS[platform.toLowerCase()];
                              return (
                                <span key={platform} title={platform} className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-100 [&_svg]:h-3.5 [&_svg]:w-3.5">
                                  {meta ? meta.icon : platform.slice(0, 2)}
                                </span>
                              );
                            })
                          )}
                        </div>
                      </td>
                      <td className={`${td} whitespace-nowrap text-slate-700`}>
                        {clientStats?.monthTotal ? (
                          <>
                            {clientStats.monthTotal} {clientStats.monthTotal === 1 ? "post" : "posts"}
                            <span className="text-slate-400"> · {clientStats.monthLive} live</span>
                          </>
                        ) : (
                          <span className="text-slate-400">No posts</span>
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
                        <span className="text-sm font-semibold text-brand-olive group-hover:underline">Open calendar →</span>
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
  const [brandColor, setBrandColor] = useState("#ec4899");
  const [platforms, setPlatforms] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const togglePlatform = (platform: string) => {
    setPlatforms((prev) =>
      prev.includes(platform)
        ? prev.filter((p) => p !== platform)
        : [...prev, platform]
    );
  };

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !companyId) {
      setError("Project name and company are required");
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
          platforms: platforms,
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

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 p-6">
          <h2 className="text-lg font-semibold text-slate-900">Add a social media client</h2>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6">
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-600">
              {error}
            </div>
          )}

          {/* Company selector */}
          <div className="mb-4">
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Company <span className="text-red-500">*</span>
            </label>
            <select
              value={companyId}
              onChange={(e) => setCompanyId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-pink-300 focus:outline-none focus:ring-2 focus:ring-pink-500/20"
              required
            >
              <option value="">Select a company</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>
          </div>

          {/* Project name */}
          <div className="mb-4">
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Project Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Q1 2025 Social Campaign"
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-pink-300 focus:outline-none focus:ring-2 focus:ring-pink-500/20"
              required
            />
          </div>

          {/* Description */}
          <div className="mb-4">
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Description
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief description of the project..."
              rows={3}
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-pink-300 focus:outline-none focus:ring-2 focus:ring-pink-500/20 resize-none"
            />
          </div>

          {/* Brand Color */}
          <div className="mb-4">
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Brand Color
            </label>
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={brandColor}
                onChange={(e) => setBrandColor(e.target.value)}
                className="h-10 w-16 cursor-pointer rounded-lg border border-slate-200"
              />
              <input
                type="text"
                value={brandColor}
                onChange={(e) => setBrandColor(e.target.value)}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 uppercase focus:border-pink-300 focus:outline-none focus:ring-2 focus:ring-pink-500/20"
              />
            </div>
          </div>

          {/* Platforms */}
          <div className="mb-6">
            <label className="mb-2 block text-sm font-medium text-slate-700">
              Platforms
            </label>
            <div className="flex flex-wrap gap-2">
              {Object.entries(PLATFORM_ICONS).map(([platform, data]) => (
                <button
                  key={platform}
                  type="button"
                  onClick={() => togglePlatform(platform)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-all ${
                    platforms.includes(platform)
                      ? `border-transparent bg-gradient-to-r ${data.color} text-white shadow-lg`
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                  }`}
                >
                  {data.icon}
                  <span className="capitalize">{platform}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-fuchsia-600 px-5 py-2.5 text-sm font-medium text-white shadow-lg shadow-pink-500/25 transition-all hover:from-pink-600 hover:to-fuchsia-700 disabled:opacity-50"
            >
              {saving ? (
                <>
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  Creating...
                </>
              ) : (
                "Add client"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
