"use client";

import SocialTargets from "./SocialTargets";
import { formatTime12 } from "@/lib/social/time";
import { useState, useEffect } from "react";
import ScrollMonths from "@/components/ScrollMonths";
import { useSearchParams } from "next/navigation";
import OverdueBadge, { OVERDUE_CARD, isOverdue } from "@/components/OverdueBadge";
import { supabaseClient } from "@/lib/supabaseClient";
import PostModal from "./PostModal";
import { PLATFORM_ICONS } from "./socialMediaUtils";
import FilterPopover from "@/components/FilterPopover";
import { STAGE_LABELS, stageProblems, type StageKey } from "@/lib/postStageRules";
import { assetPreviewSrc, fallBackToFullImage, isVideoFile } from "@/lib/dropbox";
import { tryCreamProxy } from "@/lib/playable";

// Helper to properly encode image URLs with spaces in path
/** The picture shown on a calendar card: the cover, else the first image of the creative. */
function thumbOf(post: { image_asset_url: string | null; media_urls: { url: string; type: "image" | "video" }[] | null }): string | null {
  return post.image_asset_url || (Array.isArray(post.media_urls) ? post.media_urls.find((m) => m?.type === "image")?.url : null) || null;
}

function getImageUrl(url: string | null): string {
  if (!url) return "";
  // If it's already a full URL (http/https) or a data URL, return as-is
  if (url.startsWith("http") || url.startsWith("data:")) return url;
  // For local paths, ensure spaces are encoded
  return url.split("/").map((segment, i) => i === 0 ? segment : encodeURIComponent(decodeURIComponent(segment))).join("/");
}

type WorkflowStatus = "production" | "creatives_approval" | "creative_approval" | "captions" | "final_approval" | "for_publishing" | "published";

type Post = {
  id: string;
  platforms: string[];
  subject: string | null;
  caption: string | null;
  media_urls: { url: string; type: "image" | "video" }[];
  scheduled_date: string | null;
  scheduled_time: string | null;
  status: "draft" | "pending" | "approved" | "published";
  workflow_status: WorkflowStatus;
  auto_publish?: boolean | null;
  publish_results?: Record<string, { status: "published" | "failed" | "removed" | "processing"; url?: string | null; error?: string; at: string }> | null;
  hashtags: string[];
  post_type: "organic" | "boosted";
  content_type: string | null;
  image_asset_url: string | null;
  video_url: string | null;
  first_comment: string | null;
  shoot_status: "pending" | "scheduled" | "completed" | "cancelled";
  shoot_date: string | null;
  shoot_time: string | null;
  shoot_count: number;
  raw_assets_link: string | null;
  shoot_notes: string | null;
  creative_notes: string | null;
  danote_board_id: string | null;
  platform_budgets: Record<string, number>;
  published_urls: Record<string, string>;
  assigned_creative_ids: string[];
  created_at: string;
};

type Props = {
  projectId: string;
  projectName?: string;
  platforms: string[];
  brandColor: string | null;
  company?: { id: string; name: string | null; logo_url: string | null } | null;
};

const WORKFLOW_COLORS: Record<WorkflowStatus, { bg: string; text: string; border: string; dot: string }> = {
  production: { bg: "bg-orange-100", text: "text-orange-700", border: "border-orange-300", dot: "bg-orange-500" },
  creatives_approval: { bg: "bg-blue-100", text: "text-blue-700", border: "border-blue-300", dot: "bg-blue-500" },
  creative_approval: { bg: "bg-amber-100", text: "text-amber-700", border: "border-amber-300", dot: "bg-amber-500" },
  captions: { bg: "bg-slate-100", text: "text-slate-700", border: "border-slate-300", dot: "bg-slate-500" },
  final_approval: { bg: "bg-purple-100", text: "text-purple-700", border: "border-purple-300", dot: "bg-purple-500" },
  for_publishing: { bg: "bg-green-100", text: "text-green-700", border: "border-green-300", dot: "bg-green-500" },
  published: { bg: "bg-emerald-100", text: "text-emerald-700", border: "border-emerald-300", dot: "bg-emerald-500" },
};

const WORKFLOW_LABELS: Record<WorkflowStatus, string> = {
  production: "Shoot",
  creatives_approval: "Designing/Editing",
  creative_approval: "Creative Approval",
  captions: "Copywriting",
  final_approval: "Client Approval",
  for_publishing: "Scheduled",
  published: "Live",
};

// Order of workflow statuses for display
const WORKFLOW_ORDER: WorkflowStatus[] = [
  "production",
  "creatives_approval",
  "creative_approval",
  "captions",
  "final_approval",
  "for_publishing",
  "published",
];

const CONTENT_TYPES = [
  "Reel (9:16)",
  "Reel (9:16) + Story (9:16)",
  "Static Post (4:5)",
  "Static Post (4:5) + Story (9:16)",
  "Story (9:16)",
  "Carousel Post (4:5)",
  "Long-Form Video (16:9)",
];


function isSameDay(date: Date) {
  const today = new Date();
  return date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth() && date.getDate() === today.getDate();
}

export default function ContentCalendar({ projectId, projectName, platforms, brandColor, company }: Props) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"calendar" | "list">("calendar");
  const [currentDate, setCurrentDate] = useState(new Date());
  const [showPostModal, setShowPostModal] = useState(false);
  const [editingPost, setEditingPost] = useState<Post | null>(null);
  const [draggedPost, setDraggedPost] = useState<Post | null>(null);
  const [dragOverDay, setDragOverDay] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [statusFilter, setStatusFilter] = useState<WorkflowStatus | "all">("all");
  const [selectedContentTypes, setSelectedContentTypes] = useState<string[]>([]);
  const [expandedDays, setExpandedDays] = useState<Set<string>>(new Set());
  const [selectedPosts, setSelectedPosts] = useState<Set<string>>(new Set());
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; post: Post } | null>(null);
  const [showBulkEditModal, setShowBulkEditModal] = useState(false);

  useEffect(() => {
    loadPosts();
  }, [projectId]);

  // ?open=<id> (from a notification) opens that post. Watching the address means it also works when the
  // notification is clicked while this calendar is already open, not only on a fresh page load.
  const openParam = useSearchParams().get("open");
  useEffect(() => {
    if (!openParam) return;
    let alive = true;
    void (async () => {
      const { data } = await supabaseClient.from("social_posts").select("*").eq("id", openParam).eq("project_id", projectId).maybeSingle();
      if (!alive) return;
      if (data) {
        setEditingPost(data as Post);
        setShowPostModal(true);
      }
      // Opened once: take ?open off the address so the same notification can open it again later.
      const url = new URL(window.location.href);
      url.searchParams.delete("open");
      window.history.replaceState(window.history.state, "", url.toString());
    })();
    return () => {
      alive = false;
    };
  }, [openParam, projectId]);

  // While a post set to publish automatically is due (from 10 minutes before its time), refresh quietly every
  // 20 seconds so it turns Live on the calendar the moment Cream posts it, without reloading the page.
  useEffect(() => {
    const waiting = () =>
      posts.some((p) => {
        if (!p.auto_publish || p.workflow_status !== "for_publishing" || !p.scheduled_date) return false;
        const due = new Date(`${p.scheduled_date.slice(0, 10)}T${(p.scheduled_time || "09:00").slice(0, 5)}:00+04:00`).getTime();
        return Date.now() >= due - 10 * 60_000 && Date.now() <= due + 60 * 60_000;
      });
    if (!waiting()) return;
    const timer = window.setInterval(() => void refreshPosts(), 20_000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posts]);

  async function refreshPosts() {
    const { data } = await supabaseClient.from("social_posts").select("*").eq("project_id", projectId).order("scheduled_date", { ascending: true });
    if (data) setPosts(data as Post[]);
  }

  async function loadPosts() {
    setLoading(true);
    const { data } = await supabaseClient
      .from("social_posts")
      .select("*")
      .eq("project_id", projectId)
      .order("scheduled_date", { ascending: true });
    if (data) {
      setPosts(data as Post[]);
    }
    setLoading(false);
  }

  async function updatePostDate(postId: string, newDate: Date) {
    await supabaseClient
      .from("social_posts")
      .update({ scheduled_date: newDate.toISOString() })
      .eq("id", postId);
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, scheduled_date: newDate.toISOString() } : p))
    );
  }

  async function duplicatePost(post: Post) {
    const { id, created_at, ...postData } = post;
    const { data, error } = await supabaseClient
      .from("social_posts")
      .insert({
        ...postData,
        project_id: projectId,
        subject: post.subject ? `${post.subject} (Copy)` : "(Copy)",
        status: "draft",
        workflow_status: "production",
      })
      .select()
      .single();
    if (data) {
      setPosts((prev) => [...prev, data as Post]);
    }
    return { data, error };
  }

  async function duplicateSelectedPosts() {
    const postsTodup = posts.filter(p => selectedPosts.has(p.id));
    for (const post of postsTodup) {
      await duplicatePost(post);
    }
    setSelectedPosts(new Set());
    setSelectionMode(false);
  }

  async function bulkUpdatePosts(updates: { scheduled_date?: string; workflow_status?: WorkflowStatus }) {
    // Posts missing what the new stage needs keep their current stage.
    const chosen = posts.filter((p) => selectedPosts.has(p.id));
    const target = updates.workflow_status as StageKey | undefined;
    const blocked = target
      ? chosen.filter((p) => {
          const row = p as unknown as Record<string, unknown>;
          return (
            stageProblems(
              {
                scheduled_date: updates.scheduled_date ?? p.scheduled_date,
                content_type: p.content_type,
                post_type: p.post_type,
                platforms: p.platforms,
                subject: p.subject,
                caption: p.caption,
                requires_shoot: (row.requires_shoot as boolean | null | undefined) ?? null,
                shoot_status: p.shoot_status,
                raw_assets_link: p.raw_assets_link,
                has_creative: Boolean(p.image_asset_url || isVideoFile(p.video_url) || (Array.isArray(p.media_urls) && p.media_urls.length)),
                has_cover: Boolean(p.image_asset_url),
                boost_budget: Object.values(p.platform_budgets || {}).reduce((sum, value) => sum + (Number(value) || 0), 0),
              },
              target,
              p.workflow_status as StageKey,
            ).length > 0
          );
        })
      : [];
    const blockedIds = new Set(blocked.map((p) => p.id));
    const ids = chosen.filter((p) => !blockedIds.has(p.id)).map((p) => p.id);
    if (ids.length) {
      await supabaseClient
        .from("social_posts")
        .update(updates)
        .in("id", ids);
      // History: one line per post that changed stage.
      if (target) {
        const { data: auth } = await supabaseClient.auth.getUser();
        const { data: me } = auth.user ? await supabaseClient.from("users").select("full_name").eq("id", auth.user.id).maybeSingle() : { data: null };
        const actorName = (me as { full_name?: string | null } | null)?.full_name ?? auth.user?.email ?? null;
        const rows = chosen
          .filter((p) => ids.includes(p.id) && p.workflow_status !== target)
          .map((p) => ({ post_id: p.id, actor_user_id: auth.user?.id ?? null, actor_name: actorName, event: "moved", from_status: p.workflow_status, to_status: target, detail: "Bulk edit" }));
        if (rows.length) await supabaseClient.from("social_post_history").insert(rows);
      }
    }
    setPosts((prev) =>
      prev.map((p) => (ids.includes(p.id) ? { ...p, ...updates } : p))
    );
    setBulkNotice(
      blocked.length && target
        ? `${blocked.length} ${blocked.length === 1 ? "post was" : "posts were"} not moved to ${STAGE_LABELS[target]} because ${blocked.length === 1 ? "it is" : "they are"} missing what that stage needs (open the post to see what): ${blocked
            .slice(0, 5)
            .map((p) => p.subject || "Untitled")
            .join(", ")}${blocked.length > 5 ? "…" : ""}`
        : null,
    );
    setSelectedPosts(new Set());
    setSelectionMode(false);
    setShowBulkEditModal(false);
  }

  async function deleteSelectedPosts() {
    if (!confirm(`Delete ${selectedPosts.size} selected post(s)?`)) return;
    const ids = Array.from(selectedPosts);
    await supabaseClient.from("social_posts").delete().in("id", ids);
    setPosts((prev) => prev.filter((p) => !selectedPosts.has(p.id)));
    setSelectedPosts(new Set());
    setSelectionMode(false);
  }

  function togglePostSelection(postId: string) {
    setSelectedPosts((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(postId)) {
        newSet.delete(postId);
      } else {
        newSet.add(postId);
      }
      return newSet;
    });
  }

  function selectAllVisible() {
    setSelectedPosts(new Set(filteredPosts.map(p => p.id)));
  }

  function clearSelection() {
    setSelectedPosts(new Set());
    setSelectionMode(false);
  }

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  // The month on screen: the stage counts match the Social Media list for that month.
  const periodPosts = posts.filter((post) => {
    if (!post.scheduled_date) return false;
    const date = new Date(post.scheduled_date.slice(0, 10) + "T00:00:00");
    return date.getFullYear() === year && date.getMonth() === month;
  });
  const monthLabel = currentDate.toLocaleDateString("en-GB", { month: "long", year: "numeric" });

  const filteredPosts = posts.filter((post) => {
    if (statusFilter !== "all" && post.workflow_status !== statusFilter) return false;
    if (selectedContentTypes.length > 0 && !selectedContentTypes.includes(post.content_type || "")) return false;
    return true;
  });
  const formatOptions = CONTENT_TYPES.map((type) => ({
    value: type,
    label: type,
    count: periodPosts.filter((post) => post.content_type === type && (statusFilter === "all" || post.workflow_status === statusFilter)).length,
  }));
  const hasFilters = statusFilter !== "all" || selectedContentTypes.length > 0;

  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  const getWorkflowStyle = (status: WorkflowStatus | undefined) => {
    return WORKFLOW_COLORS[status || "captions"];
  };

  const daysFor = (y: number, m: number) => {
    const cells: (number | null)[] = [];
    for (let i = 0; i < new Date(y, m, 1).getDay(); i++) cells.push(null);
    for (let d = 1; d <= new Date(y, m + 1, 0).getDate(); d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  };
  const postsForDay = (y: number, m: number, day: number) =>
    filteredPosts
      .filter((post) => {
        if (!post.scheduled_date) return false;
        const d = new Date(post.scheduled_date);
        return d.getFullYear() === y && d.getMonth() === m && d.getDate() === day;
      })
      .sort((a, b) => (a.scheduled_time || "00:00").localeCompare(b.scheduled_time || "00:00"));

  /** One month's grid; the calendar shows the current month and adds the following months as you scroll. */
  const renderMonth = (y: number, m: number) => (
        <div className="overflow-x-auto">
          <div className="min-w-[800px] overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="grid grid-cols-7 border-b border-slate-200 bg-white">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                <div key={day} className="px-2 py-3 text-center text-xs font-semibold uppercase tracking-wide text-slate-900">
                  {day}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {daysFor(y, m).map((day, idx) => {
                const dayPosts = day ? postsForDay(y, m, day) : [];
                const dayKey = `${y}-${m}-${day}`;
                const isToday = day !== null && isSameDay(new Date(y, m, day));
                const expanded = day !== null && expandedDays.has(dayKey);
                return (
                  <div
                    key={idx}
                    className={`min-h-[140px] border-b border-r border-slate-100 p-2 transition-all ${day ? "bg-white" : "bg-slate-50/50"} ${
                      day && dragOverDay === dayKey ? "bg-brand-cream ring-2 ring-inset ring-brand-olive" : ""
                    } ${isDragging ? "cursor-copy" : ""}`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (day) setDragOverDay(dayKey);
                    }}
                    onDragLeave={() => setDragOverDay(null)}
                    onDrop={() => {
                      if (day && draggedPost) {
                        updatePostDate(draggedPost.id, new Date(y, m, day, 10, 0, 0));
                        setDraggedPost(null);
                      }
                      setDragOverDay(null);
                      setIsDragging(false);
                    }}
                  >
                    {day && (
                      <>
                        <div className="mb-1.5 flex items-center justify-between">
                          <span
                            className={`text-sm font-medium ${
                              isToday ? "flex h-7 w-7 items-center justify-center rounded-full bg-brand-olive text-white" : "text-slate-700"
                            }`}
                          >
                            {day}
                          </span>
                          {dayPosts.length > 0 && (
                            <span className="text-[10px] font-medium text-slate-400">
                              {dayPosts.length} post{dayPosts.length > 1 ? "s" : ""}
                            </span>
                          )}
                        </div>
                        <div className="space-y-1">
                          {(expanded ? dayPosts : dayPosts.slice(0, 4)).map((post) => {
                            const style = getWorkflowStyle(post.workflow_status);
                            const isSelected = selectedPosts.has(post.id);
                            const overdue = isOverdue(post.scheduled_date, post.workflow_status === "published");
                            return (
                              <div
                                key={post.id}
                                draggable={!selectionMode}
                                onDragStart={() => {
                                  if (!selectionMode) {
                                    setDraggedPost(post);
                                    setIsDragging(true);
                                  }
                                }}
                                onDragEnd={() => {
                                  setDraggedPost(null);
                                  setDragOverDay(null);
                                  setIsDragging(false);
                                }}
                                onClick={(e) => {
                                  if (selectionMode) {
                                    e.stopPropagation();
                                    togglePostSelection(post.id);
                                  } else {
                                    setEditingPost(post);
                                    setShowPostModal(true);
                                  }
                                }}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  setContextMenu({ x: e.clientX, y: e.clientY, post });
                                }}
                                title={`${post.subject || "No subject"}${post.content_type ? ` · ${post.content_type}` : ""} · ${WORKFLOW_LABELS[post.workflow_status || "captions"]}`}
                                className={`group relative cursor-pointer overflow-hidden rounded-lg border transition-all hover:shadow-md active:cursor-grabbing ${overdue ? OVERDUE_CARD : `${style.border} ${style.bg}`} ${
                                  draggedPost?.id === post.id ? "opacity-50" : ""
                                } ${isSelected ? "ring-2 ring-brand-olive ring-offset-1" : ""}`}
                                style={{ borderLeftWidth: "3px", borderLeftColor: brandColor || "#66683F" }}
                              >
                                {selectionMode && (
                                  <span
                                    className={`absolute left-1 top-1 z-10 flex h-4 w-4 items-center justify-center rounded border-2 ${
                                      isSelected ? "border-brand-olive bg-brand-olive" : "border-slate-300 bg-white/90"
                                    }`}
                                  >
                                    {isSelected && (
                                      <svg className="h-3 w-3 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
                                        <path d="M20 6L9 17l-5-5" />
                                      </svg>
                                    )}
                                  </span>
                                )}
                                <div className="relative h-10 w-full overflow-hidden bg-slate-100">
                                {isVideoFile(post.video_url) && (
                                  <span className="absolute right-1 top-1 z-[1] flex h-4 w-4 items-center justify-center rounded-full bg-black/70 text-white" title="Video">
                                    <svg className="ml-px h-2 w-2" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M6 4l15 8-15 8z" /></svg>
                                  </span>
                                )}
                                                                  {thumbOf(post) ? (
                                    <img
                                      src={assetPreviewSrc(getImageUrl(thumbOf(post)), 256)}
                                      loading="lazy"
                                      alt=""
                                      draggable={false}
                                      className="h-full w-full object-cover"
                                      onError={(e) => {
                                        if (fallBackToFullImage(e.currentTarget, getImageUrl(thumbOf(post))) || tryCreamProxy(e.currentTarget, getImageUrl(thumbOf(post)))) return;
                                        const target = e.target as HTMLImageElement;
                                        target.style.display = "none";
                                        target.nextElementSibling?.classList.remove("hidden");
                                      }}
                                    />
                                  ) : null}
                                  <div className={`absolute inset-0 flex items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 ${thumbOf(post) ? "hidden" : ""}`}>
                                    <span className="flex items-center gap-1 text-[8px] font-medium text-slate-400">
                                      <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                                        <rect x="3" y="3" width="18" height="18" rx="2" />
                                        <circle cx="8.5" cy="8.5" r="1.5" />
                                        <path d="M21 15l-5-5L5 21" />
                                      </svg>
                                      {thumbOf(post) ? "Missing" : isVideoFile(post.video_url) ? "Video" : "No image"}
                                    </span>
                                  </div>
                                </div>
                                <div className="px-1.5 py-1">
                                  <div className="mb-0.5 flex items-center gap-1">
                                    <span className="flex-1 truncate text-[9px] font-medium text-slate-600">
                                      {post.scheduled_time ? formatTime12(post.scheduled_time) : ""}
                                      {post.scheduled_time && post.content_type ? " · " : ""}
                                      {post.content_type ? post.content_type.replace(/ \([^)]*\)/g, "") : ""}
                                    </span>
                                    {overdue && <OverdueBadge />}
                                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dot}`} title={WORKFLOW_LABELS[post.workflow_status || "captions"]} />
                                  </div>
                                  <div className="line-clamp-1 text-[10px] font-medium text-slate-900">{post.subject || post.caption?.slice(0, 30) || "No subject"}</div>
                                </div>
                              </div>
                            );
                          })}
                          {dayPosts.length > 4 && day !== null && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedDays((current) => {
                                  const next = new Set(current);
                                  if (next.has(dayKey)) next.delete(dayKey);
                                  else next.add(dayKey);
                                  return next;
                                })
                              }
                              className="pl-1 text-[11px] font-semibold text-brand-olive hover:underline"
                            >
                              {expanded ? "Show less" : `+${dayPosts.length - 4} more`}
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
  );

  const viewButton = (mode: "calendar" | "list", label: string) => (
    <button
      type="button"
      onClick={() => setViewMode(mode)}
      className={`px-3 py-1.5 text-sm font-medium ${viewMode === mode ? "bg-brand-olive text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Content calendar</h2>
          <p className="text-sm text-slate-500">
            {monthLabel}:{" "}
            <strong className="text-slate-800">
              {periodPosts.length} {periodPosts.length === 1 ? "post" : "posts"}
            </strong>
            . Drag a post to another day to reschedule it.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCurrentDate(new Date(year, month - 1, 1));
              setExpandedDays(new Set());
            }}
            aria-label="Previous month"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
          >
            ←
          </button>
          <span className="min-w-[150px] text-center text-base font-semibold text-slate-900">
            {monthNames[month]} {year}
          </span>
          <button
            type="button"
            onClick={() => {
              setCurrentDate(new Date(year, month + 1, 1));
              setExpandedDays(new Set());
            }}
            aria-label="Next month"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
          >
            →
          </button>
          <button
            type="button"
            onClick={() => {
              setCurrentDate(new Date());
              setExpandedDays(new Set());
            }}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Today
          </button>
          <div className="ml-1 flex overflow-hidden rounded-lg border border-slate-300">
            {viewButton("calendar", "Calendar")}
            {viewButton("list", "List")}
          </div>
        </div>
      </div>

      <SocialTargets projectId={projectId} month={`${year}-${String(month + 1).padStart(2, "0")}`} monthName={monthNames[month]} posts={periodPosts} />

      {/* One card per status for the current period; clicking a card filters the calendar */}
      <div className="flex flex-wrap gap-2">
        {WORKFLOW_ORDER.map((status) => {
          const colors = WORKFLOW_COLORS[status];
          const count = periodPosts.filter((post) => post.workflow_status === status).length;
          const active = statusFilter === status;
          return (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(active ? "all" : status)}
              className={`inline-flex items-center gap-2 rounded-full border bg-white py-1 pl-3 pr-1.5 text-left transition-colors ${
                active ? `${colors.border} ring-1 ring-inset ${colors.border.replace("border-", "ring-")}` : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <span className="flex items-center gap-1.5 whitespace-nowrap text-[13px] text-slate-700">
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${colors.dot}`} />
                {WORKFLOW_LABELS[status]}
              </span>
              <span className={`min-w-[1.375rem] rounded-full px-1.5 text-center text-[11px] font-semibold leading-[1.375rem] ${colors.bg} ${colors.text}`}>{count}</span>
            </button>
          );
        })}
      </div>

      {/* Filters and actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <FilterPopover label="All formats" noun="format" options={formatOptions} selected={selectedContentTypes} onChange={setSelectedContentTypes} />
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSelectedContentTypes([]);
                setStatusFilter("all");
              }}
              className="text-sm font-semibold text-brand-olive hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectionMode(!selectionMode);
              if (selectionMode) clearSelection();
            }}
            className={`h-9 rounded-full border px-4 text-sm font-semibold ${
              selectionMode ? "border-brand-olive bg-brand-olive-tint text-brand-brown" : "border-slate-300 bg-white text-slate-900 hover:bg-slate-50"
            }`}
          >
            {selectionMode ? "Cancel selection" : "Select posts"}
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingPost(null);
              setShowPostModal(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-brown px-4 text-sm font-semibold text-white hover:opacity-90"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M12 5v14M5 12h14" />
            </svg>
            New post
          </button>
        </div>
      </div>

      {bulkNotice && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          <span>{bulkNotice}</span>
          <button type="button" onClick={() => setBulkNotice(null)} className="text-xs font-semibold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Selection actions */}
      {selectionMode && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-brand-olive bg-brand-olive-tint px-4 py-2.5 text-sm text-brand-brown">
          <span className="font-semibold">{selectedPosts.size} selected</span>
          <button type="button" onClick={selectAllVisible} className="font-semibold text-brand-olive hover:underline">
            Select all ({filteredPosts.length})
          </button>
          <span className="flex-1 text-xs text-slate-500">{selectedPosts.size === 0 ? "Click posts to select them." : ""}</span>
          {selectedPosts.size > 0 && (
            <>
              <button type="button" onClick={() => setShowBulkEditModal(true)} className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50">
                Edit
              </button>
              <button type="button" onClick={duplicateSelectedPosts} className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50">
                Duplicate
              </button>
              <button type="button" onClick={deleteSelectedPosts} className="rounded-full bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700">
                Delete
              </button>
            </>
          )}
        </div>
      )}

      {loading ? (
        <div className="h-[520px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" role="status" aria-label="Loading" />
      ) : viewMode === "calendar" ? (
        <ScrollMonths month={new Date(year, month, 1)} render={(m) => renderMonth(m.getFullYear(), m.getMonth())} />
      ) : viewMode === "list" ? (() => {
        // The list shows the month picked at the top, like the calendar.
        const monthKey = `${year}-${String(month + 1).padStart(2, "0")}`;
        const listPosts = filteredPosts.filter((post) => post.scheduled_date?.startsWith(monthKey));
        const sorted = [...listPosts].sort((a, b) => {
          const dateA = (a.scheduled_date ?? "") + (a.scheduled_time ? "T" + a.scheduled_time : "T00:00");
          const dateB = (b.scheduled_date ?? "") + (b.scheduled_time ? "T" + b.scheduled_time : "T00:00");
          return dateA.localeCompare(dateB);
        });
        const th = "whitespace-nowrap border-b border-slate-200 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-900";
        const td = "border-b border-slate-100 px-4 py-2.5";
        // The same table as the Creatives list; on phones, one card per post (cream-card-table).
        return (
        <div className="cream-card-table-wrap overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="cream-card-table w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <th className={th}>Post</th>
                  <th className={th}>Caption</th>
                  <th className={th}>Platforms</th>
                  <th className={th}>Status</th>
                  <th className={th}>Date</th>
                </tr>
              </thead>
              <tbody>
                {sorted.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-12 text-center text-sm text-slate-500">
                      No posts in {new Date(year, month, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" })}. {statusFilter !== "all" && "Try changing the filter or create a new post."}
                    </td>
                  </tr>
                ) : (
                  sorted.map((post) => {
                    const style = getWorkflowStyle(post.workflow_status);
                    const isSelected = selectedPosts.has(post.id);
                    const overdue = isOverdue(post.scheduled_date, post.workflow_status === "published");
                    const thumb = thumbOf(post);
                    return (
                      <tr
                        key={post.id}
                        onClick={() => {
                          if (selectionMode) togglePostSelection(post.id);
                          else {
                            setEditingPost(post);
                            setShowPostModal(true);
                          }
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setContextMenu({ x: e.clientX, y: e.clientY, post });
                        }}
                        className={`group cursor-pointer ${isSelected ? "bg-brand-olive-tint" : "hover:bg-slate-50"}`}
                      >
                        <td data-card="title" className={td}>
                          <div className="flex items-center gap-3">
                            {selectionMode && (
                              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 ${isSelected ? "border-brand-olive bg-brand-olive" : "border-slate-300 bg-white"}`}>
                                {isSelected && <svg className="h-3 w-3 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M20 6L9 17l-5-5" /></svg>}
                              </span>
                            )}
                            <span className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100 text-slate-400">
                              {thumb && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={assetPreviewSrc(getImageUrl(thumb), 256)}
                                  alt=""
                                  className="absolute inset-0 h-full w-full object-cover"
                                  onError={(e) => {
                                    if (fallBackToFullImage(e.currentTarget, getImageUrl(thumb)) || tryCreamProxy(e.currentTarget, getImageUrl(thumb))) return;
                                    e.currentTarget.style.display = "none";
                                  }}
                                />
                              )}
                              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" /></svg>
                            </span>
                            <div className="min-w-0">
                              <span className="block font-medium text-slate-900 group-hover:text-brand-olive group-hover:underline">{post.subject || "No subject"}</span>
                              <span className="block text-xs text-slate-500">{post.content_type || "No format"}</span>
                            </div>
                          </div>
                        </td>
                        <td data-label="Caption" data-card="wide" className={`${td} min-w-[260px] max-w-[420px]`}>
                          <p className={`line-clamp-2 text-xs ${post.caption ? "text-slate-600" : "text-slate-400"}`}>{post.caption || "No caption"}</p>
                        </td>
                        <td data-label="Platforms" className={td}>
                          <div className="flex flex-wrap gap-1">
                            {(post.platforms || []).length ? (
                              (post.platforms || []).map((p) => <span key={p} className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-100 text-slate-600">{PLATFORM_ICONS[p.toLowerCase()]}</span>)
                            ) : (
                              <span className="text-slate-400">None</span>
                            )}
                          </div>
                        </td>
                        <td data-label="Status" className={td}>
                          <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${style.bg} ${style.text}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                            {WORKFLOW_LABELS[post.workflow_status || "captions"]}
                          </span>
                          {post.post_type === "boosted" && (
                            <span className="ml-1.5 inline-flex items-center whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">Boosted</span>
                          )}
                        </td>
                        <td data-label="Date" className={`${td} whitespace-nowrap ${overdue ? "font-semibold text-rose-600" : "text-slate-700"}`}>
                          {overdue && <span className="mr-1.5 inline-block align-middle"><OverdueBadge size="md" /></span>}
                          {post.scheduled_date ? new Date(`${post.scheduled_date}T00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : <span className="text-slate-400">Not set</span>}
                          {post.scheduled_time ? `, ${formatTime12(post.scheduled_time)}` : ""}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
        );
      })() : null}

      {/* Drag hint */}
      {isDragging && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-slate-900 text-white px-4 py-2 rounded-full text-sm font-medium shadow-xl z-50 animate-bounce">
          Drop on a date to reschedule
        </div>
      )}

      {showPostModal && (
        <PostModal post={editingPost} projectId={projectId} projectInfo={{ id: projectId, name: projectName || "", brand_color: brandColor, company: company ? { ...company, name: company.name || "" } : null }} availablePlatforms={platforms} onClose={() => { setShowPostModal(false); setEditingPost(null); }} onSaved={() => { setShowPostModal(false); setEditingPost(null); loadPosts(); }} />
      )}

      {/* Context Menu */}
      {contextMenu && (
        <div 
          className="fixed z-[9999] bg-white rounded-xl shadow-2xl border border-slate-200 py-2 min-w-[180px] animate-in fade-in zoom-in-95 duration-100"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={() => setContextMenu(null)}
        >
          <button
            onClick={() => { setEditingPost(contextMenu.post); setShowPostModal(true); }}
            className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <svg className="h-4 w-4 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
            Edit Post
          </button>
          <button
            onClick={async () => { await duplicatePost(contextMenu.post); }}
            className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <svg className="h-4 w-4 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" /></svg>
            Duplicate
          </button>
          <div className="my-1 border-t border-slate-100" />
          <button
            onClick={() => { setSelectionMode(true); togglePostSelection(contextMenu.post.id); }}
            className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <svg className="h-4 w-4 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M9 12l2 2 4-4" /></svg>
            Select
          </button>
          <div className="my-1 border-t border-slate-100" />
          <button
            onClick={async () => {
              if (confirm("Delete this post?")) {
                await supabaseClient.from("social_posts").delete().eq("id", contextMenu.post.id);
                setPosts((prev) => prev.filter((p) => p.id !== contextMenu.post.id));
              }
            }}
            className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" /></svg>
            Delete
          </button>
        </div>
      )}

      {/* Click outside to close context menu */}
      {contextMenu && (
        <div className="fixed inset-0 z-[9998]" onClick={() => setContextMenu(null)} />
      )}

      {/* Bulk Edit Modal */}
      {showBulkEditModal && (
        <BulkEditModal
          selectedCount={selectedPosts.size}
          onClose={() => setShowBulkEditModal(false)}
          onSave={bulkUpdatePosts}
        />
      )}
    </div>
  );
}

function BulkEditModal({
  selectedCount,
  onClose,
  onSave,
}: {
  selectedCount: number;
  onClose: () => void;
  onSave: (updates: { scheduled_date?: string; workflow_status?: WorkflowStatus }) => void;
}) {
  const [scheduledDate, setScheduledDate] = useState("");
  const [workflowStatus, setWorkflowStatus] = useState<WorkflowStatus | "">("");

  const handleSave = () => {
    const updates: { scheduled_date?: string; workflow_status?: WorkflowStatus } = {};
    if (scheduledDate) updates.scheduled_date = new Date(scheduledDate).toISOString();
    if (workflowStatus) updates.workflow_status = workflowStatus;
    if (Object.keys(updates).length > 0) {
      onSave(updates);
    }
  };

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between px-6 pb-2 pt-6">
          <h2 className="text-lg font-semibold text-slate-900">Edit {selectedCount} posts</h2>
          <button onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12" /></svg>
          </button>
        </div>
        <div className="p-5 space-y-4">
          <p className="text-sm text-slate-500">Leave fields empty to keep current values.</p>
          
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600">Scheduled Date</label>
            <input
              type="date"
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-black focus:border-brand-olive focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600">Workflow Status</label>
            <select
              value={workflowStatus}
              onChange={(e) => setWorkflowStatus(e.target.value as WorkflowStatus | "")}
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-black focus:border-brand-olive focus:outline-none"
            >
              <option value="">Keep current status</option>
              <option value="production">Shoot</option>
              <option value="creatives_approval">Designing/Editing</option>
              <option value="creative_approval">Creative Approval</option>
              <option value="captions">Copywriting</option>
              <option value="final_approval">Client Approval</option>
              <option value="for_publishing">Scheduled</option>
              <option value="published">Live</option>
            </select>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 border-t border-slate-100 p-5">
          <button onClick={onClose} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={!scheduledDate && !workflowStatus}
            className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Update posts
          </button>
        </div>
      </div>
    </div>
  );
}
