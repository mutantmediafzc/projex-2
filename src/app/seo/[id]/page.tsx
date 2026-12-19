"use client";

import { useEffect, useState, use, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import ArticleCalendar from "./ArticleCalendar";
import SeoKpis from "./SeoKpis";
import SeoReports from "./SeoReports";
import ClientAccess from "@/app/social-media/[id]/ClientAccess";
import StrategyLinkManager from "@/app/social-media/[id]/StrategyLinkManager";
import TeamAssignments, { type RoleGroup } from "@/app/social-media/[id]/TeamAssignments";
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
};

const TABS = [
  { id: "team", label: "Team", icon: TeamIcon },
  { id: "articles", label: "Articles & PR", icon: CalendarIcon },
  { id: "analytics", label: "Strategies & KPIs", icon: ChartIcon },
  { id: "quarterly", label: "Reports", icon: ReportIcon },
  { id: "client", label: "Share Calendar", icon: LinkIcon },
];

function CalendarIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  );
}

function ChartIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 3v18h18" />
      <path d="M18 17V9" />
      <path d="M13 17V5" />
      <path d="M8 17v-3" />
    </svg>
  );
}

function LinkIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  );
}

function ReportIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
      <polyline points="10 9 9 9 8 9" />
    </svg>
  );
}

function TeamIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}


/** The roles that matter on an SEO & GEO account. */
const SEO_TEAM: RoleGroup[] = [
  { title: "Client and project", keys: ["project_manager_ids", "account_manager_ids"] },
  { title: "SEO & content", keys: ["website_blogs_specialist_ids", "content_creator_ids"] },
];
const SEO_ROLE_TEXT = {
  website_blogs_specialist_ids: { label: "Technical SEO & GEO", description: "Owns keywords, technical and on-page SEO, and GEO" },
  content_creator_ids: { label: "Content Writing", description: "Writes the articles and press releases" },
};

export default function SeoClientPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const router = useRouter();
  const { role, userId, loading: roleLoading } = useUserRole();
  const isAdmin = role === "admin";
  // Admins (and HR) see every client; everyone else only clients they are on the team for, as on the list.
  const seesAllClients = role === "admin" || role === "hr";
  const [project, setProject] = useState<SocialProject | null>(null);
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("articles");
  const [isEditingName, setIsEditingName] = useState(false);
  const [editedName, setEditedName] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showPlatforms, setShowPlatforms] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showPlatforms) return;
    function onPointer(event: MouseEvent) {
      if (!settingsRef.current?.contains(event.target as Node)) setShowPlatforms(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setShowPlatforms(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [showPlatforms]);

  async function loadProject() {
    setLoading(true);
    const { data, error } = await supabaseClient
      .from("social_projects")
      .select(`
        id, name, description, brand_color, logo_url, status, platforms, created_at,
        service,
        company:companies(id, name, logo_url),
        project_manager_ids, account_manager_ids, creative_team_lead_ids, creative_ids, videographer_ids,
        social_media_specialist_ids, performance_marketer_ids, email_whatsapp_specialist_ids,
        website_blogs_specialist_ids, content_creator_ids, production_traffic_coordinator_ids
      `)
      .eq("id", resolvedParams.id)
      .eq("service", "seo")
      .maybeSingle();

    if (!error && data) {
      const proj = {
        ...data,
        platforms: data.platforms || [],
        company: Array.isArray(data.company) ? data.company[0] || null : data.company,
      } as SocialProject;
      setProject(proj);
      const row = data as unknown as Record<string, unknown>;
      setTeamIds(
        Object.keys(row)
          .filter((key) => key.endsWith("_ids"))
          .flatMap((key) => (Array.isArray(row[key]) ? (row[key] as string[]) : [])),
      );
      setEditedName(proj.name);
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadProject();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedParams.id]);

  async function saveProjectName() {
    if (!project || !editedName.trim()) return;
    const { error } = await supabaseClient
      .from("social_projects")
      .update({ name: editedName.trim() })
      .eq("id", project.id);
    if (!error) {
      setProject({ ...project, name: editedName.trim() });
      setIsEditingName(false);
    }
  }

  async function updateProjectStatus(newStatus: string) {
    if (!project) return;
    const { error } = await supabaseClient
      .from("social_projects")
      .update({ status: newStatus })
      .eq("id", project.id);
    if (!error) {
      setProject({ ...project, status: newStatus });
    }
  }

  async function handleDeleteCalendar() {
    if (!project) return;
    setDeleting(true);
    try {
      // First delete this client's articles
      await supabaseClient
        .from("website_blogs")
        .delete()
        .eq("project_id", project.id);
      
      // Unlink this calendar from any projects that reference it
      await supabaseClient
        .from("projects")
        .update({ social_calendar_id: null })
        .eq("social_calendar_id", project.id);
      
      // Then delete the social project itself
      const { error } = await supabaseClient
        .from("social_projects")
        .delete()
        .eq("id", project.id);
      
      if (!error) {
        router.push("/seo");
      }
    } catch (err) {
      console.error("Failed to delete calendar:", err);
    }
    setDeleting(false);
  }

  if (loading || roleLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-olive border-t-transparent" />
      </div>
    );
  }

  if (project && !seesAllClients && !(userId && teamIds.includes(userId))) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center p-4 text-center">
        <h1 className="mb-2 text-xl font-semibold text-slate-900">You&apos;re not on this client&apos;s team</h1>
        <p className="mb-4 text-sm text-slate-500">Ask an admin to add you to {project.name} if you need its articles.</p>
        <Link href="/seo" className="font-semibold text-brand-olive hover:underline">
          Back to SEO &amp; GEO
        </Link>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center p-4">
        <h1 className="mb-2 text-xl font-semibold text-slate-900">Client not found</h1>
        <Link href="/seo" className="font-semibold text-brand-olive hover:underline">
          Back to SEO &amp; GEO
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      {/* Header */}
      <div className="px-4 pt-4 sm:px-6 lg:px-8">
        <div className="mb-3 flex items-center gap-2 text-sm">
          <Link href="/seo" className="text-slate-500 hover:text-brand-olive">
            SEO &amp; GEO
          </Link>
          <span className="text-slate-300">/</span>
          <span className="text-slate-900">{project.name}</span>
        </div>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {project.company?.logo_url ? (
              <Image
                src={project.company.logo_url}
                alt=""
                width={48}
                height={48}
                className="h-12 w-12 rounded-xl border border-slate-200 bg-white object-contain p-0.5"
              />
            ) : (
              <div 
                className="flex h-12 w-12 items-center justify-center rounded-xl text-white font-bold text-lg"
                style={{ background: project.brand_color || '#66683F' }}
              >
                {project.name.charAt(0)}
              </div>
            )}
            <div className="flex-1">
              {isEditingName ? (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={editedName}
                    onChange={(e) => setEditedName(e.target.value)}
                    className="text-2xl font-semibold text-slate-900 border border-slate-300 rounded-lg px-2 py-1 focus:border-brand-olive focus:outline-none"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter") saveProjectName();
                      if (e.key === "Escape") { setIsEditingName(false); setEditedName(project.name); }
                    }}
                  />
                  <button onClick={saveProjectName} className="p-1.5 rounded-lg bg-green-100 text-green-600 hover:bg-green-200">
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 13l4 4L19 7"/></svg>
                  </button>
                  <button onClick={() => { setIsEditingName(false); setEditedName(project.name); }} className="p-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200">
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 group">
                  <h1 className="text-2xl font-semibold text-slate-900">{project.name}</h1>
                  <button 
                    onClick={() => setIsEditingName(true)} 
                    className="p-1.5 rounded-lg text-slate-400 hover:text-brand-olive hover:bg-brand-olive-tint opacity-0 group-hover:opacity-100 transition-opacity"
                    title="Edit project name"
                  >
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                  </button>
                </div>
              )}
              <p className="text-sm text-slate-500">{project.company?.name}</p>
            </div>
          </div>

          <div ref={settingsRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setShowPlatforms(!showPlatforms);
              }}
              aria-expanded={showPlatforms}
              className={`inline-flex h-9 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors ${
                showPlatforms ? "border-brand-olive bg-brand-olive-tint text-brand-brown" : "border-slate-300 bg-white text-slate-900 hover:bg-slate-50"
              }`}
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
              Settings
            </button>

            {showPlatforms && (
              <div className="absolute right-0 top-11 z-50 w-80 rounded-2xl border border-slate-200 bg-white shadow-xl">
                <div className="border-b border-slate-200 px-4 py-3">
                  <p className="text-sm font-semibold text-slate-900">Client settings</p>
                  <p className="text-xs text-slate-500">Status saves as soon as you pick it.</p>
                </div>

                <div className="space-y-5 px-4 py-4">
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-900">Status</p>
                    <div className="grid grid-cols-3 overflow-hidden rounded-lg border border-slate-300">
                      {(["active", "paused", "completed"] as const).map((value) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => void updateProjectStatus(value)}
                          aria-pressed={project.status === value}
                          className={`h-9 text-sm font-medium capitalize ${
                            project.status === value ? "bg-brand-olive text-white" : "bg-white text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          {value}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-500">Paused and completed clients move off the Active list.</p>
                  </div>

                </div>

                {isAdmin && (
                  <div className="border-t border-slate-200 px-4 py-3">
                    <button
                      type="button"
                      onClick={() => {
                        setShowPlatforms(false);
                        setShowDeleteConfirm(true);
                      }}
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-rose-600 hover:text-rose-700"
                    >
                      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                        <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
                      </svg>
                      Delete this client
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="mt-5 flex gap-1 overflow-x-auto border-b border-slate-200 scrollbar-hide overflow-y-hidden">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`-mb-px flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <tab.icon />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      <div className="px-4 py-5 sm:px-6 lg:px-8">
        {activeTab === "team" && <TeamAssignments projectId={project.id} groups={SEO_TEAM} roleText={SEO_ROLE_TEXT} />}
        {activeTab === "articles" && (
          <ArticleCalendar client={{ id: project.id, name: project.name, brand_color: project.brand_color, logo_url: project.company?.logo_url || project.logo_url }} />
        )}
        {activeTab === "analytics" && (
          <div className="space-y-6">
            <SeoKpis projectId={project.id} />
            <StrategyLinkManager projectId={project.id} projectName={project.name} />
          </div>
        )}
        {activeTab === "quarterly" && <SeoReports projectId={project.id} />}
        {activeTab === "client" && <ClientAccess projectId={project.id} projectName={project.name} viewPath="/seo/view" itemNoun="article" />}
      </div>

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-100">
              <svg className="h-6 w-6 text-red-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-slate-900">Delete this client?</h3>
            <p className="mt-2 text-sm text-slate-600">
              This permanently deletes <strong>{project.name}</strong> from SEO &amp; GEO with all its articles. It can&apos;t be undone.
            </p>
            <div className="mt-6 flex gap-3">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                disabled={deleting}
                className="flex-1 rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteCalendar}
                disabled={deleting}
                className="flex flex-1 items-center justify-center gap-2 rounded-full bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deleting ? (
                  <>
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                    Deleting...
                  </>
                ) : (
                  "Delete client"
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
