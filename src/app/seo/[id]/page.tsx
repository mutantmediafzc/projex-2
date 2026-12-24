"use client";

import { useEffect, useState, use, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import EditableCalendarName from "@/components/EditableCalendarName";
import ArticleCalendar from "./ArticleCalendar";
import SeoKpis from "./SeoKpis";
import SeoReports from "./SeoReports";
import TechnicalChecks from "./TechnicalChecks";
import SeoSettings from "./SeoSettings";
import ClientAccess from "@/app/social-media/[id]/ClientAccess";
import StrategyLinkManager from "@/app/social-media/[id]/StrategyLinkManager";
import { useUserRole } from "@/app/profile/hooks/useUserRole";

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
};

const TABS = [
  { id: "articles", label: "Articles & PR", icon: CalendarIcon },
  { id: "technical", label: "Technical Checks", icon: ChecklistIcon },
  { id: "analytics", label: "Strategies & KPIs", icon: ChartIcon },
  { id: "quarterly", label: "Reports", icon: ReportIcon },
  { id: "client", label: "Share Calendar", icon: LinkIcon },
  { id: "settings", label: "Settings", icon: GearIcon },
];

function GearIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  );
}

function ChecklistIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 6h11M9 12h11M9 18h11" />
      <path d="m3 6 1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17" />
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


/** The roles that matter on an SEO & GEO account. */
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
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState(() => (TABS.some((t) => t.id === searchParams.get("tab")) ? (searchParams.get("tab") as string) : "articles"));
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
        id, name, calendar_name, description, brand_color, logo_url, status, platforms, created_at,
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
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadProject();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedParams.id]);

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
        <p className="mb-4 text-sm text-slate-500">Ask an admin to add you to {project.company?.name || project.name} if you need its articles.</p>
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

  // The client name from Companies (not the legal name), like on the list.
  const companyName = project.company?.name || project.name;
  // The calendar's own title (editable next to the logo), else the company name.
  const clientName = project.calendar_name?.trim() || companyName;

  return (
    <div className="min-h-screen">
      {/* Header */}
      <div className="px-4 pt-4 sm:px-6 lg:px-8">
        <div className="mb-3 flex items-center gap-2 text-sm">
          <Link href="/seo" className="text-slate-500 hover:text-brand-olive">
            SEO &amp; GEO
          </Link>
          <span className="text-slate-300">/</span>
          <span className="text-slate-900">{clientName}</span>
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
                {clientName.charAt(0)}
              </div>
            )}
            <div className="flex-1">
              <EditableCalendarName table="social_projects" id={project.id} value={project.calendar_name ?? null} fallback={companyName} onSaved={(v) => setProject({ ...project, calendar_name: v })} />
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
                  <p className="text-sm font-semibold text-slate-900">Calendar settings</p>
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
                    <p className="mt-1.5 text-[11px] text-slate-500">Paused and completed calendars move off the Active list.</p>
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
                      Delete this calendar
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
        {activeTab === "articles" && (
          <ArticleCalendar client={{ id: project.id, name: clientName, brand_color: project.brand_color, logo_url: project.company?.logo_url || project.logo_url }} />
        )}
        {activeTab === "technical" && <TechnicalChecks clientId={project.id} />}
        {activeTab === "analytics" && (
          <div className="space-y-6">
            <SeoKpis projectId={project.id} />
            <StrategyLinkManager projectId={project.id} projectName={clientName} />
          </div>
        )}
        {activeTab === "quarterly" && <SeoReports projectId={project.id} clientName={clientName} />}
        {activeTab === "settings" && <SeoSettings clientId={project.id} />}
        {activeTab === "client" && <ClientAccess projectId={project.id} projectName={clientName} viewPath="/seo/view" itemNoun="article" />}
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
            <h3 className="text-lg font-semibold text-slate-900">Delete this calendar?</h3>
            <p className="mt-2 text-sm text-slate-600">
              This permanently deletes <strong>{clientName}</strong> from SEO &amp; GEO with all its articles. It can&apos;t be undone.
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
