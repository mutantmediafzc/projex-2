"use client";

import { isSuperRole } from "@/lib/roles";
import { formatTime12 } from "@/lib/social/time";
import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import { previewedRole } from "@/lib/viewAs";
import { PLATFORM_ICONS, EMOJI_LIST } from "./socialMediaUtils";
import DropboxChooseButton from "@/components/DropboxChooseButton";
import BriefBoard from "@/components/BriefBoard";
import { AddPersonPicker, Avatar, type TeamUser } from "@/components/team/ProjectTeam";
import { TEAM_ROLES } from "@/lib/projectTeam";
import MediaCarousel, { postMedia, type MediaItem } from "@/components/MediaCarousel";
import { IMAGE_EXTENSIONS, VIDEO_EXTENSIONS, chooseFromDropbox, isDropboxConfigured, isDropboxLink, isVideoFile, toDropboxRawLink } from "@/lib/dropbox";
import { formatMoney as sharedFormatMoney } from "@/lib/money";
import { STAGE_LABELS, stageProblems, type StageKey } from "@/lib/postStageRules";
import TimeField from "@/components/TimeField";
import { switchToCreamProxy } from "@/lib/playable";


// Validate image URL exists (returns true if valid, false if 404)
async function validateImageUrl(url: string): Promise<boolean> {
  if (!url) return true;
  // Dropbox blocks cross-site HEAD requests, so a check here would wrongly clear the image.
  if (isDropboxLink(url)) return true;
  try {
    const response = await fetch(url, { method: 'HEAD' });
    return response.ok;
  } catch {
    return false;
  }
}

type WorkflowStatus = "production" | "creatives_approval" | "creative_approval" | "captions" | "final_approval" | "for_publishing" | "published";
type PostType = "organic" | "boosted";
type ShootStatus = "pending" | "scheduled" | "completed" | "cancelled";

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
  hashtags: string[];
  post_type: PostType;
  content_type: string | null;
  image_asset_url: string | null;
  video_url: string | null;
  first_comment: string | null;
  platform_captions?: Record<string, string> | null;
  auto_publish?: boolean | null;
  publish_results?: Record<string, { status: "published" | "failed" | "removed" | "processing" | "retrying"; url?: string | null; error?: string; at: string }> | null;
  shoot_status: ShootStatus;
  shoot_date: string | null;
  shoot_time: string | null;
  shoot_count: number;
  requires_shoot?: boolean | null;
  shoot_hours?: number | null;
  raw_assets_link: string | null;
  shoot_notes: string | null;
  creative_notes: string | null;
  danote_board_id: string | null;
  platform_budgets: Record<string, number>;
  published_urls: Record<string, string>;
  assigned_creative_ids: string[];
  created_at: string;
};

type HistoryItem = { id: string; at: string; who: string; client: boolean; text: string; note: string | null };

type ProjectInfo = {
  id: string;
  name: string;
  brand_color: string | null;
  company: {
    id: string;
    name: string;
    logo_url: string | null;
  } | null;
};

type Props = {
  post: Post | null;
  projectId: string;
  projectInfo?: ProjectInfo | null;
  availablePlatforms: string[];
  onClose: () => void;
  onSaved: () => void;
};

const WORKFLOW_STEPS: { key: WorkflowStatus; label: string }[] = [
  { key: "production", label: "Shoot" },
  { key: "creatives_approval", label: "Designing/Editing" },
  { key: "creative_approval", label: "Creative Approval" },
  { key: "captions", label: "Copywriting" },
  { key: "final_approval", label: "Client Approval" },
  { key: "for_publishing", label: "Scheduled" },
  { key: "published", label: "Live" },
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

/** Caption length each platform accepts. */
const CAPTION_LIMITS: Record<string, number> = { instagram: 2200, facebook: 63206, linkedin: 3000, tiktok: 2200, x: 280, youtube: 5000 };

// The platforms a post can go to: the ones Cream publishes to automatically. Each can only be ticked once its
// account is connected in the client's Settings tab, so a post never waits on a platform posted by hand.
const OFFERED_PLATFORMS = ["instagram", "facebook", "tiktok", "youtube", "linkedin"];

const PLATFORM_LABELS: Record<string, string> = { tiktok: "TikTok", youtube: "YouTube", whatsapp: "WhatsApp", linkedin: "LinkedIn", x: "X" };

export default function PostModal({ post, projectId, projectInfo, availablePlatforms, onClose, onSaved }: Props) {
  // Only the platforms assigned to this calendar (its Settings) that Cream can publish to.
  const assigned = new Set((availablePlatforms ?? []).map((p) => p.toLowerCase()));
  const offeredPlatforms = OFFERED_PLATFORMS.filter((p) => assigned.has(p));
  // Basic fields - auto-select IG and FB for new posts
  const [platforms, setPlatforms] = useState<string[]>((post?.platforms || ["instagram", "facebook"]).filter((p) => OFFERED_PLATFORMS.includes(p.toLowerCase())));
  const [subject, setSubject] = useState(post?.subject || "");
  const [caption, setCaption] = useState(post?.caption || "");
  // Captions written for one platform; a platform with none uses the main caption.
  const [platformCaptions, setPlatformCaptions] = useState<Record<string, string>>(post?.platform_captions ?? {});
  const [captionTab, setCaptionTab] = useState<string>("all");
  const [scheduledDate, setScheduledDate] = useState(post?.scheduled_date ? post.scheduled_date.slice(0, 10) : "");
  const [scheduledTime, setScheduledTime] = useState(post?.scheduled_time || "09:00");
  const [status, setStatus] = useState<Post["status"]>(post?.status || "draft");
  const [workflowStatus, setWorkflowStatus] = useState<WorkflowStatus>(post?.workflow_status || "production");
  const [hashtags, setHashtags] = useState(post?.hashtags?.join(" ") || "");
  
  // New fields
  const [postType, setPostType] = useState<PostType>(post?.post_type || "organic");
  const [contentType, setContentType] = useState(post?.content_type || "");
  const [imageAssetUrl, setImageAssetUrl] = useState(post?.image_asset_url || "");
  const [videoUrl, setVideoUrl] = useState(post?.video_url || "");
  const [mediaUrls, setMediaUrls] = useState<MediaItem[]>(Array.isArray(post?.media_urls) ? post.media_urls : []);
  const [firstComment, setFirstComment] = useState(post?.first_comment || "");
  // New posts publish automatically by default; existing posts keep their own setting.
  const [autoPublish, setAutoPublish] = useState(post ? Boolean(post.auto_publish) : true);
  const [publishResults, setPublishResults] = useState(post?.publish_results ?? {});
  const [confirmRemove, setConfirmRemove] = useState(false);
  // Approval: a post only publishes once the client approved it on the shared calendar, or a Super Admin did here.
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [approved, setApproved] = useState<boolean | null>(null);
  const [approving, setApproving] = useState(false);
  const [approveNote, setApproveNote] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data: auth } = await supabaseClient.auth.getUser();
      const [me, client, internal, owner] = await Promise.all([
        auth.user ? supabaseClient.from("users").select("role").eq("id", auth.user.id).maybeSingle() : Promise.resolve({ data: null }),
        post?.id ? supabaseClient.from("social_content_feedback").select("id").eq("post_id", post.id).eq("action", "approved").limit(1) : Promise.resolve({ data: [] }),
        post?.id ? supabaseClient.from("social_post_history").select("id").eq("post_id", post.id).eq("event", "approved_internally").limit(1) : Promise.resolve({ data: [] }),
        supabaseClient.from("social_projects").select("client_approver_ids").eq("id", projectId).maybeSingle(),
      ]);
      if (cancelled) return;
      const approvers = ((owner.data as { client_approver_ids?: string[] | null } | null)?.client_approver_ids ?? []) as string[];
      // May approve on the client's behalf: a Super Admin assigned to the client's Client Approval role.
      setIsSuperAdmin(isSuperRole(previewedRole((me.data as { role?: string } | null)?.role)) && Boolean(auth.user && approvers.includes(auth.user.id)));
      setApproved(Boolean((client.data ?? []).length || (internal.data ?? []).length));
    })();
    return () => {
      cancelled = true;
    };
  }, [post?.id, projectId]);

  /** Approves on the client's behalf. `live`: it is being marked Live (already posted), so its date stays as it is. */
  async function approveInternally(options: { live?: boolean } = {}) {
    if (!post?.id) return false;
    setApproving(true);
    setApproveNote(null);
    try {
      const { data } = await supabaseClient.auth.getSession();
      const res = await fetch(`/api/social-media/${projectId}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
        body: JSON.stringify({ postId: post.id, reschedule: !options.live && autoPublish }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; rescheduled?: { date: string; time: string } | null };
      if (!res.ok) throw new Error(body.error ?? "Could not approve");
      setApproved(true);
      setWorkflowStatus("for_publishing");
      if (body.rescheduled) {
        setScheduledDate(body.rescheduled.date);
        setScheduledTime(body.rescheduled.time);
        setApproveNote(`Approved. Its time had passed, so it now publishes at ${formatTime12(body.rescheduled.time)} today.`);
      } else {
        setApproveNote(options.live ? "Approved on behalf of the client. Save to mark it Live." : autoPublish ? "Approved. It publishes at its date and time." : "Approved on behalf of the client.");
      }
      return true;
    } catch (e) {
      setApproveNote(e instanceof Error ? e.message : "Could not approve");
      return false;
    } finally {
      setApproving(false);
    }
  }

  // What would stop Cream from publishing this post automatically, shown in the Publish automatically box.
  // A single image or video lives in image_asset_url / video_url, not media_urls, so count what will actually post.
  const slideCount = postMedia({ media_urls: mediaUrls, video_url: isVideoFile(videoUrl) ? videoUrl : null, image_asset_url: imageAssetUrl }).length;
  const lowerType = contentType.toLowerCase();
  const publishProblem =
    slideCount === 0
      ? "Add the creative before the publish time, or nothing can post."
      : lowerType.startsWith("carousel") && slideCount < 2
        ? `A carousel needs 2 to 10 slides to publish. It has ${slideCount}. Add more slides or change the content type.`
        : lowerType.startsWith("carousel") && slideCount > 10
          ? `Instagram takes up to 10 slides. This carousel has ${slideCount}; only the first 10 will post.`
          : platforms.includes("youtube") && !isVideoFile(videoUrl) && !mediaUrls.some((m) => m.type === "video")
            ? "YouTube only takes videos. Add a video, or untick YouTube."
            : null;

  // While this post is waiting to publish automatically, check every 10 seconds so the result appears here
  // (and the stage moves to Live) the moment Cream posts it.
  useEffect(() => {
    if (!post?.id || !autoPublish || workflowStatus !== "for_publishing" || !scheduledDate) return;
    const due = new Date(`${scheduledDate}T${(scheduledTime || "09:00").slice(0, 5)}:00+04:00`).getTime();
    if (Date.now() < due - 10 * 60_000 || Date.now() > due + 60 * 60_000) return;
    const timer = window.setInterval(async () => {
      const { data } = await supabaseClient.from("social_posts").select("publish_results, workflow_status").eq("id", post.id).maybeSingle();
      if (!data) return;
      if (data.publish_results) setPublishResults(data.publish_results as typeof publishResults);
      if (data.workflow_status === "published") setWorkflowStatus("published");
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [post?.id, autoPublish, workflowStatus, scheduledDate, scheduledTime]);

  // The accounts connected for this client (Settings tab), for the Publish automatically note:
  // platform -> what it posts to, e.g. { facebook: "Facebook (Libya Build)", instagram: "Instagram (@libyabuildexpo)" }.
  const [connectedTo, setConnectedTo] = useState<Record<string, string> | undefined>(undefined);
  const isNewPost = !post;
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data } = await supabaseClient.auth.getSession();
      const res = await fetch(`/api/social-media/${projectId}/connections`, { headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` } }).catch(() => null);
      const body = res?.ok
        ? ((await res.json().catch(() => null)) as {
            meta?: { pageId: string | null; pageName: string | null; instagramUsername: string | null } | null;
            linkedin?: { connection: { orgId: string | null; orgName: string | null } | null };
            tiktok?: { connection: { username: string | null; displayName: string | null } | null };
            youtube?: { connection: { handle: string | null; channelName: string | null } | null };
          } | null)
        : null;
      const out: Record<string, string> = {};
      if (body?.meta?.pageId) {
        out.facebook = `Facebook (${body.meta.pageName ?? "the client's Page"})`;
        if (body.meta.instagramUsername) out.instagram = `Instagram (@${body.meta.instagramUsername})`;
      }
      if (body?.linkedin?.connection?.orgId) out.linkedin = `LinkedIn (${body.linkedin.connection.orgName ?? "the client's Page"})`;
      const tt = body?.tiktok?.connection;
      if (tt) out.tiktok = `TikTok (${tt.username ? `@${tt.username}` : tt.displayName ?? "the client's account"})`;
      const yt = body?.youtube?.connection;
      if (yt) out.youtube = `YouTube (${yt.channelName ?? yt.handle ?? "the client's channel"})`;
      if (!cancelled) {
        setConnectedTo(out);
        // A new post starts with only the platforms that are connected for this client.
        if (isNewPost) setPlatforms((prev) => prev.filter((p) => out[p.toLowerCase()]));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId, isNewPost]);
  const AUTO_PLATFORM_KEYS = ["facebook", "instagram", "linkedin", "tiktok", "youtube"];
  const autoTargets = connectedTo ? platforms.filter((p) => connectedTo[p]).map((p) => connectedTo[p]) : [];
  const notConnected = connectedTo ? platforms.filter((p) => AUTO_PLATFORM_KEYS.includes(p) && !connectedTo[p]) : [];
  const [publishing, setPublishing] = useState(false);
  const [publishNote, setPublishNote] = useState<string | null>(null);
  const [platformBudgets, setPlatformBudgets] = useState<Record<string, number>>(post?.platform_budgets || {});
  
  // Shoot details
  const [shootStatus, setShootStatus] = useState<ShootStatus>(post?.shoot_status || "pending");
  const [shootDate, setShootDate] = useState(post?.shoot_date || "");
  const [shootTime, setShootTime] = useState(post?.shoot_time || "");
  const [shootCount, setShootCount] = useState(post?.shoot_count || 0);
  const [rawAssetsLink, setRawAssetsLink] = useState(post?.raw_assets_link || "");
  const [shootNotes, setShootNotes] = useState(post?.shoot_notes || "");
  // null means not chosen yet: Reels and long-form video then default to needing a shoot.
  const [requiresShootChoice, setRequiresShootChoice] = useState<boolean | null>(post?.requires_shoot ?? null);
  const [shootHours, setShootHours] = useState<string>(post?.shoot_hours != null ? String(post.shoot_hours) : "");
  const [hoursInfo, setHoursInfo] = useState<{ month: string; allotted: number | null; usedElsewhere: number } | null>(null);
  
  // Creatives
  const [creativeNotes, setCreativeNotes] = useState(post?.creative_notes || "");
  const [assignedCreativeIds, setAssignedCreativeIds] = useState<string[]>(post?.assigned_creative_ids || []);
  
  // Danote board association (the shoot brief)
  const [danoteBoardId, setDanoteBoardId] = useState(post?.danote_board_id || "");
  const [briefOpen, setBriefOpen] = useState(false);
  const [briefBusy, setBriefBusy] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [boardName, setBoardName] = useState<string | null>(null);
  const [boardPicker, setBoardPicker] = useState(false);
  const [boardSearch, setBoardSearch] = useState("");
  const [boardList, setBoardList] = useState<{ id: string; name: string; updated_at: string | null }[] | null>(null);
  
  // UI state
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<"post" | "production" | "design" | "history">("post");
  const [staff, setStaff] = useState<(TeamUser & { name: string })[]>([]);
  const [accountCreativeIds, setAccountCreativeIds] = useState<string[]>([]);
  const [historyItems, setHistoryItems] = useState<HistoryItem[] | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [captionCopied, setCaptionCopied] = useState(false);
  const [stageAttempt, setStageAttempt] = useState<WorkflowStatus | null>(null);

  // The pop-up clears itself after a few seconds.
  useEffect(() => {
    if (!stageAttempt && validationErrors.length === 0) return;
    const timer = setTimeout(() => {
      setStageAttempt(null);
      setValidationErrors([]);
    }, 8000);
    return () => clearTimeout(timer);
  }, [stageAttempt, validationErrors]);
  const [clientCaptionEdit, setClientCaptionEdit] = useState<{ client_name: string; created_at: string; previous_caption: string | null } | null>(null);

  // The last time the client edited this caption on the shared calendar.
  useEffect(() => {
    if (!post?.id) return;
    let alive = true;
    void supabaseClient
      .from("social_post_caption_edits")
      .select("client_name, created_at, previous_caption")
      .eq("post_id", post.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (alive) setClientCaptionEdit((data as typeof clientCaptionEdit) ?? null);
      });
    return () => {
      alive = false;
    };
  }, [post?.id]);
  const captionRef = useRef<HTMLTextAreaElement>(null);

  // Sync state when post prop changes (rehydration)
  useEffect(() => {
    if (post) {
      setPlatforms((post.platforms || ["instagram", "facebook"]).filter((p) => OFFERED_PLATFORMS.includes(p.toLowerCase())));
      setSubject(post.subject || "");
      setCaption(post.caption || "");
      setPlatformCaptions(post.platform_captions ?? {});
      setCaptionTab("all");
      setScheduledDate(post.scheduled_date ? post.scheduled_date.slice(0, 10) : "");
      setScheduledTime(post.scheduled_time || "09:00");
      setStatus(post.status || "draft");
      setWorkflowStatus(post.workflow_status || "captions");
      setHashtags(post.hashtags?.join(" ") || "");
      setPostType(post.post_type || "organic");
      setContentType(post.content_type || "");
      setImageAssetUrl(post.image_asset_url || "");
      setVideoUrl(post.video_url || "");
      setMediaUrls(Array.isArray(post.media_urls) ? post.media_urls : []);
      setFirstComment(post.first_comment || "");
      setAutoPublish(Boolean(post.auto_publish));
      setPublishResults(post.publish_results ?? {});
      setPlatformBudgets(post.platform_budgets || {});
      setShootStatus(post.shoot_status || "pending");
      setShootDate(post.shoot_date || "");
      setShootTime(post.shoot_time || "");
      setShootCount(post.shoot_count || 0);
      setRawAssetsLink(post.raw_assets_link || "");
      setShootNotes(post.shoot_notes || "");
      setRequiresShootChoice(post.requires_shoot ?? null);
      setShootHours(post.shoot_hours != null ? String(post.shoot_hours) : "");
      setCreativeNotes(post.creative_notes || "");
      setAssignedCreativeIds(post.assigned_creative_ids || []);
      setDanoteBoardId(post.danote_board_id || "");
    }
  }, [post]);



  const requiresShoot = requiresShootChoice ?? ["Reel (9:16)", "Reel (9:16) + Story (9:16)", "Long-Form Video (16:9)"].includes(contentType);
  const hoursMonthKey = (shootDate || scheduledDate || "").slice(0, 7);

  // Shoot hours left this month: the calendar's allowance less the hours booked on its other shoots.
  useEffect(() => {
    if (!requiresShoot || !hoursMonthKey || !projectId) return;
    let alive = true;
    const [year, month] = hoursMonthKey.split("-").map(Number);
    const first = `${hoursMonthKey}-01`;
    const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
    void (async () => {
      const [allowanceRes, postsRes] = await Promise.all([
        supabaseClient.from("shoot_hour_allowances").select("hours").eq("social_project_id", projectId).eq("month", first).maybeSingle(),
        supabaseClient
          .from("social_posts")
          .select("id, shoot_hours")
          .eq("project_id", projectId)
          .eq("requires_shoot", true)
          .neq("shoot_status", "cancelled")
          .gte("shoot_date", first)
          .lt("shoot_date", next),
      ]);
      if (!alive) return;
      const usedElsewhere = ((postsRes.data ?? []) as { id: string; shoot_hours: number | null }[])
        .filter((row) => row.id !== post?.id)
        .reduce((sum, row) => sum + Number(row.shoot_hours || 0), 0);
      const label = new Date(year, month - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
      setHoursInfo({ month: label, allotted: allowanceRes.data ? Number((allowanceRes.data as { hours: number }).hours) : null, usedElsewhere });
    })();
    return () => {
      alive = false;
    };
  }, [requiresShoot, hoursMonthKey, projectId, post?.id]);
  const hoursLeft = hoursInfo && hoursInfo.allotted !== null ? hoursInfo.allotted - hoursInfo.usedElsewhere - (shootStatus === "cancelled" ? 0 : Number(shootHours || 0)) : null;
  const formatHours = (value: number) => `${Number.isInteger(value) ? value : value.toFixed(1)} ${Math.abs(value) === 1 ? "hour" : "hours"}`;

  // Active staff for the designer picker, and the account's Creatives from Team Management.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const [usersRes, teamRes] = await Promise.all([
        supabaseClient.from("users").select("id, email, full_name, job_title, avatar_url, is_active").order("full_name"),
        projectId ? supabaseClient.from("social_projects").select("creative_ids").eq("id", projectId).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      if (!alive) return;
      const users = ((usersRes.data ?? []) as { id: string; email: string | null; full_name: string | null; job_title: string | null; avatar_url: string | null; is_active: boolean | null }[])
        .filter((user) => user.full_name && user.is_active !== false)
        .map((user) => {
          const parts = (user.full_name as string).split(" ");
          return { id: user.id, name: user.full_name as string, email: user.email, firstName: parts[0] || null, lastName: parts.slice(1).join(" ") || null, designation: user.job_title, avatar_url: user.avatar_url };
        });
      setStaff(users);
      const creatives = (((teamRes.data as { creative_ids?: string[] | null } | null)?.creative_ids) ?? []).filter(Boolean);
      setAccountCreativeIds(creatives);
      // No designer yet: the account's main Creative takes it.
      setAssignedCreativeIds((current) => (current.length || !creatives[0] ? current : [creatives[0]]));
    })();
    return () => {
      alive = false;
    };
  }, [projectId]);

  // Who did what: team moves and assignments, client replies and caption edits.
  useEffect(() => {
    if (activeTab !== "history" || !post?.id) return;
    let alive = true;
    void (async () => {
      const [historyRes, feedbackRes, captionRes] = await Promise.all([
        supabaseClient.from("social_post_history").select("id, actor_name, event, from_status, to_status, detail, created_at").eq("post_id", post.id),
        supabaseClient.from("social_content_feedback").select("id, action, client_name, comment, created_at").eq("post_id", post.id),
        supabaseClient.from("social_post_caption_edits").select("id, client_name, created_at").eq("post_id", post.id),
      ]);
      if (!alive) return;
      const items: HistoryItem[] = [
        ...((historyRes.data ?? []) as { id: string; actor_name: string | null; event: string; from_status: string | null; to_status: string | null; detail: string | null; created_at: string }[]).map((row) => ({
          id: `h-${row.id}`,
          at: row.created_at,
          who: row.actor_name || "Someone",
          client: false,
          text:
            row.event === "created"
              ? `created the post in ${STAGE_LABELS[(row.to_status as StageKey) ?? "production"] ?? row.to_status}`
              : row.event === "moved"
                ? `moved it from ${STAGE_LABELS[row.from_status as StageKey] ?? row.from_status ?? "?"} to ${STAGE_LABELS[row.to_status as StageKey] ?? row.to_status}`
                : row.event === "assigned"
                  ? `assigned the design/editing to ${row.detail || "someone"}`
                  : row.detail || row.event,
          note: row.event === "moved" && row.detail ? row.detail : null,
        })),
        ...((feedbackRes.data ?? []) as { id: string; action: string; client_name: string; comment: string | null; created_at: string }[]).map((row) => ({
          id: `f-${row.id}`,
          at: row.created_at,
          who: row.client_name || "Client",
          client: true,
          text: row.action === "approved" ? "approved the post" : "asked for changes",
          note: row.comment,
        })),
        ...((captionRes.data ?? []) as { id: string; client_name: string; created_at: string }[]).map((row) => ({
          id: `c-${row.id}`,
          at: row.created_at,
          who: row.client_name || "Client",
          client: true,
          text: "edited the caption",
          note: null,
        })),
      ].sort((a, b) => b.at.localeCompare(a.at));
      setHistoryItems(items);
    })();
    return () => {
      alive = false;
    };
  }, [activeTab, post?.id]);

  // Platforms that can take their own caption: the ones ticked on the post.
  const captionPlatforms = platforms.filter((p) => p !== "whatsapp" && p !== "pinterest");
  const shownCaption = captionTab === "all" ? caption : platformCaptions[captionTab] ?? caption;
  const hashtagCount = (shownCaption.match(/#\w+/g) || []).length + (hashtags.match(/#?\w+/g) || []).length;

  const togglePlatform = (p: string) => {
    setPlatforms((prev) => prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]);
  };

  const insertEmoji = (emoji: string) => {
    if (captionTab === "all") setCaption((prev) => prev + emoji);
    else setPlatformCaptions((prev) => ({ ...prev, [captionTab]: (prev[captionTab] ?? caption) + emoji }));
    setShowEmojiPicker(false);
  };

  const videoIsFile = isVideoFile(videoUrl);
  const [pickError, setPickError] = useState<string | null>(null);

  const isCarousel = contentType.toLowerCase().includes("carousel");
  const slides = postMedia({ media_urls: mediaUrls, video_url: videoIsFile ? videoUrl : null, image_asset_url: imageAssetUrl });
  // "Static Post (4:5) + Story (9:16)": the first creative is the post, the second the Story version.
  const hasStory = contentType.toLowerCase().includes("+ story");
  const feedSlides = hasStory ? slides.slice(0, 1) : slides;
  const storyItem = hasStory ? (mediaUrls[1] ?? null) : null;

  /** Picks the creative from Dropbox. Carousel posts take several files, kept in file-name order. */
  async function pickCreative(mode: "replace" | "add" = "replace") {
    setPickError(null);
    try {
      const files = await chooseFromDropbox({ extensions: [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS], multiselect: isCarousel });
      if (!files.length) return;
      if (isCarousel) {
        const picked = [...files]
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
          .map((file) => ({ url: toDropboxRawLink(file.link), type: isVideoFile(file.name) ? ("video" as const) : ("image" as const) }));
        const next = mode === "add" ? [...mediaUrls, ...picked] : picked;
        setMediaUrls(next);
        const cover = next.find((item) => item.type === "image");
        if (cover && (mode === "replace" || !imageAssetUrl)) setImageAssetUrl(cover.url);
        return;
      }
      const [file] = files;
      const link = toDropboxRawLink(file.link);
      // A Story version already added stays with the new post creative.
      setMediaUrls(hasStory && mediaUrls[1] ? [{ url: link, type: isVideoFile(file.name) ? "video" : "image" }, mediaUrls[1]] : []);
      // A video becomes the creative; an image already on the post stays as its cover.
      if (isVideoFile(file.name)) setVideoUrl(link);
      else setImageAssetUrl(link);
    } catch (error) {
      setPickError(error instanceof Error ? error.message : "Could not open Dropbox.");
    }
  }

  const [dragFrom, setDragFrom] = useState<number | null>(null);
  /** Moves a carousel slide to a new position; the first image stays the post's cover. */
  function moveSlide(from: number, to: number) {
    if (from === to || to < 0 || to >= mediaUrls.length) return;
    const next = [...mediaUrls];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setMediaUrls(next);
    const cover = next.find((slide) => slide.type === "image");
    if (cover && mediaUrls.some((slide) => slide.url === imageAssetUrl)) setImageAssetUrl(cover.url);
  }

  /** Picks the 9:16 Story version of a "Static Post + Story" or "Reel + Story" from Dropbox. */
  async function pickStory() {
    setPickError(null);
    const feed = mediaUrls[0] ?? (videoIsFile ? { url: videoUrl, type: "video" as const } : imageAssetUrl ? { url: imageAssetUrl, type: "image" as const } : null);
    if (!feed) {
      setPickError("Add the post creative first, then its Story version.");
      return;
    }
    try {
      const [file] = await chooseFromDropbox({ extensions: [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS], multiselect: false });
      if (file) setMediaUrls([feed, { url: toDropboxRawLink(file.link), type: isVideoFile(file.name) ? "video" : "image" }]);
    } catch (error) {
      setPickError(error instanceof Error ? error.message : "Could not open Dropbox.");
    }
  }

  /** Picks the video's cover image from Dropbox. */
  async function pickCover() {
    setPickError(null);
    try {
      const [file] = await chooseFromDropbox({ extensions: IMAGE_EXTENSIONS, multiselect: false });
      if (file) setImageAssetUrl(toDropboxRawLink(file.link));
    } catch (error) {
      setPickError(error instanceof Error ? error.message : "Could not open Dropbox.");
    }
  }

  function removeCreative() {
    setMediaUrls([]);
    setImageAssetUrl("");
    if (videoIsFile) setVideoUrl("");
  }

  const updatePlatformBudget = (platform: string, budget: number) => {
    setPlatformBudgets(prev => ({ ...prev, [platform]: budget }));
  };

  /** Opens the post's brief board, making it first if there isn't one. Old written shoot notes go on the new board as a note. */
  // The linked board's name, shown as "<name> Board".
  useEffect(() => {
    if (!danoteBoardId) return;
    let alive = true;
    void supabaseClient
      .from("danote_boards")
      .select("name")
      .eq("id", danoteBoardId)
      .maybeSingle()
      .then(({ data }) => {
        if (alive) setBoardName(((data as { name?: string } | null)?.name ?? "").replace(/:\s*shoot brief$/i, "") || null);
      });
    return () => {
      alive = false;
    };
  }, [danoteBoardId]);

  // Existing boards to link, loaded when the picker opens.
  useEffect(() => {
    if (!boardPicker || boardList) return;
    void supabaseClient
      .from("danote_boards")
      .select("id, name, updated_at")
      .eq("is_archived", false)
      .order("updated_at", { ascending: false })
      .then(({ data }) => setBoardList((data ?? []) as { id: string; name: string; updated_at: string | null }[]));
  }, [boardPicker, boardList]);

  /** Links an existing board to this post and opens it. */
  async function linkBoard(boardId: string) {
    setBoardPicker(false);
    setBriefError(null);
    if (post?.id) {
      const { error } = await supabaseClient.from("social_posts").update({ danote_board_id: boardId }).eq("id", post.id);
      if (error) {
        setBriefError(error.message);
        return;
      }
    }
    setDanoteBoardId(boardId);
    setBriefOpen(true);
  }

  async function openBrief() {
    if (danoteBoardId) {
      setBriefOpen(true);
      return;
    }
    setBriefBusy(true);
    setBriefError(null);
    const { data: auth } = await supabaseClient.auth.getUser();
    const name = "Untitled";
    const { data: board, error } = await supabaseClient
      .from("danote_boards")
      .insert({ name, description: projectInfo?.name ?? null, user_id: auth.user?.id ?? null, thumbnail_color: "from-brand-olive to-brand-olive" })
      .select("id")
      .single();
    if (error || !board) {
      setBriefBusy(false);
      setBriefError(error?.message ?? "Could not make the brief board.");
      return;
    }
    const boardId = (board as { id: string }).id;
    if (shootNotes.trim()) {
      await supabaseClient.from("danote_elements").insert({ board_id: boardId, type: "note", x: 80, y: 80, width: 320, height: 200, content: shootNotes.trim(), color: "#ffffff", locked: false, z_index: 1, metadata: {} });
    }
    // Saved posts get the board straight away; a new post keeps it when it is created.
    if (post?.id) await supabaseClient.from("social_posts").update({ danote_board_id: boardId }).eq("id", post.id);
    setBoardName("Untitled");
    setDanoteBoardId(boardId);
    setBriefBusy(false);
    setBriefOpen(true);
  }

  async function handleSubmit() {
    // What this stage needs before it can be saved
    const errors = stageProblems(
      {
        scheduled_date: scheduledDate,
        content_type: contentType,
        post_type: postType,
        platforms,
        subject,
        caption,
        requires_shoot: requiresShoot,
        shoot_status: shootStatus,
        raw_assets_link: rawAssetsLink,
        has_creative: Boolean(imageAssetUrl || videoIsFile || mediaUrls.length),
        has_cover: Boolean(imageAssetUrl),
        boost_budget: totalBudget,
      },
      workflowStatus as StageKey,
      (post?.workflow_status as StageKey | undefined) ?? null,
      { approver: isSuperAdmin },
    );
    if (requiresShoot && Number(shootHours || 0) > 0 && shootStatus !== "cancelled") {
      if (!hoursInfo || hoursInfo.allotted === null) errors.push("This client has no shoot hours set for that month. Set them in the Shoot Hours tab first");
      else if (hoursLeft !== null && hoursLeft < 0) errors.push(`Only ${formatHours(hoursInfo.allotted - hoursInfo.usedElsewhere)} of shoot hours are left that month`);
    }
    
    if (errors.length > 0) {
      setValidationErrors(errors);
      return;
    }
    setValidationErrors([]);
    
    setSaving(true);
    
    // Validate image URL before saving - clear if invalid (404)
    let validImageUrl: string | null = imageAssetUrl;
    if (imageAssetUrl) {
      const isValid = await validateImageUrl(imageAssetUrl);
      if (!isValid) {
        validImageUrl = null;
        setImageAssetUrl("");
      }
    }
    
    const postData = {
      project_id: projectId,
      media_urls: mediaUrls,
      platforms,
      subject: subject || null,
      caption,
      scheduled_date: scheduledDate ? new Date(scheduledDate).toISOString() : null,
      scheduled_time: scheduledTime || null,
      status,
      workflow_status: workflowStatus,
      hashtags: hashtags.split(/\s+/).filter(Boolean).map((h) => h.replace(/^#/, "")),
      post_type: postType,
      content_type: contentType || null,
      image_asset_url: validImageUrl || null,
      video_url: videoUrl || null,
      first_comment: firstComment || null,
      // Only platforms still on the post, and only captions that differ from the main one.
      platform_captions: Object.fromEntries(
        Object.entries(platformCaptions).filter(([p, text]) => platforms.includes(p) && text.trim() && text.trim() !== caption.trim()),
      ),
      auto_publish: autoPublish,
      shoot_status: shootStatus,
      shoot_date: shootDate || null,
      shoot_time: shootTime || null,
      shoot_count: shootCount,
      requires_shoot: requiresShoot,
      shoot_hours: requiresShoot && shootHours !== "" ? Number(shootHours) : null,
      raw_assets_link: rawAssetsLink || null,
      shoot_notes: shootNotes || null,
      creative_notes: creativeNotes || null,
      assigned_creative_ids: assignedCreativeIds,
      danote_board_id: danoteBoardId || null,
      platform_budgets: platformBudgets,
    };

    // DEBUG: Log what we're saving
    console.log("=== SAVING POST DATA ===");
    console.log("video_url:", videoUrl);
    console.log("shoot_notes:", shootNotes);
    console.log("shoot_status:", shootStatus);
    console.log("shoot_date:", shootDate);
    console.log("shoot_time:", shootTime);
    console.log("Full postData:", postData);

    const oldStatus = post?.workflow_status;
    let savedPostId = post?.id;

    if (post) {
      const { data: updateData, error: updateError } = await supabaseClient.from("social_posts").update(postData).eq("id", post.id).select();
      console.log("=== UPDATE RESPONSE ===");
      console.log("updateData:", updateData);
      console.log("updateError:", updateError);
      if (updateData && updateData[0]) {
        console.log("Saved video_url:", updateData[0].video_url);
        console.log("Saved shoot_notes:", updateData[0].shoot_notes);
      }
      if (updateError) {
        console.error("Error updating post:", updateError);
        setValidationErrors([`Failed to save: ${updateError.message}`]);
        setSaving(false);
        return;
      }
    } else {
      const { data: newPost, error: insertError } = await supabaseClient.from("social_posts").insert(postData).select("id").single();
      if (insertError) {
        console.error("Error inserting post:", insertError);
        setValidationErrors([`Failed to save: ${insertError.message}`]);
        setSaving(false);
        return;
      }
      savedPostId = newPost?.id;
    }

    // History: who created or moved the post, and who changed the designer.
    if (savedPostId) {
      const { data: auth } = await supabaseClient.auth.getUser();
      const me = staff.find((person) => person.id === auth.user?.id);
      const actor = { post_id: savedPostId, actor_user_id: auth.user?.id ?? null, actor_name: me?.name ?? auth.user?.email ?? null };
      const rows: Record<string, unknown>[] = [];
      if (!post) rows.push({ ...actor, event: "created", to_status: workflowStatus });
      else if (workflowStatus !== oldStatus) rows.push({ ...actor, event: "moved", from_status: oldStatus ?? null, to_status: workflowStatus });
      const before = (post?.assigned_creative_ids ?? []).join(",");
      const after = assignedCreativeIds.join(",");
      if (after && after !== before) rows.push({ ...actor, event: "assigned", detail: assignedCreativeIds.map((id) => staff.find((person) => person.id === id)?.name ?? "someone").join(", ") });
      if (rows.length) await supabaseClient.from("social_post_history").insert(rows);
    }

    // Send workflow notifications if status changed
    if (savedPostId && workflowStatus !== oldStatus) {
      try {
        // Sent with the signed-in user's token so the notification says who made the change.
        const { data: sessionData } = await supabaseClient.auth.getSession();
        await fetch("/api/social-media/notify-workflow", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionData.session?.access_token ?? ""}` },
          body: JSON.stringify({
            postId: savedPostId,
            projectId,
            newStatus: workflowStatus,
            oldStatus: oldStatus || null,
            postData: {
              subject,
              caption,
              content_type: contentType,
              image_asset_url: imageAssetUrl,
              post_type: postType,
              scheduled_date: scheduledDate || null,
            },
          }),
        });
      } catch (err) {
        console.error("Failed to send workflow notifications:", err);
      }
    }

    setSaving(false);
    onSaved();
  }

  async function handleDelete() {
    if (!post) return;
    await supabaseClient.from("social_posts").delete().eq("id", post.id);
    onSaved();
  }

  // Workflow rules (unchanged): what has to be done before a post can move past a stage.
  const totalBudget = Object.values(platformBudgets).reduce((sum, b) => sum + (b || 0), 0);
  function stepBlockedReason(stepKey: WorkflowStatus): string {
    const problems = stageProblems(
      {
        scheduled_date: scheduledDate,
        content_type: contentType,
        post_type: postType,
        platforms,
        subject,
        caption,
        requires_shoot: requiresShoot,
        shoot_status: shootStatus,
        raw_assets_link: rawAssetsLink,
        has_creative: Boolean(imageAssetUrl || videoIsFile || mediaUrls.length),
        has_cover: Boolean(imageAssetUrl),
        boost_budget: totalBudget,
      },
      stepKey as StageKey,
      workflowStatus as StageKey,
      { approver: isSuperAdmin },
    );
    return problems[0] ?? "";
  }
  const currentStepIndex = WORKFLOW_STEPS.findIndex((step) => step.key === workflowStatus);
  // The stepper scrolls sideways on phones: bring the post's current stage to the start so it's in view.
  const stepperRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const list = stepperRef.current;
    const step = list?.children[currentStepIndex] as HTMLElement | undefined;
    if (!list || !step || list.scrollWidth <= list.clientWidth) return;
    list.scrollTo({ left: Math.max(0, step.offsetLeft - 4), behavior: "smooth" });
  }, [currentStepIndex]);
  // What's missing is only shown once someone tries to move the post to a stage it isn't ready for.
  const attemptedStep = stageAttempt ? WORKFLOW_STEPS.find((step) => step.key === stageAttempt) : null;
  const attemptedProblems = attemptedStep
    ? stageProblems(
        {
          scheduled_date: scheduledDate,
          content_type: contentType,
          post_type: postType,
          platforms,
          subject,
          caption,
          requires_shoot: requiresShoot,
          shoot_status: shootStatus,
          raw_assets_link: rawAssetsLink,
          has_creative: Boolean(imageAssetUrl || videoIsFile || mediaUrls.length),
          has_cover: Boolean(imageAssetUrl),
          boost_budget: totalBudget,
        },
        attemptedStep.key as StageKey,
        workflowStatus as StageKey,
        { approver: isSuperAdmin },
      )
    : [];
  const brandColor = projectInfo?.brand_color || "#66683F";
  const field = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none";
  const area = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none resize-none";
  const label = "mb-1.5 block text-xs font-medium text-slate-600";
  const sectionTitle = "text-xs font-semibold uppercase tracking-wide text-slate-900";
  const shootStatuses: { key: ShootStatus; label: string }[] = [
    { key: "pending", label: "Pending" },
    { key: "scheduled", label: "Scheduled" },
    { key: "completed", label: "Completed" },
    { key: "cancelled", label: "Cancelled" },
  ];
  // Production tab dot: green when the shoot is done, red while it is still to do, none when there is no shoot.
  const shootDot = requiresShoot ? (shootStatus === "completed" ? "bg-emerald-500" : "bg-rose-500") : null;
  const tabs: { key: "post" | "production" | "design" | "history"; label: string; dot?: string | null; dotTitle?: string }[] = [
    { key: "post", label: "Post" },
    { key: "production", label: "Production", dot: shootDot, dotTitle: shootStatus === "completed" ? "Shoot completed" : "Shoot not completed" },
    { key: "design", label: "Design/Editing" },
    ...(post ? [{ key: "history" as const, label: "History" }] : []),
  ];

  return createPortal(
    <>
    {briefOpen && danoteBoardId && (
      <BriefBoard
        boardId={danoteBoardId}
        title={boardName ?? "Untitled"}
        clientName={projectInfo?.company?.name ?? projectInfo?.name ?? null}
        onClose={() => setBriefOpen(false)}
        onRename={(name) => setBoardName(name)}
      />
    )}
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 p-2 sm:p-6" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div className="flex h-full max-h-[920px] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            {projectInfo?.company?.logo_url ? (
              <img src={projectInfo.company.logo_url} alt="" className="h-10 w-10 shrink-0 rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] object-cover" />
            ) : (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white" style={{ backgroundColor: brandColor }}>
                {(projectInfo?.name || "?")[0]}
              </span>
            )}
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold text-slate-900">{subject.trim() || (post ? "Untitled post" : "New post")}</h2>
              <p className="truncate text-xs text-slate-500">
                {projectInfo ? (
                  <Link href={`/social-media/${projectInfo.id}`} className="font-medium text-brand-olive hover:underline">
                    {projectInfo.name}
                  </Link>
                ) : null}
                {scheduledDate && (
                  <>
                    {projectInfo ? " · " : ""}
                    {new Date(`${scheduledDate}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
                    {scheduledTime ? `, ${formatTime12(scheduledTime)}` : ""}
                  </>
                )}
                {contentType ? ` · ${contentType}` : ""}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-xl leading-none text-slate-500 hover:bg-slate-100">
            ×
          </button>
        </div>

        {/* Workflow stepper */}
        <div className="shrink-0 border-b border-slate-200 bg-brand-cream/40 px-5 py-3">
          <ol ref={stepperRef} className="relative flex items-start gap-1 overflow-x-auto pb-1 scrollbar-hide overflow-y-hidden">
            {WORKFLOW_STEPS.map((step, index) => {
              const reason = step.key === workflowStatus ? "" : stepBlockedReason(step.key);
              const done = index < currentStepIndex;
              const current = index === currentStepIndex;
              return (
                <li key={step.key} className="flex min-w-[104px] flex-1 flex-col items-center">
                  <div className="flex w-full items-center">
                    <span className={`h-0.5 flex-1 ${index === 0 ? "bg-transparent" : done || current ? "bg-brand-olive" : "bg-slate-200"}`} />
                    <button
                      type="button"
                      onClick={() => {
                        if (reason) {
                          setStageAttempt(step.key);
                          return;
                        }
                        setStageAttempt(null);
                        // The Super Admin approving on the client's behalf: moving an unapproved post to Scheduled or
                        // Live records the approval (History shows who), then the stage is saved as usual.
                        if (isSuperAdmin && post && approved === false && (step.key === "for_publishing" || step.key === "published")) {
                          void approveInternally({ live: step.key === "published" }).then((ok) => {
                            if (ok && step.key === "published") setWorkflowStatus("published");
                          });
                          return;
                        }
                        setWorkflowStatus(step.key);
                      }}
                      title={reason ? `${step.label}: not ready yet` : `Move to ${step.label}`}
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold transition-colors ${
                        current
                          ? "border-brand-olive bg-brand-olive text-white"
                          : done
                            ? "border-brand-olive bg-white text-brand-olive hover:bg-brand-olive-tint"
                            : reason
                              ? "border-slate-200 bg-white text-slate-300 hover:border-slate-300"
                              : "border-slate-300 bg-white text-slate-500 hover:border-brand-olive hover:text-brand-olive"
                      }`}
                    >
                      {done ? (
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
                          <path d="m5 12 5 5L20 7" />
                        </svg>
                      ) : (
                        index + 1
                      )}
                    </button>
                    <span className={`h-0.5 flex-1 ${index === WORKFLOW_STEPS.length - 1 ? "bg-transparent" : done ? "bg-brand-olive" : "bg-slate-200"}`} />
                  </div>
                  <span className={`mt-1.5 text-center text-[11px] leading-tight ${current ? "font-semibold text-slate-900" : reason ? "text-slate-300" : "text-slate-600"}`}>
                    {step.label}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>

        {/* Phones: the creative and the details scroll together as one page; larger screens: each side scrolls. */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-contain sm:flex-row sm:overflow-visible">
          {/* Left: the creative, picked from Dropbox */}
          <aside className="shrink-0 border-b border-slate-200 bg-slate-50 p-4 sm:w-80 sm:overflow-y-auto sm:border-b-0 sm:border-r">
            <p className={`${sectionTitle} mb-2`}>Creative</p>
            {slides.length ? (
              <div className="space-y-2">
                <MediaCarousel items={feedSlides} poster={videoIsFile && (!mediaUrls.length || hasStory) ? imageAssetUrl : null} />
                {isCarousel && !hasStory && mediaUrls.length > 1 && (
                  <div>
                    <p className="mb-1 text-[11px] text-slate-500">Drag the slides, or use the arrows, to change their order.</p>
                    <ol className="grid grid-cols-4 gap-1.5">
                      {mediaUrls.map((slide, index) => (
                        <li
                          key={`${slide.url}-${index}`}
                          draggable
                          onDragStart={(event) => {
                            setDragFrom(index);
                            event.dataTransfer.effectAllowed = "move";
                          }}
                          onDragOver={(event) => {
                            event.preventDefault();
                            event.dataTransfer.dropEffect = "move";
                          }}
                          onDrop={(event) => {
                            event.preventDefault();
                            if (dragFrom !== null) moveSlide(dragFrom, index);
                            setDragFrom(null);
                          }}
                          onDragEnd={() => setDragFrom(null)}
                          className={`group relative aspect-[4/5] cursor-grab overflow-hidden rounded-lg border bg-white active:cursor-grabbing ${dragFrom === index ? "border-brand-olive opacity-50" : "border-slate-200"}`}
                        >
                          {slide.type === "video" ? (
                            <video src={slide.url} muted preload="metadata" className="pointer-events-none h-full w-full object-cover" />
                          ) : (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={slide.url} alt={`Slide ${index + 1}`} draggable={false} className="pointer-events-none h-full w-full object-cover" />
                          )}
                          <span className="absolute left-1 top-1 rounded-full bg-black/60 px-1.5 text-[10px] font-semibold text-white">{index + 1}</span>
                          <span className="absolute inset-x-0 bottom-0 flex justify-between bg-gradient-to-t from-black/60 to-transparent p-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                            <button type="button" aria-label={`Move slide ${index + 1} earlier`} disabled={index === 0} onClick={() => moveSlide(index, index - 1)} className="rounded px-1 text-xs font-bold text-white disabled:opacity-30">
                              ‹
                            </button>
                            <button type="button" aria-label={`Move slide ${index + 1} later`} disabled={index === mediaUrls.length - 1} onClick={() => moveSlide(index, index + 1)} className="rounded px-1 text-xs font-bold text-white disabled:opacity-30">
                              ›
                            </button>
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
                <div className="flex flex-wrap gap-2 text-xs font-semibold">
                  <button type="button" onClick={() => void pickCreative("replace")} className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-slate-900 hover:bg-slate-50">
                    Replace
                  </button>
                  {isCarousel && (
                    <button type="button" onClick={() => void pickCreative("add")} className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-slate-900 hover:bg-slate-50">
                      Add slides
                    </button>
                  )}
                  <button type="button" onClick={removeCreative} className="rounded-full px-2 py-1.5 text-rose-600 hover:bg-rose-50">
                    Remove
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void pickCreative()}
                disabled={!isDropboxConfigured()}
                className="mx-auto flex aspect-[4/5] w-40 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-white px-4 text-center text-slate-500 enabled:hover:border-[#0061FE] enabled:hover:text-[#0061FE] disabled:cursor-not-allowed sm:w-full"
              >
                <svg className="h-9 w-9" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <path d="M6 2 0 5.9l6 3.9 6-3.9L6 2Zm12 0-6 3.9 6 3.9 6-3.9L18 2ZM0 13.7l6 3.9 6-3.9-6-3.9-6 3.9Zm18-3.9-6 3.9 6 3.9 6-3.9-6-3.9ZM6 18.9l6 3.9 6-3.9-6-3.9-6 3.9Z" />
                </svg>
                {isDropboxConfigured() ? (
                  <>
                    <span className="text-sm font-medium">Choose from Dropbox</span>
                    <span className="text-[11px] text-slate-400">{isCarousel ? "Pick all the slides at once, numbered files keep their order" : "Image or video, 4:5 works best"}</span>
                  </>
                ) : (
                  <span className="text-xs">Dropbox isn&apos;t connected to Cream yet</span>
                )}
              </button>
            )}
            {hasStory && slides.length > 0 && (
              <div className="mt-3 flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                {storyItem ? (
                  storyItem.type === "video" ? (
                    <video src={storyItem.url} muted playsInline className="h-16 w-9 shrink-0 rounded-md border border-slate-200 object-cover" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={storyItem.url} alt="" className="h-16 w-9 shrink-0 rounded-md border border-slate-200 object-cover" />
                  )
                ) : (
                  <span className="flex h-16 w-9 shrink-0 items-center justify-center rounded-md border border-dashed border-slate-300 text-[10px] font-semibold text-slate-400">9:16</span>
                )}
                <div className="min-w-0 flex-1 text-xs">
                  <p className="font-semibold text-slate-900">Story version (9:16)</p>
                  <p className="text-slate-500">{storyItem ? "Goes to Stories, the post above goes to the feed." : "Without it, the post creative is used for the Story too."}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 text-xs">
                  <button type="button" onClick={() => void pickStory()} disabled={!isDropboxConfigured()} className="rounded-full border border-slate-300 bg-white px-3 py-1 font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">
                    {storyItem ? "Change" : "Add story size"}
                  </button>
                  {storyItem && (
                    <button type="button" onClick={() => setMediaUrls(mediaUrls.slice(0, 1))} className="font-semibold text-rose-600 hover:underline">
                      Remove
                    </button>
                  )}
                </div>
              </div>
            )}
            {pickError && <p className="mt-2 text-xs text-rose-600">{pickError}</p>}
            {/* A Story has no cover: it plays straight away, so the cover box only shows for feed videos. */}
            {videoIsFile && (!mediaUrls.length || hasStory) && !lowerType.startsWith("story") && (
              <div className={`mt-3 flex items-center gap-3 rounded-xl border px-3 py-2.5 border-slate-200 bg-white`}>
                {imageAssetUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imageAssetUrl} alt="" onError={(e) => void switchToCreamProxy(e.currentTarget, imageAssetUrl)} className="h-14 w-11 shrink-0 rounded-md border border-slate-200 object-cover" />
                ) : (
                  <span className="flex h-14 w-11 shrink-0 items-center justify-center rounded-md border border-dashed border-slate-300 text-slate-400">
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                      <rect x="3" y="3" width="18" height="18" rx="2" />
                      <circle cx="8.5" cy="8.5" r="1.5" />
                      <path d="M21 15l-5-5L5 21" />
                    </svg>
                  </span>
                )}
                <div className="min-w-0 flex-1 text-xs">
                  <p className="font-semibold text-slate-900">Cover image</p>
                  <p className="text-slate-500">{imageAssetUrl ? "Shown before the video plays." : "Shown on the calendar and before the video plays."}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 text-xs">
                  <button type="button" onClick={() => void pickCover()} className="rounded-full border border-slate-300 bg-white px-3 py-1 font-semibold text-slate-900 hover:bg-slate-50">
                    {imageAssetUrl ? "Change cover" : "Add cover"}
                  </button>
                  {imageAssetUrl && (
                    <button type="button" onClick={() => setImageAssetUrl("")} className="font-semibold text-rose-600 hover:underline">
                      Remove
                    </button>
                  )}
                </div>
              </div>
            )}
          </aside>

          {/* Right: details in tabs */}
          <div className="flex min-w-0 flex-col sm:min-h-0 sm:flex-1">
            <div className="flex shrink-0 gap-1 border-b border-slate-200 px-5">
              {tabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-medium ${
                    activeTab === tab.key ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {tab.label}
                  {tab.dot && <span title={tab.dotTitle} aria-label={tab.dotTitle} className={`ml-2 inline-block h-2.5 w-2.5 rounded-full align-middle ${tab.dot}`} />}
                </button>
              ))}
            </div>

            <div className="space-y-6 px-5 py-5 sm:min-h-0 sm:flex-1 sm:overflow-y-auto">
              {activeTab === "post" && (
                <>
                  <section className="space-y-3">
                    <p className={sectionTitle}>Schedule and format</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className={label}>
                          Date <span className="text-rose-500">*</span>
                        </label>
                        <input type="date" value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} className={field} />
                      </div>
                      <div>
                        <label className={label}>Time</label>
                        <TimeField value={scheduledTime} onChange={setScheduledTime} className={field} />
                      </div>
                      {platforms.some((p) => AUTO_PLATFORM_KEYS.includes(p)) && (
                        <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                          <label className="flex items-start gap-3 text-sm text-slate-800">
                            <input type="checkbox" checked={autoPublish} onChange={(e) => setAutoPublish(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-olive" />
                            <span>
                              <span className="font-semibold">Publish automatically</span>
                              <span className="block text-xs text-slate-500">
                                {connectedTo === undefined
                                  ? "Checking this client's connected accounts…"
                                  : autoTargets.length
                                    ? `Cream posts it to ${autoTargets.join(", ").replace(/, ([^,]*)$/, " and $1")} at this date and time (Dubai), once it's approved.${
                                        notConnected.length
                                          ? ` ${notConnected.map((p) => PLATFORM_LABELS[p] ?? p.charAt(0).toUpperCase() + p.slice(1)).join(" and ")} ${notConnected.length > 1 ? "aren't" : "isn't"} connected, so the team posts ${notConnected.length > 1 ? "those" : "that"} by hand.`
                                          : ""
                                      }`
                                    : "This client isn't connected to any social account yet, so nothing will post automatically. Connect the accounts in the Settings tab."}
                              </span>
                            </span>
                          </label>
                          {autoPublish && publishProblem && <p className="mt-2 text-xs font-semibold text-rose-600">{publishProblem}</p>}
                          {autoPublish && post && approved === false && workflowStatus !== "published" && (
                            <div className="mt-2 flex flex-wrap items-center gap-3">
                              <p className="text-xs text-slate-600">
                                Waiting for approval. It only publishes once the client approves it on the shared calendar{isSuperAdmin ? ", or you approve it here on their behalf" : ""}.
                              </p>
                              {isSuperAdmin && (
                                <button
                                  type="button"
                                  disabled={approving}
                                  onClick={() => void approveInternally()}
                                  className="rounded-full bg-brand-olive px-4 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                                >
                                  {approving ? "Approving…" : "Approve on behalf of the client"}
                                </button>
                              )}
                            </div>
                          )}
                          {approveNote && <p className="mt-2 text-xs text-slate-600">{approveNote}</p>}
                          {Object.keys(publishResults).length > 0 && (
                            <ul className="mt-3 space-y-1 text-xs">
                              {Object.entries(publishResults).map(([platform, r]) => (
                                <li key={platform} className={r.status === "published" ? "text-green-700" : r.status === "removed" ? "text-slate-500" : r.status === "processing" || r.status === "retrying" ? "text-amber-700" : "text-rose-600"}>
                                  {platform === "instagram" ? "Instagram" : platform === "facebook" ? "Facebook" : PLATFORM_LABELS[platform] ?? platform}:{" "}
                                  {r.status === "published" ? (
                                    r.url ? (
                                      <a href={r.url} target="_blank" rel="noopener noreferrer" className="underline">
                                        published
                                      </a>
                                    ) : (
                                      "published"
                                    )
                                  ) : r.status === "removed" ? (
                                    "removed"
                                  ) : r.status === "processing" ? (
                                    "Instagram is still processing the video. It goes out automatically within a few minutes."
                                  ) : r.status === "retrying" ? (
                                    r.error ?? "Waiting a moment for Meta. Cream tries again automatically."
                                  ) : (
                                    `failed: ${r.error ?? "unknown error"}`
                                  )}
                                  {r.status === "published" && r.error ? ` (${r.error})` : ""}
                                </li>
                              ))}
                            </ul>
                          )}
                          {post && (workflowStatus === "for_publishing" || (workflowStatus === "published" && Object.values(publishResults).some((r) => r.status === "failed"))) && (
                            <div className="mt-3 flex flex-wrap items-center gap-3">
                              <button
                                type="button"
                                disabled={publishing}
                                onClick={async () => {
                                  setPublishing(true);
                                  setPublishNote(null);
                                  try {
                                    const { data } = await supabaseClient.auth.getSession();
                                    const res = await fetch(`/api/social-media/${projectId}/publish-now`, {
                                      method: "POST",
                                      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
                                      body: JSON.stringify({ postId: post.id }),
                                    });
                                    const body = (await res.json().catch(() => ({}))) as { error?: string; skipped?: string };
                                    if (!res.ok) throw new Error(body.error ?? "Publishing failed");
                                    const fresh = await supabaseClient.from("social_posts").select("publish_results, workflow_status").eq("id", post.id).maybeSingle();
                                    setPublishResults((fresh.data?.publish_results as typeof publishResults) ?? {});
                                    if (fresh.data?.workflow_status === "published") setWorkflowStatus("published");
                                    setPublishNote(body.skipped ? "It's already being published." : "Done. See the results above.");
                                  } catch (e) {
                                    setPublishNote(e instanceof Error ? e.message : "Publishing failed");
                                  } finally {
                                    setPublishing(false);
                                  }
                                }}
                                className="rounded-full bg-brand-brown px-4 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                              >
                                {publishing ? "Publishing…" : workflowStatus === "published" ? "Retry failed platforms" : "Publish now"}
                              </button>
                              {publishNote && <span className="text-xs text-slate-600">{publishNote}</span>}
                            </div>
                          )}
                          {post && Object.values(publishResults).some((r) => r.status === "published") && (
                            <div className="mt-3 flex flex-wrap items-center gap-3">
                              <button
                                type="button"
                                disabled={publishing}
                                onClick={async () => {
                                  if (!confirmRemove) {
                                    setConfirmRemove(true);
                                    return;
                                  }
                                  setConfirmRemove(false);
                                  setPublishing(true);
                                  setPublishNote(null);
                                  try {
                                    const { data } = await supabaseClient.auth.getSession();
                                    const res = await fetch(`/api/social-media/${projectId}/remove`, {
                                      method: "POST",
                                      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
                                      body: JSON.stringify({ postId: post.id }),
                                    });
                                    const body = (await res.json().catch(() => ({}))) as { error?: string };
                                    if (!res.ok) throw new Error(body.error ?? "Removal failed");
                                    const fresh = await supabaseClient.from("social_posts").select("publish_results").eq("id", post.id).maybeSingle();
                                    setPublishResults((fresh.data?.publish_results as typeof publishResults) ?? {});
                                    setPublishNote("Done. See the results above.");
                                  } catch (e) {
                                    setPublishNote(e instanceof Error ? e.message : "Removal failed");
                                  } finally {
                                    setPublishing(false);
                                  }
                                }}
                                className="rounded-full border border-rose-200 bg-white px-4 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                              >
                                {confirmRemove ? "Yes, delete it (can't be undone)" : "Delete the published post"}
                              </button>
                              {confirmRemove && (
                                <button type="button" onClick={() => setConfirmRemove(false)} className="text-xs font-semibold text-slate-500 hover:text-slate-900">
                                  Cancel
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                      <div>
                        <label className={label}>
                          Content type <span className="text-rose-500">*</span>
                        </label>
                        <select value={contentType} onChange={(e) => setContentType(e.target.value)} className={field}>
                          <option value="">Choose a format</option>
                          {CONTENT_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={label}>
                          Post type <span className="text-rose-500">*</span>
                        </label>
                        <div className="flex h-10 overflow-hidden rounded-lg border border-slate-300">
                          {(["organic", "boosted"] as PostType[]).map((type) => (
                            <button
                              key={type}
                              type="button"
                              onClick={() => setPostType(type)}
                              className={`flex-1 text-sm font-medium capitalize ${postType === type ? "bg-brand-olive text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                            >
                              {type}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    {postType === "boosted" && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                        <p className="mb-2 text-xs font-semibold text-amber-900">Boost budget per platform (⃃)</p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {[...platforms, "youtube", "google"]
                            .filter((p, i, arr) => arr.indexOf(p) === i)
                            .map((p) => (
                              <label key={p} className="flex items-center gap-2">
                                <span className="w-20 text-xs text-slate-700">{PLATFORM_LABELS[p.toLowerCase()] || p.charAt(0).toUpperCase() + p.slice(1)}</span>
                                <input
                                  type="number"
                                  min="0"
                                  value={platformBudgets[p] || 0}
                                  onChange={(e) => updatePlatformBudget(p, Number(e.target.value))}
                                  className="h-9 flex-1 rounded-lg border border-amber-200 bg-white px-2 text-sm text-slate-900"
                                />
                              </label>
                            ))}
                        </div>
                        <p className="mt-2 text-xs text-amber-900">Total: {sharedFormatMoney(totalBudget)}</p>
                      </div>
                    )}
                  </section>

                  <section className="space-y-2">
                    <p className={sectionTitle}>
                      Platforms <span className="text-rose-500">*</span>
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {offeredPlatforms.length === 0 && (
                        <p className="text-xs text-slate-500">No platforms are assigned to this calendar. Pick them in the calendar&apos;s Settings.</p>
                      )}
                      {offeredPlatforms.map((p) => {
                        const on = platforms.includes(p);
                        const key = p;
                        const name = PLATFORM_LABELS[key] || p.charAt(0).toUpperCase() + p.slice(1);
                        // Only connected accounts can be picked. One already ticked can still be unticked.
                        const notConnected = connectedTo !== undefined && !connectedTo[key];
                        const locked = notConnected && !on;
                        const tip = notConnected ? `${name} isn't connected for this client. Connect it in the Settings tab first.` : null;
                        return (
                          <span key={p} className="group relative">
                            <button
                              type="button"
                              onClick={() => !locked && togglePlatform(p)}
                              disabled={locked}
                              aria-pressed={on}
                              aria-describedby={tip ? `platform-tip-${key}` : undefined}
                              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                                notConnected
                                  ? on
                                    ? "border-dashed border-rose-300 bg-rose-50 text-rose-600"
                                    : "cursor-not-allowed border-dashed border-slate-300 bg-white text-slate-400"
                                  : on
                                    ? "border-brand-olive bg-brand-olive-tint text-brand-brown"
                                    : "border-slate-300 bg-white text-slate-500 hover:border-slate-400"
                              }`}
                            >
                              <span className={notConnected ? "opacity-60" : ""}>{PLATFORM_ICONS[key]}</span>
                              <span>{name}</span>
                            </button>
                            {tip && (
                              <span
                                id={`platform-tip-${key}`}
                                role="tooltip"
                                className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 hidden w-60 -translate-x-1/2 rounded-lg bg-slate-900 px-3 py-2 text-xs leading-snug text-white shadow-lg group-hover:block group-focus-within:block"
                              >
                                {on ? `${tip} Untick it so the post can go Live.` : tip}
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  </section>

                  <section className="space-y-3">
                    <p className={sectionTitle}>Copy</p>
                    <div>
                      <label className={label}>
                        Subject <span className="text-rose-500">*</span>
                      </label>
                      <input type="text" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Short title shown on the calendar" className={field} />
                    </div>
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label className="text-xs font-medium text-slate-600">Caption</label>
                        <span className="flex items-center gap-2 text-xs text-slate-400">
                          <span>
                            {shownCaption.length.toLocaleString("en-GB")}
                            {CAPTION_LIMITS[captionTab] ? ` / ${CAPTION_LIMITS[captionTab].toLocaleString("en-GB")}` : ""} characters
                            {hashtagCount > 0 ? ` · ${hashtagCount} hashtags` : ""}
                          </span>
                          <button
                            type="button"
                            disabled={!shownCaption}
                            onClick={() => {
                              void navigator.clipboard.writeText(shownCaption).then(() => {
                                setCaptionCopied(true);
                                setTimeout(() => setCaptionCopied(false), 1500);
                              });
                            }}
                            title={captionCopied ? "Copied" : "Copy caption"}
                            aria-label="Copy caption"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-1.5 py-1 font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                          >
                            {captionCopied ? (
                              <svg className="h-3.5 w-3.5 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
                                <path d="M5 13l4 4L19 7" />
                              </svg>
                            ) : (
                              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                                <rect x="9" y="9" width="11" height="11" rx="2" />
                                <path d="M5 15V5a2 2 0 0 1 2-2h10" />
                              </svg>
                            )}
                            {captionCopied ? "Copied" : "Copy"}
                          </button>
                        </span>
                      </div>
                      {captionPlatforms.length > 1 && (
                        <div className="mb-2 flex flex-wrap items-center gap-1.5">
                          {["all", ...captionPlatforms].map((p) => {
                            const on = captionTab === p;
                            const own = p !== "all" && platformCaptions[p] !== undefined && platformCaptions[p].trim() !== caption.trim();
                            return (
                              <button
                                key={p}
                                type="button"
                                onClick={() => setCaptionTab(p)}
                                aria-pressed={on}
                                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                                  on ? "border-brand-olive bg-brand-olive-tint text-brand-brown" : "border-slate-300 bg-white text-slate-500 hover:border-slate-400"
                                }`}
                              >
                                {p === "all" ? "All platforms" : (
                                  <>
                                    {PLATFORM_ICONS[p]}
                                    <span>{PLATFORM_LABELS[p] || p.charAt(0).toUpperCase() + p.slice(1)}</span>
                                  </>
                                )}
                                {own && <span className="h-1.5 w-1.5 rounded-full bg-brand-olive" aria-label="Own caption" />}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {captionTab !== "all" && (
                        <p className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          {platformCaptions[captionTab] !== undefined && platformCaptions[captionTab].trim() !== caption.trim()
                            ? `This caption is only used on ${PLATFORM_LABELS[captionTab] || captionTab.charAt(0).toUpperCase() + captionTab.slice(1)}.`
                            : `Same as the main caption. Edit it here to change it for ${PLATFORM_LABELS[captionTab] || captionTab.charAt(0).toUpperCase() + captionTab.slice(1)} only.`}
                          {platformCaptions[captionTab] !== undefined && platformCaptions[captionTab].trim() !== caption.trim() && (
                            <button
                              type="button"
                              onClick={() =>
                                setPlatformCaptions((prev) => {
                                  const next = { ...prev };
                                  delete next[captionTab];
                                  return next;
                                })
                              }
                              className="font-semibold text-slate-600 underline hover:no-underline"
                            >
                              Use the main caption
                            </button>
                          )}
                        </p>
                      )}
                      {clientCaptionEdit && captionTab === "all" && (
                        <p className="mb-1.5 rounded-lg bg-blue-50 px-3 py-1.5 text-xs text-blue-800">
                          Edited by the client: <span className="font-semibold">{clientCaptionEdit.client_name}</span> on{" "}
                          {new Date(clientCaptionEdit.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                          {clientCaptionEdit.previous_caption ? (
                            <>
                              {" · "}
                              <button type="button" onClick={() => setCaption(clientCaptionEdit.previous_caption ?? "")} className="font-semibold underline hover:no-underline">
                                Put back our version
                              </button>
                            </>
                          ) : null}
                        </p>
                      )}
                      <div className="relative">
                        <textarea
                          ref={captionRef}
                          value={captionTab === "all" ? caption : platformCaptions[captionTab] ?? caption}
                          onChange={(e) =>
                            captionTab === "all" ? setCaption(e.target.value) : setPlatformCaptions((prev) => ({ ...prev, [captionTab]: e.target.value }))
                          }
                          rows={8}
                          placeholder="Write the caption"
                          className={`${area} ${CAPTION_LIMITS[captionTab] && shownCaption.length > CAPTION_LIMITS[captionTab] ? "border-rose-400" : ""}`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                          aria-label="Add emoji"
                          className="absolute bottom-2 right-2 rounded-md px-1.5 py-1 text-base hover:bg-slate-100"
                        >
                          😀
                        </button>
                        {showEmojiPicker && (
                          <div className="absolute bottom-10 right-0 z-20 w-64 rounded-lg border border-slate-200 bg-white p-2 shadow-xl">
                            <div className="grid grid-cols-8 gap-1">
                              {EMOJI_LIST.map((emoji) => (
                                <button key={emoji} type="button" onClick={() => insertEmoji(emoji)} className="flex h-7 w-7 items-center justify-center rounded hover:bg-slate-100">
                                  {emoji}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </section>
                </>
              )}

              {activeTab === "design" && (
                <section className="space-y-5">
                  <div className="rounded-2xl border border-slate-200 bg-white">
                    <p className="border-b border-slate-200 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-slate-900">Design and editing</p>
                    <div className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center">
                      <div className="sm:w-56 sm:shrink-0">
                        <p className="text-sm font-medium text-slate-900">{TEAM_ROLES.creative_ids.label}</p>
                        <p className="text-xs text-slate-500">{TEAM_ROLES.creative_ids.description}</p>
                      </div>
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                        {assignedCreativeIds
                          .map((id) => staff.find((person) => person.id === id))
                          .filter((person): person is TeamUser & { name: string } => Boolean(person))
                          .map((person) => (
                            <span key={person.id} className="inline-flex h-8 items-center gap-2 rounded-full border border-slate-200 bg-slate-50 pl-1 pr-2.5 text-sm text-slate-900">
                              <Avatar user={person} size="h-6 w-6 text-[9px]" />
                              {person.name}
                              <button
                                type="button"
                                onClick={() => setAssignedCreativeIds((current) => current.filter((id) => id !== person.id))}
                                aria-label={`Remove ${person.name}`}
                                className="text-slate-400 hover:text-rose-600"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        {assignedCreativeIds.length === 0 && <span className="text-sm text-amber-700">Not assigned</span>}
                      </div>
                      <div className="sm:ml-auto">
                        <AddPersonPicker users={staff} selectedIds={assignedCreativeIds} onChange={setAssignedCreativeIds} />
                      </div>
                    </div>
                  </div>
                  <p className="-mt-2 text-xs text-slate-500">
                    {accountCreativeIds[0]
                      ? `Starts with ${staff.find((person) => person.id === accountCreativeIds[0])?.name ?? "the main Creative"}, the account's main Creative in Team Management. Saved with the post.`
                      : "No Creative is set for this account in Team Management yet. Assign someone here."}
                  </p>
                </section>
              )}

              {activeTab === "history" && (
                <section>
                  {historyItems === null ? (
                    <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
                  ) : historyItems.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">Nothing recorded yet. Stage moves, designer changes, client replies and caption edits will show here.</p>
                  ) : (
                    <ol className="relative space-y-4 border-l border-slate-200 pl-5">
                      {historyItems.map((item) => (
                        <li key={item.id} className="relative">
                          <span className={`absolute -left-[26px] top-1 h-3 w-3 rounded-full ring-4 ring-white ${item.client ? "bg-blue-500" : "bg-brand-olive"}`} />
                          <p className="text-sm text-slate-800">
                            <span className="font-semibold text-slate-900">{item.who}</span>
                            {item.client && <span className="ml-1 rounded-full bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">Client</span>} {item.text}
                          </p>
                          {item.note && <p className="mt-1 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">{item.note}</p>}
                          <p className="mt-0.5 text-xs text-slate-400">
                            {new Date(item.at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", hour12: true, minute: "2-digit" }).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase())}
                          </p>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              )}

              {activeTab === "production" && (
                <section className="space-y-4">
                  <div>
                    <label className={label}>Requires a shoot?</label>
                    <div className="grid w-full max-w-xs grid-cols-2 overflow-hidden rounded-lg border border-slate-300">
                      {[
                        { value: true, text: "Yes" },
                        { value: false, text: "No" },
                      ].map((option) => (
                        <button
                          key={option.text}
                          type="button"
                          onClick={() => setRequiresShootChoice(option.value)}
                          className={`h-10 text-sm font-medium ${requiresShoot === option.value ? "bg-brand-olive text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                        >
                          {option.text}
                        </button>
                      ))}
                    </div>
                  </div>

                  {requiresShoot && (
                    <>
                      <div>
                        <label className={label}>Status</label>
                        <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-300 sm:grid-cols-4">
                          {shootStatuses.map((item) => (
                            <button
                              key={item.key}
                              type="button"
                              onClick={() => setShootStatus(item.key)}
                              disabled={item.key === "completed" && !rawAssetsLink.trim()}
                              title={item.key === "completed" && !rawAssetsLink.trim() ? "Add the assets folder first" : undefined}
                              className={`h-10 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40 ${shootStatus === item.key ? "bg-brand-olive text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className={label}>Shoot date</label>
                          <input type="date" value={shootDate} onChange={(e) => setShootDate(e.target.value)} className={field} />
                        </div>
                        <div>
                          <label className={label}>Hours</label>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            max={hoursInfo && hoursInfo.allotted !== null ? Math.max(0, hoursInfo.allotted - hoursInfo.usedElsewhere) : undefined}
                            value={shootHours}
                            disabled={!hoursInfo || hoursInfo.allotted === null}
                            onChange={(e) => setShootHours(e.target.value)}
                            placeholder={!hoursInfo ? "Pick a shoot date first" : hoursInfo.allotted === null ? "No shoot hours this month" : "0"}
                            className={`${field} disabled:cursor-not-allowed disabled:bg-slate-50`}
                          />
                          {hoursInfo && (
                            <p className={`mt-1.5 text-xs ${hoursLeft !== null && hoursLeft < 0 ? "font-semibold text-rose-600" : "text-slate-500"}`}>
                              {hoursInfo.allotted === null
                                ? `No shoot hours set for ${hoursInfo.month}. Set them in the Shoot Hours tab.`
                                : `${formatHours(hoursLeft ?? 0)} of ${formatHours(hoursInfo.allotted)} left in ${hoursInfo.month}${hoursLeft !== null && hoursLeft < 0 ? " (over the allowance)" : ""}`}
                            </p>
                          )}
                        </div>
                      </div>
                      <div>
                        <label className={label}>Assets</label>
                        <div className="flex gap-2">
                          <input type="url" value={rawAssetsLink} onChange={(e) => setRawAssetsLink(e.target.value)} placeholder="Choose the assets folder from Dropbox" className={field} />
                          {rawAssetsLink.trim() ? (
                            // With a folder set, the Dropbox button opens it.
                            <a
                              href={rawAssetsLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Open the assets folder in Dropbox"
                              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-[#0061FE]/30 bg-white px-3 text-sm font-semibold text-[#0061FE] hover:bg-[#0061FE]/5"
                            >
                              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                                <path d="M6 2 0 5.9l6 3.9 6-3.9L6 2Zm12 0-6 3.9 6 3.9 6-3.9L18 2ZM0 13.7l6 3.9 6-3.9-6-3.9-6 3.9Zm18-3.9-6 3.9 6 3.9 6-3.9-6-3.9ZM6 18.9l6 3.9 6-3.9-6-3.9-6 3.9Z" />
                              </svg>
                              Open in Dropbox
                            </a>
                          ) : (
                            <DropboxChooseButton compact folderselect label="Choose the assets folder from Dropbox" onChoose={(file) => setRawAssetsLink(file.link)} />
                          )}
                        </div>
                        {rawAssetsLink.trim() && (
                          <button type="button" onClick={() => setRawAssetsLink("")} className="mt-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 hover:underline">
                            Choose a different folder
                          </button>
                        )}
                      </div>
                      <div>
                        <label className={label}>Brief</label>
                        <div className="relative flex items-center gap-3 rounded-xl border border-slate-200 bg-brand-cream/60 px-3 py-2.5">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-brand-olive shadow-sm">
                            <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                              <rect x="3" y="3" width="7" height="9" rx="1" />
                              <rect x="14" y="3" width="7" height="5" rx="1" />
                              <rect x="14" y="12" width="7" height="9" rx="1" />
                              <rect x="3" y="16" width="7" height="5" rx="1" />
                            </svg>
                          </span>
                          <p className={`min-w-0 flex-1 truncate text-sm font-medium ${danoteBoardId ? "text-slate-900" : "text-slate-500"}`}>
                            {danoteBoardId ? `${boardName ?? "Shoot brief"} Board` : "No board yet"}
                          </p>
                          {danoteBoardId ? (
                            <button
                              type="button"
                              onClick={() => setBriefOpen(true)}
                              title="Open the board"
                              aria-label="Open the board"
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-brown text-white hover:opacity-90"
                            >
                              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                                <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                              </svg>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={briefBusy}
                              onClick={() => setBoardPicker((open) => !open)}
                              title="Add a board"
                              aria-label="Add a board"
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-brown text-white hover:opacity-90 disabled:opacity-50"
                            >
                              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
                                <path d="M12 5v14M5 12h14" />
                              </svg>
                            </button>
                          )}
                          {boardPicker && !danoteBoardId && (
                            <>
                              <div className="fixed inset-0 z-10" onClick={() => setBoardPicker(false)} />
                              <div className="absolute bottom-full right-0 z-20 mb-2 w-80 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setBoardPicker(false);
                                    void openBrief();
                                  }}
                                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm font-semibold text-brand-olive hover:bg-brand-olive-tint"
                                >
                                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
                                    <path d="M12 5v14M5 12h14" />
                                  </svg>
                                  Create a new board
                                </button>
                                <input
                                  autoFocus
                                  value={boardSearch}
                                  onChange={(e) => setBoardSearch(e.target.value)}
                                  placeholder="Search boards"
                                  className="my-1.5 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
                                />
                                <div className="max-h-64 overflow-y-auto">
                                  {boardList === null ? (
                                    <p className="px-2 py-3 text-sm text-slate-500">Loading boards</p>
                                  ) : (
                                    (() => {
                                      const term = boardSearch.trim().toLowerCase();
                                      const shown = boardList.filter((board) => !term || board.name.toLowerCase().includes(term));
                                      return shown.length ? (
                                        shown.map((board) => (
                                          <button
                                            key={board.id}
                                            type="button"
                                            onClick={() => void linkBoard(board.id)}
                                            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-slate-800 hover:bg-slate-50"
                                          >
                                            <span className="h-2 w-2 shrink-0 rounded-sm bg-brand-olive" />
                                            <span className="truncate">{board.name.replace(/:\s*shoot brief$/i, "")}</span>
                                          </button>
                                        ))
                                      ) : (
                                        <p className="px-2 py-3 text-sm text-slate-500">No boards found.</p>
                                      );
                                    })()
                                  )}
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                        {briefError && <p className="mt-1.5 text-xs text-rose-600">{briefError}</p>}
                      </div>
                    </>
                  )}
                </section>
              )}
            </div>

            {/* Footer */}
            <div className="shrink-0 border-t border-slate-200 px-5 py-3">
              <div className="flex items-center justify-between gap-3">
                {post ? (
                  confirmDelete ? (
                    <div className="flex items-center gap-2 text-sm">
                      <span className="text-rose-700">Delete this post for good?</span>
                      <button type="button" onClick={() => void handleDelete()} className="rounded-full bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700">
                        Delete
                      </button>
                      <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-full border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700">
                        Keep
                      </button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setConfirmDelete(true)} className="text-sm font-medium text-slate-500 hover:text-rose-600">
                      Delete post
                    </button>
                  )
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button type="button" onClick={onClose} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={saving}
                    className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {saving ? "Saving..." : post ? "Save changes" : "Create post"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

    </div>
    {/* Pop-up at the bottom of the screen: what a stage still needs, or why the post can't be saved yet */}
    {((attemptedStep && attemptedProblems.length > 0) || validationErrors.length > 0) && (
      <div role="alert" className="fixed bottom-6 left-1/2 z-[100001] w-[min(92vw,520px)] -translate-x-1/2 rounded-2xl border border-amber-200 bg-white px-4 py-3 text-sm text-slate-800 shadow-2xl">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
            </svg>
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-slate-900">{validationErrors.length > 0 ? "Before saving:" : `Before it can move to ${attemptedStep?.label}:`}</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-700">
              {(validationErrors.length > 0 ? validationErrors : attemptedProblems).map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            onClick={() => {
              setStageAttempt(null);
              setValidationErrors([]);
            }}
            aria-label="Dismiss"
            className="rounded-lg p-1 text-lg leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            ×
          </button>
        </div>
      </div>
    )}
    </>,
    document.body,
  );
}
