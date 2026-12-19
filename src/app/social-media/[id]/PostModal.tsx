"use client";

import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import { PLATFORM_ICONS, EMOJI_LIST } from "./socialMediaUtils";
import DropboxChooseButton from "@/components/DropboxChooseButton";
import { IMAGE_EXTENSIONS, VIDEO_EXTENSIONS, assetPreviewSrc, chooseFromDropbox, videoPlaybackSrc, fallBackToFullImage, isDropboxConfigured, isDropboxLink, isVideoFile, toDropboxRawLink } from "@/lib/dropbox";

// Helper to properly encode image URLs with spaces in path
function getImageUrl(url: string | null): string {
  if (!url) return "";
  if (url.startsWith("http") || url.startsWith("data:")) return url;
  return url.split("/").map((segment, i) => i === 0 ? segment : encodeURIComponent(decodeURIComponent(segment))).join("/");
}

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
  shoot_status: ShootStatus;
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
  { key: "production", label: "Production" },
  { key: "creatives_approval", label: "Creative Development" },
  { key: "creative_approval", label: "Creative Approval" },
  { key: "captions", label: "Copywriting" },
  { key: "final_approval", label: "Final Approval" },
  { key: "for_publishing", label: "Scheduled" },
  { key: "published", label: "Live" },
];

const CONTENT_TYPES = [
  "Reel (9:16)",
  "Static Post (4:5)",
  "Static Post (4:5) + Story (9:16)",
  "Story (9:16)",
  "Carousel Post (4:5)",
  "Long-Form Video (16:9)",
  "WhatsApp (1:1)",
  "Ad Creatives (Check dimensions on notes)",
];

const PLATFORM_LABELS: Record<string, string> = { tiktok: "TikTok", youtube: "YouTube", whatsapp: "WhatsApp", linkedin: "LinkedIn", x: "X" };

export default function PostModal({ post, projectId, projectInfo, availablePlatforms, onClose, onSaved }: Props) {
  // Basic fields - auto-select IG and FB for new posts
  const [platforms, setPlatforms] = useState<string[]>(post?.platforms || ["instagram", "facebook"]);
  const [subject, setSubject] = useState(post?.subject || "");
  const [caption, setCaption] = useState(post?.caption || "");
  const [scheduledDate, setScheduledDate] = useState(post?.scheduled_date ? post.scheduled_date.slice(0, 10) : "");
  const [scheduledTime, setScheduledTime] = useState(post?.scheduled_time || "12:00");
  const [status, setStatus] = useState<Post["status"]>(post?.status || "draft");
  const [workflowStatus, setWorkflowStatus] = useState<WorkflowStatus>(post?.workflow_status || "production");
  const [hashtags, setHashtags] = useState(post?.hashtags?.join(" ") || "");
  
  // New fields
  const [postType, setPostType] = useState<PostType>(post?.post_type || "organic");
  const [contentType, setContentType] = useState(post?.content_type || "");
  const [imageAssetUrl, setImageAssetUrl] = useState(post?.image_asset_url || "");
  const [videoUrl, setVideoUrl] = useState(post?.video_url || "");
  const [firstComment, setFirstComment] = useState(post?.first_comment || "");
  const [platformBudgets, setPlatformBudgets] = useState<Record<string, number>>(post?.platform_budgets || {});
  
  // Shoot details
  const [shootStatus, setShootStatus] = useState<ShootStatus>(post?.shoot_status || "pending");
  const [shootDate, setShootDate] = useState(post?.shoot_date || "");
  const [shootTime, setShootTime] = useState(post?.shoot_time || "");
  const [shootCount, setShootCount] = useState(post?.shoot_count || 0);
  const [rawAssetsLink, setRawAssetsLink] = useState(post?.raw_assets_link || "");
  const [shootNotes, setShootNotes] = useState(post?.shoot_notes || "");
  
  // Creatives
  const [creativeNotes, setCreativeNotes] = useState(post?.creative_notes || "");
  const [assignedCreativeIds, setAssignedCreativeIds] = useState<string[]>(post?.assigned_creative_ids || []);
  const [creativeSearch, setCreativeSearch] = useState("");
  const [showCreativeSuggestions, setShowCreativeSuggestions] = useState(false);
  const [allUsers, setAllUsers] = useState<{ id: string; name: string }[]>([]);
  
  // Danote board association
  const [danoteBoardId, setDanoteBoardId] = useState(post?.danote_board_id || "");
  
  // UI state
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<"post" | "shoot" | "creative">("post");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const captionRef = useRef<HTMLTextAreaElement>(null);

  // Sync state when post prop changes (rehydration)
  useEffect(() => {
    if (post) {
      setPlatforms(post.platforms || ["instagram", "facebook"]);
      setSubject(post.subject || "");
      setCaption(post.caption || "");
      setScheduledDate(post.scheduled_date ? post.scheduled_date.slice(0, 10) : "");
      setScheduledTime(post.scheduled_time || "12:00");
      setStatus(post.status || "draft");
      setWorkflowStatus(post.workflow_status || "captions");
      setHashtags(post.hashtags?.join(" ") || "");
      setPostType(post.post_type || "organic");
      setContentType(post.content_type || "");
      setImageAssetUrl(post.image_asset_url || "");
      setVideoUrl(post.video_url || "");
      setFirstComment(post.first_comment || "");
      setPlatformBudgets(post.platform_budgets || {});
      setShootStatus(post.shoot_status || "pending");
      setShootDate(post.shoot_date || "");
      setShootTime(post.shoot_time || "");
      setShootCount(post.shoot_count || 0);
      setRawAssetsLink(post.raw_assets_link || "");
      setShootNotes(post.shoot_notes || "");
      setCreativeNotes(post.creative_notes || "");
      setAssignedCreativeIds(post.assigned_creative_ids || []);
      setDanoteBoardId(post.danote_board_id || "");
    }
  }, [post]);

  // Fetch all users for Assigned Creatives
  useEffect(() => {
    async function fetchUsers() {
      const { data } = await supabaseClient.from("users").select("id, full_name").order("full_name");
      if (data) setAllUsers(data.map((u: any) => ({ id: u.id, name: u.full_name || u.id })));
    }
    fetchUsers();
  }, []);


  const hashtagCount = (caption.match(/#\w+/g) || []).length + (hashtags.match(/#?\w+/g) || []).length;

  const togglePlatform = (p: string) => {
    setPlatforms((prev) => prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]);
  };

  const insertEmoji = (emoji: string) => {
    setCaption((prev) => prev + emoji);
    setShowEmojiPicker(false);
  };

  const videoIsFile = isVideoFile(videoUrl);
  const [pickError, setPickError] = useState<string | null>(null);
  const [showFullImage, setShowFullImage] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  async function pickCreative() {
    setPickError(null);
    try {
      const [file] = await chooseFromDropbox({ extensions: [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS] });
      if (!file) return;
      const link = toDropboxRawLink(file.link);
      // A video becomes the creative; an image already on the post stays as its cover.
      if (isVideoFile(file.name)) {
        setVideoUrl(link);
      } else {
        setImageAssetUrl(link);
      }
    } catch (error) {
      setPickError(error instanceof Error ? error.message : "Could not open Dropbox.");
    }
  }

  const updatePlatformBudget = (platform: string, budget: number) => {
    setPlatformBudgets(prev => ({ ...prev, [platform]: budget }));
  };

  async function handleSubmit() {
    // Validate mandatory fields
    const errors: string[] = [];
    if (!scheduledDate) errors.push("Date is required");
    if (!contentType) errors.push("Content Type is required");
    if (!subject.trim()) errors.push("Subject is required");
    if (platforms.length === 0) errors.push("At least one platform is required");
    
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
      shoot_status: shootStatus,
      shoot_date: shootDate || null,
      shoot_time: shootTime || null,
      shoot_count: shootCount,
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

    // Send workflow notifications if status changed
    if (savedPostId && workflowStatus !== oldStatus) {
      try {
        await fetch("/api/social-media/notify-workflow", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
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
  const PRODUCTION_CONTENT_TYPES = ["Reel (9:16)", "Long-Form Video (16:9)"];
  const requiresProduction = PRODUCTION_CONTENT_TYPES.includes(contentType);
  const totalBudget = Object.values(platformBudgets).reduce((sum, b) => sum + (b || 0), 0);
  function stepBlockedReason(stepKey: WorkflowStatus): string {
    const afterProduction = ["creatives_approval", "creative_approval", "captions", "final_approval", "for_publishing", "published"];
    if (workflowStatus === "production" && afterProduction.includes(stepKey) && requiresProduction && (shootStatus !== "completed" || !rawAssetsLink)) {
      return "Complete the shoot and add the raw assets link first";
    }
    const afterCreatives = ["creative_approval", "captions", "final_approval", "for_publishing", "published"];
    if (workflowStatus === "creatives_approval" && afterCreatives.includes(stepKey) && !imageAssetUrl && !videoIsFile) return "Choose the creative from Dropbox first";
    const afterCaptions = ["final_approval", "for_publishing", "published"];
    if (workflowStatus === "captions" && afterCaptions.includes(stepKey) && !caption.trim()) return "Add the caption first";
    if (workflowStatus === "for_publishing" && stepKey === "published" && postType === "boosted" && totalBudget === 0) return "Set the boost budget first";
    return "";
  }
  const currentStepIndex = WORKFLOW_STEPS.findIndex((step) => step.key === workflowStatus);
  const nextStep = WORKFLOW_STEPS[currentStepIndex + 1];
  const nextBlocked = nextStep ? stepBlockedReason(nextStep.key) : "";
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
  const tabs: { key: "post" | "shoot" | "creative"; label: string; note?: string }[] = [
    { key: "post", label: "Post" },
    { key: "shoot", label: "Shoot", note: requiresProduction ? shootStatuses.find((item) => item.key === shootStatus)?.label : undefined },
    { key: "creative", label: "Creative", note: assignedCreativeIds.length ? String(assignedCreativeIds.length) : undefined },
  ];

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/40 p-2 sm:p-6" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div className="flex h-full max-h-[920px] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            {projectInfo?.company?.logo_url ? (
              <img src={projectInfo.company.logo_url} alt="" className="h-10 w-10 shrink-0 rounded-xl border border-slate-200 object-contain p-0.5" />
            ) : (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white" style={{ backgroundColor: brandColor }}>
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
                    {scheduledTime ? `, ${scheduledTime.slice(0, 5)}` : ""}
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
          <ol className="flex items-start gap-1 overflow-x-auto pb-1">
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
                      onClick={() => !reason && setWorkflowStatus(step.key)}
                      disabled={Boolean(reason)}
                      title={reason || `Move to ${step.label}`}
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold transition-colors ${
                        current
                          ? "border-brand-olive bg-brand-olive text-white"
                          : done
                            ? "border-brand-olive bg-white text-brand-olive hover:bg-brand-olive-tint"
                            : reason
                              ? "cursor-not-allowed border-slate-200 bg-white text-slate-300"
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
          {nextStep && nextBlocked && (
            <p className="mt-1 flex items-center justify-center gap-1.5 text-xs font-medium text-amber-700">
              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
              </svg>
              To move to {nextStep.label}: {nextBlocked.charAt(0).toLowerCase() + nextBlocked.slice(1)}.
            </p>
          )}
        </div>

        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Left: the creative, picked from Dropbox */}
          <aside className="shrink-0 border-b border-slate-200 bg-slate-50 p-4 sm:w-80 sm:overflow-y-auto sm:border-b-0 sm:border-r">
            <p className={`${sectionTitle} mb-2`}>Creative</p>
            {imageAssetUrl || videoIsFile ? (
              <div className={`group relative mx-auto flex w-40 items-center justify-center overflow-hidden rounded-xl border border-slate-200 sm:w-full ${videoIsFile ? "bg-black" : "bg-slate-100"}`}>
                {videoIsFile ? (
                  <video
                    ref={videoRef}
                    key={videoUrl}
                    src={videoPlaybackSrc(videoUrl)}
                    poster={imageAssetUrl ? assetPreviewSrc(getImageUrl(imageAssetUrl), 640) : undefined}
                    controls
                    playsInline
                    preload="metadata"
                    className="block max-h-[60vh] w-full bg-black object-contain"
                  />
                ) : (
                  <img
                    src={assetPreviewSrc(getImageUrl(imageAssetUrl), 640)}
                    onError={(e) => fallBackToFullImage(e.currentTarget, imageAssetUrl)}
                    alt="Post creative"
                    loading="lazy"
                    onClick={() => setShowFullImage(true)}
                    className="block h-auto max-h-[60vh] w-full cursor-zoom-in object-contain"
                  />
                )}
                <div className="absolute inset-x-0 top-0 flex gap-2 bg-gradient-to-b from-black/50 to-transparent p-2 opacity-100 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100">
                  <button type="button" onClick={() => void pickCreative()} className="flex-1 rounded-lg bg-white/95 px-2 py-1.5 text-xs font-semibold text-slate-900 hover:bg-white">
                    Replace
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (videoIsFile) void videoRef.current?.requestFullscreen?.();
                      else setShowFullImage(true);
                    }}
                    aria-label="Full screen"
                    title="Full screen"
                    className="rounded-lg bg-white/95 px-2 py-1.5 text-slate-900 hover:bg-white"
                  >
                    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
                      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (videoIsFile) setVideoUrl("");
                      else setImageAssetUrl("");
                    }}
                    className="rounded-lg bg-white/95 px-2 py-1.5 text-xs font-semibold text-rose-600 hover:bg-white"
                  >
                    {videoIsFile ? "Remove video" : "Remove"}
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
                    <span className="text-[11px] text-slate-400">Image or video, 4:5 works best</span>
                  </>
                ) : (
                  <span className="text-xs">Dropbox isn&apos;t connected to Cream yet</span>
                )}
              </button>
            )}
            {pickError && <p className="mt-2 text-xs text-rose-600">{pickError}</p>}
            {(imageAssetUrl || videoIsFile) && (
              <div className="mt-2 space-y-1 text-xs">
                <a
                  href={(videoIsFile ? videoUrl : imageAssetUrl).replace("raw=1", "dl=0")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block font-semibold text-brand-olive hover:underline"
                >
                  {videoIsFile ? "Open video in Dropbox" : "Open full size"}
                </a>
                {videoIsFile && (
                  <p className="text-slate-500">
                    {imageAssetUrl ? (
                      <>
                        Cover image set.{" "}
                        <button type="button" onClick={() => setImageAssetUrl("")} className="font-semibold text-rose-600 hover:underline">
                          Remove cover
                        </button>
                      </>
                    ) : (
                      "Choose an image with Replace to use it as the cover."
                    )}
                  </p>
                )}
              </div>
            )}
          </aside>

          {/* Right: details in tabs */}
          <div className="flex min-h-0 flex-1 flex-col">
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
                  {tab.note && <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">{tab.note}</span>}
                </button>
              ))}
            </div>

            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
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
                        <input type="time" value={scheduledTime} onChange={(e) => setScheduledTime(e.target.value)} className={field} />
                      </div>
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
                        <label className={label}>Post type</label>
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
                        <p className="mb-2 text-xs font-semibold text-amber-900">Boost budget per platform (AED)</p>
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
                        <p className="mt-2 text-xs text-amber-900">Total: AED {totalBudget.toLocaleString("en-GB")}</p>
                      </div>
                    )}
                  </section>

                  <section className="space-y-2">
                    <p className={sectionTitle}>
                      Platforms <span className="text-rose-500">*</span>
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {[...new Set([...availablePlatforms, "youtube", "whatsapp", "pinterest"])].map((p) => {
                        const on = platforms.includes(p);
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => togglePlatform(p)}
                            aria-pressed={on}
                            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                              on ? "border-brand-olive bg-brand-olive-tint text-brand-brown" : "border-slate-300 bg-white text-slate-500 hover:border-slate-400"
                            }`}
                          >
                            {PLATFORM_ICONS[p.toLowerCase()]}
                            <span>{PLATFORM_LABELS[p.toLowerCase()] || p.charAt(0).toUpperCase() + p.slice(1)}</span>
                          </button>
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
                        <span className="text-xs text-slate-400">
                          {caption.length.toLocaleString("en-GB")} characters
                          {hashtagCount > 0 ? ` · ${hashtagCount} hashtags` : ""}
                        </span>
                      </div>
                      <div className="relative">
                        <textarea ref={captionRef} value={caption} onChange={(e) => setCaption(e.target.value)} rows={8} placeholder="Write the caption" className={area} />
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
                    <div>
                      <label className={label}>First comment</label>
                      <input type="text" value={firstComment} onChange={(e) => setFirstComment(e.target.value)} placeholder="Posted as the first comment" className={field} />
                    </div>
                  </section>
                </>
              )}

              {activeTab === "shoot" && (
                <section className="space-y-4">
                  {requiresProduction && (shootStatus !== "completed" || !rawAssetsLink) && (
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      {contentType} needs a shoot. Mark it completed and add the raw assets link before it can leave Production.
                    </p>
                  )}
                  <div>
                    <label className={label}>Shoot status</label>
                    <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-300 sm:grid-cols-4">
                      {shootStatuses.map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => setShootStatus(item.key)}
                          className={`h-10 text-sm font-medium ${shootStatus === item.key ? "bg-brand-olive text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className={label}>Shoot date</label>
                      <input type="date" value={shootDate} onChange={(e) => setShootDate(e.target.value)} className={field} />
                    </div>
                    <div>
                      <label className={label}>Shoot time</label>
                      <input type="time" value={shootTime} onChange={(e) => setShootTime(e.target.value)} className={field} />
                    </div>
                    <div>
                      <label className={label}>Shots</label>
                      <input type="number" min="0" value={shootCount} onChange={(e) => setShootCount(Number(e.target.value))} className={field} />
                    </div>
                  </div>
                  <div>
                    <label className={label}>Raw assets link</label>
                    <div className="flex gap-2">
                      <input type="url" value={rawAssetsLink} onChange={(e) => setRawAssetsLink(e.target.value)} placeholder="Folder link, or choose it from Dropbox" className={field} />
                      <DropboxChooseButton compact folderselect label="Choose the raw assets folder from Dropbox" onChoose={(file) => setRawAssetsLink(file.link)} />
                    </div>
                    {rawAssetsLink && (
                      <a href={rawAssetsLink} target="_blank" rel="noopener noreferrer" className="mt-1.5 inline-block text-xs font-semibold text-brand-olive hover:underline">
                        Open raw assets
                      </a>
                    )}
                  </div>
                  <div>
                    <label className={label}>Shoot notes</label>
                    <textarea value={shootNotes} onChange={(e) => setShootNotes(e.target.value)} rows={4} placeholder="Locations, people, props, shot list" className={area} />
                  </div>
                </section>
              )}

              {activeTab === "creative" && (
                <section className="space-y-4">
                  <div>
                    <label className={label}>Assigned creatives</label>
                    {assignedCreativeIds.length > 0 && (
                      <div className="mb-2 flex flex-wrap gap-1.5">
                        {assignedCreativeIds.map((id) => {
                          const user = allUsers.find((u) => u.id === id);
                          return (
                            <span key={id} className="inline-flex items-center gap-1 rounded-full bg-brand-olive-tint px-2.5 py-1 text-xs font-medium text-brand-brown">
                              {user?.name || id}
                              <button type="button" aria-label={`Remove ${user?.name || "creative"}`} onClick={() => setAssignedCreativeIds((prev) => prev.filter((x) => x !== id))} className="ml-0.5 hover:text-slate-900">
                                ×
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}
                    <div className="relative">
                      <input
                        type="text"
                        value={creativeSearch}
                        onChange={(e) => {
                          setCreativeSearch(e.target.value);
                          setShowCreativeSuggestions(true);
                        }}
                        onFocus={() => setShowCreativeSuggestions(true)}
                        placeholder="Search people to assign"
                        className={field}
                      />
                      {showCreativeSuggestions && creativeSearch && (
                        <>
                          <div className="fixed inset-0 z-10" onClick={() => setShowCreativeSuggestions(false)} />
                          <div className="absolute z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                            {allUsers
                              .filter((u) => u.name.toLowerCase().includes(creativeSearch.toLowerCase()) && !assignedCreativeIds.includes(u.id))
                              .slice(0, 8)
                              .map((u) => (
                                <button
                                  key={u.id}
                                  type="button"
                                  className="flex w-full items-center px-3 py-2 text-left text-sm text-slate-800 hover:bg-brand-cream"
                                  onClick={() => {
                                    setAssignedCreativeIds((prev) => [...prev, u.id]);
                                    setCreativeSearch("");
                                    setShowCreativeSuggestions(false);
                                  }}
                                >
                                  {u.name}
                                </button>
                              ))}
                            {allUsers.filter((u) => u.name.toLowerCase().includes(creativeSearch.toLowerCase()) && !assignedCreativeIds.includes(u.id)).length === 0 && (
                              <div className="px-3 py-2 text-sm text-slate-400">No one found</div>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                  <div>
                    <label className={label}>Creative notes</label>
                    <textarea value={creativeNotes} onChange={(e) => setCreativeNotes(e.target.value)} rows={6} placeholder="Direction, references, sizes for the creative team" className={area} />
                  </div>
                </section>
              )}
            </div>

            {/* Footer */}
            <div className="shrink-0 border-t border-slate-200 px-5 py-3">
              {validationErrors.length > 0 && (
                <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  <p className="font-semibold">Before saving:</p>
                  <ul className="mt-0.5 list-disc pl-4">
                    {validationErrors.map((error, i) => (
                      <li key={i}>{error}</li>
                    ))}
                  </ul>
                </div>
              )}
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

      {showFullImage && imageAssetUrl && (
        <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/90 p-4" onClick={() => setShowFullImage(false)}>
          <img src={getImageUrl(imageAssetUrl)} alt="Post creative, full size" className="max-h-full max-w-full object-contain" />
          <button type="button" onClick={() => setShowFullImage(false)} aria-label="Close" className="absolute right-4 top-4 rounded-full bg-white/90 px-3 py-1 text-xl leading-none text-slate-900">
            ×
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}
