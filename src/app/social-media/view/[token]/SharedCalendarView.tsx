"use client";

import { useEffect, useMemo, useState } from "react";
import { formatTime12 } from "@/lib/social/time";
import Image from "next/image";
import { assetPreviewSrc, fallBackToFullImage } from "@/lib/dropbox";
import MediaCarousel, { postMedia, type MediaItem } from "@/components/MediaCarousel";
import { ApproveConfirm, ApproveDone, ChangesSheet, NamePicker, whenText } from "./ApproveSheets";
import SharedArticles, { type ArticleFeedback, type SharedArticle } from "./SharedArticles";
import { DashboardTab, ReportsTab, StrategyTab } from "./SeoHubTabs";

type Post = {
  id: string;
  scheduled_date: string | null;
  scheduled_time: string | null;
  subject: string | null;
  caption: string | null;
  platform_captions?: Record<string, string> | null;
  content_type: string | null;
  platforms: string[] | null;
  image_asset_url: string | null;
  video_url: string | null;
  media_urls: MediaItem[] | null;
  workflow_status: string | null;
  first_comment: string | null;
};

type Feedback = { id: string; post_id: string; action: "approved" | "changes_requested"; client_name: string; comment: string | null; created_at: string };
type CaptionEdit = { id: string; post_id: string; client_name: string; created_at: string };

type Data = {
  /** "seo" when the link belongs to an SEO & GEO client: articles instead of posts. */
  kind?: "seo" | "email";
  project: { name: string; brandColor: string | null; companyName: string | null; logoUrl: string | null };
  expiresAt: string | null;
  month: string;
  posts: Post[];
  articles?: SharedArticle[];
  feedback: Feedback[];
  captionEdits?: CaptionEdit[];
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const PLATFORM_NAMES: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", linkedin: "LinkedIn", x: "X", youtube: "YouTube", whatsapp: "WhatsApp", pinterest: "Pinterest" };

/** What the client sees instead of the team's internal workflow steps. */
function clientStatus(status: string | null) {
  if (status === "published") return { label: "Live", tone: "bg-green-100 text-green-800", dot: "bg-green-600" };
  if (status === "for_publishing") return { label: "Scheduled", tone: "bg-blue-100 text-blue-800", dot: "bg-blue-600" };
  if (status === "final_approval") return { label: "Ready for your review", tone: "bg-amber-100 text-amber-800", dot: "bg-amber-500" };
  return { label: "In progress", tone: "bg-slate-100 text-slate-700", dot: "bg-slate-400" };
}

/** Stops the browser's "Save image" / "Save video" menu and drag-to-desktop on the client's views. */
function noSave(event: React.SyntheticEvent) {
  const target = event.target as HTMLElement;
  if (target.closest("img, video, picture, canvas")) event.preventDefault();
}

function dateKey(value: string) {
  return value.slice(0, 10);
}

/**
 * The client's calendar (social posts, SEO & GEO articles or Email & WhatsApp campaigns) for one share link.
 * `embedded` is the client portal: the portal shows the client's name and logo, so this drops its own page
 * header, background and footer and keeps only the month controls and content.
 */
export function SharedCalendarView({
  token,
  embedded = false,
  link,
  gridOnly = false,
  panelOnly = false,
  onClose,
}: {
  token: string;
  embedded?: boolean;
  /** Client portal Social Media: posts as a card grid only (no month grid), five across on wide screens. */
  gridOnly?: boolean;
  /** The address's search part, when the caller knows it before the browser's does (client-side navigation in the portal). */
  link?: string;
  /** Client portal Home and Approvals: only the item in ?open= as its window, over the page; closing calls onClose. */
  panelOnly?: boolean;
  onClose?: () => void;
}) {
  const query = () => new URLSearchParams(link ?? (typeof window === "undefined" ? "" : window.location.search));
  // ?month=YYYY-MM&open=<id> (from the client portal's notifications) opens that item straight away.
  const [linkOpen] = useState<string | null>(() => query().get("open"));
  const [month, setMonth] = useState(() => {
    const asked = query().get("month");
    if (asked && /^\d{4}-\d{2}$/.test(asked)) return asked;
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [chosenView, setView] = useState<"calendar" | "list">("calendar");
  const view = gridOnly ? "list" : chosenView;
  // SEO & GEO links open on a dashboard, with Strategy, Calendar and Reports tabs beside it.
  const [chosenTab, setTab] = useState<"dashboard" | "strategy" | "calendar" | "reports">(() => {
    const params = query();
    const t = params.get("tab");
    if (params.get("open")) return "calendar";
    return t === "strategy" || t === "reports" || t === "calendar" ? t : "dashboard";
  });
  // The portal's Articles & PR tab is only the grid; Dashboard, Strategy and Reports are the portal's own tabs.
  const tab = gridOnly ? "calendar" : chosenTab;
  const [openId, setOpenId] = useState<string | null>(linkOpen);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/share/calendar/${encodeURIComponent(token)}?month=${month}`)
      .then(async (response) => ({ ok: response.ok, body: await response.json().catch(() => ({})) }))
      .then(({ ok, body }) => {
        if (cancelled) return;
        if (!ok) setError(body.error ?? "This link isn't working.");
        else {
          setError(null);
          setData(body as Data);
        }
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, month]);

  useEffect(() => {
    // Phones get the list view; the month grid is too wide for them.
    const timer = setTimeout(() => {
      if (window.matchMedia("(max-width: 767px)").matches) setView("list");
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const [year, monthIndex] = month.split("-").map(Number);
  function openTab(key: "dashboard" | "strategy" | "calendar" | "reports") {
    setTab(key);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", key);
    window.history.replaceState(null, "", url.toString());
    window.scrollTo({ top: 0 });
  }
  function shift(delta: number) {
    const date = new Date(year, monthIndex - 1 + delta, 1);
    setLoading(true);
    setMonth(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
  }

  const latestFeedback = useMemo(() => {
    const map = new Map<string, Feedback>();
    for (const item of data?.feedback ?? []) if (item.post_id && !map.has(item.post_id)) map.set(item.post_id, item);
    return map;
  }, [data]);

  const byDay = useMemo(() => {
    const map = new Map<string, Post[]>();
    for (const post of data?.posts ?? []) {
      if (!post?.scheduled_date) continue;
      const key = dateKey(post.scheduled_date);
      map.set(key, [...(map.get(key) ?? []), post]);
    }
    return map;
  }, [data]);

  const isSeo = data?.kind === "seo" || data?.kind === "email";
  const isEmail = data?.kind === "email";
  const openPost = data?.posts?.find((post) => post.id === openId) ?? null;
  const brand = data?.project.brandColor || "#66683F";
  const waiting = (data?.posts ?? []).filter((post) => post.workflow_status === "final_approval" && !latestFeedback.has(post.id)).length;

  const postPanel = openPost && !isSeo ? (
        <PostPanel
          token={token}
          post={openPost}
          history={(data?.feedback ?? []).filter((item) => item.post_id === openPost.id)}
          captionEdits={(data?.captionEdits ?? []).filter((item) => item.post_id === openPost.id)}
          onCaptionSaved={(edit, caption) =>
            setData((current) =>
              current
                ? {
                    ...current,
                    captionEdits: [edit, ...(current.captionEdits ?? [])],
                    posts: current.posts.map((p) => (p.id === edit.post_id ? { ...p, caption } : p)),
                  }
                : current,
            )
          }
          onClose={() => {
            setOpenId(null);
            onClose?.();
          }}
          onSaved={(item) =>
            setData((current) =>
              current
                ? {
                    ...current,
                    feedback: [item, ...current.feedback],
                    // An approval moves a post waiting on review to Scheduled, as the server does.
                    posts: current.posts.map((p) => (p.id === item.post_id && item.action === "approved" && p.workflow_status === "final_approval" ? { ...p, workflow_status: "for_publishing" } : p)),
                  }
                : current,
            )
          }
        />
  ) : null;
  if (panelOnly) {
    if (error || !data) return null;
    if (!isSeo) return postPanel;
    return (
      <SharedArticles
        noun={isEmail ? "campaign" : "article"}
        token={token}
        month={month}
        view="list"
        loading={false}
        data={{ articles: data.articles ?? [], feedback: data.feedback as unknown as ArticleFeedback[] }}
        onFeedback={(item) => setData((current) => (current ? { ...current, feedback: [item as unknown as Feedback, ...current.feedback] } : current))}
        initialOpenId={linkOpen}
        panelOnly
        onClose={onClose}
      />
    );
  }

  if (error) {
    return (
      <div className={`flex flex-col items-center justify-center p-6 text-center ${embedded ? "py-16" : "min-h-screen bg-brand-cream"}`}>
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white px-7 py-8">
          <Image src="/logos/cream-logo.png" alt="Cream" width={1200} height={255} className="mx-auto mb-6 h-5 w-auto" />
          <h1 className="text-lg font-semibold text-slate-900">Calendar unavailable</h1>
          <p className="mt-1 text-sm text-slate-500">{error}</p>
        </div>
      </div>
    );
  }

  // Until the link loads we don't know whether it is a social calendar or an SEO & GEO dashboard, so show neither.
  if (!data) {
    return (
      <div className={embedded ? "" : "min-h-screen bg-brand-cream"}>
        <header className={`border-b border-slate-200 bg-white ${embedded ? "hidden" : ""}`}>
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-4 sm:px-6">
            <span className="h-11 w-11 animate-pulse rounded-xl bg-slate-100" />
            <div className="space-y-2">
              <span className="block h-4 w-40 animate-pulse rounded bg-slate-100" />
              <span className="block h-3 w-28 animate-pulse rounded bg-slate-100" />
            </div>
          </div>
        </header>
        {/* In the portal the placeholders run the full width, where the content will land. */}
        <main className={`space-y-4 ${embedded ? "w-full px-4 pt-4 md:px-6 lg:px-8" : "mx-auto max-w-6xl px-4 py-6 sm:px-6"}`}>
          {embedded && <div className="h-10 w-72 max-w-full animate-pulse rounded-full bg-white/60" />}
          <div className="h-40 animate-pulse rounded-2xl bg-white" />
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="h-56 animate-pulse rounded-2xl bg-white" />
            <div className="h-56 animate-pulse rounded-2xl bg-white" />
          </div>
        </main>
      </div>
    );
  }

  const first = new Date(year, monthIndex - 1, 1);
  const daysInMonth = new Date(year, monthIndex, 0).getDate();
  const cells: (number | null)[] = [...Array(first.getDay()).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const today = new Date();

  return (
    // Clients can see the creatives and articles but not save them: no right-click save, no dragging out.
    <div className={`${embedded ? "" : "min-h-screen bg-brand-cream"} [&_img]:[-webkit-user-drag:none]`} onContextMenu={noSave} onDragStart={noSave}>
      <header className={embedded ? (isSeo && !isEmail && tab !== "calendar" ? "hidden" : "") : "border-b border-slate-200 bg-white"}>
        <div className={`flex flex-wrap items-center justify-between gap-4 ${embedded ? "w-full px-4 pt-4 md:px-6 lg:px-8" : "mx-auto max-w-6xl px-4 py-4 sm:px-6"}`}>
          <div className={`flex items-center gap-3 ${embedded ? "hidden" : ""}`}>
            {data?.project.logoUrl ? (
              <img src={data.project.logoUrl} alt="" className="h-11 w-11 rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] object-cover" />
            ) : (
              <span className="flex h-11 w-11 items-center justify-center rounded-full text-base font-bold text-white" style={{ backgroundColor: brand }}>
                {(data?.project.name || "?").charAt(0)}
              </span>
            )}
            <div>
              <h1 className="text-lg font-semibold text-slate-900">{data?.project.name || "Content calendar"}</h1>
              <p className="text-sm text-slate-500">{isEmail ? "Campaigns calendar" : isSeo ? (tab === "dashboard" ? "SEO & GEO dashboard" : tab === "strategy" ? "SEO & GEO strategy" : tab === "reports" ? "Monthly SEO & GEO reports" : "Articles calendar") : "Content calendar"}</p>
            </div>
          </div>
          <div className={`flex flex-wrap items-center gap-2 ${isSeo && !isEmail && tab !== "calendar" ? "hidden" : ""}`}>
            {gridOnly ? (
              <div className="flex h-11 items-center gap-1 rounded-full border border-[#ECEAE4] bg-white p-1">
                <button type="button" onClick={() => shift(-1)} aria-label="Previous month" className="flex h-9 w-9 items-center justify-center rounded-full text-[#55544F] hover:bg-[#F4F3EF]">
                  ‹
                </button>
                <span className="min-w-[130px] text-center text-sm font-semibold text-[#111111]">
                  {MONTHS[monthIndex - 1]} {year}
                </span>
                <button type="button" onClick={() => shift(1)} aria-label="Next month" className="flex h-9 w-9 items-center justify-center rounded-full text-[#55544F] hover:bg-[#F4F3EF]">
                  ›
                </button>
              </div>
            ) : (
              <>
                <button type="button" onClick={() => shift(-1)} aria-label="Previous month" className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50">
                  ←
                </button>
                <span className="min-w-[140px] text-center text-base font-semibold text-slate-900">
                  {MONTHS[monthIndex - 1]} {year}
                </span>
                <button type="button" onClick={() => shift(1)} aria-label="Next month" className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50">
                  →
                </button>
              </>
            )}
            {/* Phones always get the list: the month grid is too wide for them. */}
            <div className={`ml-1 hidden overflow-hidden rounded-lg border border-slate-300 ${gridOnly ? "" : "md:flex"}`}>
              {(["calendar", "list"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    if (mode !== view) setView(mode);
                  }}
                  className={`px-3 py-1.5 text-sm font-medium capitalize ${view === mode ? "bg-brand-olive text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      {isSeo && !isEmail && !gridOnly && (
        <nav className={`flex gap-1 overflow-x-auto px-4 pt-4 ${embedded ? "w-full md:px-6 lg:px-8" : "mx-auto max-w-6xl sm:px-6"}`}>
          {(
            [
              ["dashboard", "Dashboard"],
              ["strategy", "Strategy"],
              ["calendar", "Calendar"],
              ["reports", "Reports"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => openTab(key)}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${tab === key ? "bg-brand-brown text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}
            >
              {label}
            </button>
          ))}
        </nav>
      )}

      <main className={`space-y-4 px-4 py-6 ${embedded ? "w-full md:px-6 lg:px-8" : "mx-auto max-w-6xl sm:px-6"}`}>
        {isSeo && !isEmail && tab === "dashboard" ? (
          <DashboardTab
            token={token}
            articles={(data?.articles ?? []).filter((a) => a.content_type !== "email" && a.content_type !== "whatsapp")}
            monthName={`${MONTHS[monthIndex - 1]} ${year}`}
            loadingArticles={loading}
            onOpen={openTab}
          />
        ) : isSeo && !isEmail && tab === "strategy" ? (
          <StrategyTab token={token} />
        ) : isSeo && !isEmail && tab === "reports" ? (
          <ReportsTab token={token} />
        ) : isSeo ? (
          <SharedArticles
            noun={isEmail ? "campaign" : "article"}
            token={token}
            month={month}
            view={view}
            loading={loading}
            data={data ? { articles: data.articles ?? [], feedback: data.feedback as unknown as ArticleFeedback[] } : null}
            onFeedback={(item) => setData((current) => (current ? { ...current, feedback: [item as unknown as Feedback, ...current.feedback] } : current))}
            initialOpenId={linkOpen}
            gridOnly={gridOnly}
          />
        ) : (
          <>
        <p className={gridOnly ? "text-[14px] text-[#6B6A65]" : "text-sm text-slate-600"}>
          {loading ? "Loading" : `${data?.posts?.length ?? 0} ${(data?.posts?.length ?? 0) === 1 ? "post" : "posts"} in ${MONTHS[monthIndex - 1]} ${year}.`}
          {!loading && waiting > 0 && <strong className="text-amber-800"> {waiting} ready for your review.</strong>} Open a post to see it in full and approve it or ask for changes.
        </p>

        {view === "calendar" ? (
          <div className="overflow-x-auto">
            <div className="min-w-[760px] overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="grid grid-cols-7 border-b border-slate-200">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                  <div key={day} className="px-2 py-3 text-center text-xs font-semibold uppercase tracking-wide text-slate-900">
                    {day}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {cells.map((day, index) => {
                  const key = day ? `${year}-${String(monthIndex).padStart(2, "0")}-${String(day).padStart(2, "0")}` : "";
                  const posts = day ? byDay.get(key) ?? [] : [];
                  const isToday = day !== null && today.getFullYear() === year && today.getMonth() === monthIndex - 1 && today.getDate() === day;
                  return (
                    <div key={index} className={`min-h-[130px] border-b border-r border-slate-100 p-2 ${day ? "bg-white" : "bg-slate-50/50"}`}>
                      {day && (
                        <>
                          <span className={`mb-1.5 inline-flex text-sm font-medium ${isToday ? "h-7 w-7 items-center justify-center rounded-full bg-brand-olive text-white" : "text-slate-700"}`}>{day}</span>
                          <div className="space-y-1">
                            {posts.map((post) => (
                              <PostCard key={post.id} post={post} feedback={latestFeedback.get(post.id)} onOpen={() => setOpenId(post.id)} compact />
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div>
            {(data?.posts?.length ?? 0) > 0 && (
              <div className={gridOnly ? "grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" : "grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4"}>
                {(data?.posts ?? []).map((post) =>
                  gridOnly ? (
                    <GridCard key={post.id} post={post} feedback={latestFeedback.get(post.id)} onOpen={() => setOpenId(post.id)} />
                  ) : (
                    <PostCard key={post.id} post={post} feedback={latestFeedback.get(post.id)} onOpen={() => setOpenId(post.id)} />
                  ),
                )}
              </div>
            )}
            {!loading && (data?.posts?.length ?? 0) === 0 && (
              <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                Nothing planned for {MONTHS[monthIndex - 1]} {year}. Use the arrows to see other months.
              </p>
            )}
          </div>
        )}
          </>
        )}

        <footer className={`flex flex-col items-center justify-between gap-3 border-t border-slate-200 pt-5 text-xs text-slate-500 sm:flex-row ${embedded ? "hidden" : ""}`}>
          <Image src="/logos/cream-logo.png" alt="Cream" width={1200} height={255} className="h-5 w-auto" />
          <p>© Cream 2027. All Rights Reserved. Created by Mutant Media</p>
        </footer>
      </main>

      {postPanel}
    </div>
  );
}

/** A post as a product-style card: the creative on a soft tile, its status on top, the title and date below. */
function GridCard({ post, feedback, onOpen }: { post: Post; feedback?: Feedback; onOpen: () => void }) {
  const status = clientStatus(post.workflow_status);
  const media = postMedia(post);
  const cover = post.image_asset_url || media.find((item) => item.type === "image")?.url || null;
  const thumb = cover ? assetPreviewSrc(cover, 640) : null;
  const pill = feedback
    ? feedback.action === "approved"
      ? { label: "Approved", cls: "bg-[color:var(--g-e6f4df)] text-[#2F7D32]" }
      : { label: "Changes asked", cls: "bg-[#FDE8E4] text-[#B3261E]" }
    : post.workflow_status === "final_approval"
      ? { label: "Needs you", cls: "bg-[color:var(--g-d4f26a)] text-[#111111]" }
      : post.workflow_status === "published"
        ? { label: "Live", cls: "bg-white text-[#2F7D32]" }
        : post.workflow_status === "for_publishing"
          ? { label: "Scheduled", cls: "bg-white text-[#2F5BD3]" }
          : { label: status.label, cls: "bg-white text-[#55544F]" };
  return (
    <button type="button" onClick={onOpen} className="group block w-full min-w-0 self-start text-left">
      <div className="relative flex aspect-[4/5] items-center justify-center overflow-hidden rounded-[20px] border border-[#ECEAE4] bg-white">
        {thumb ? (
          <img
            src={thumb}
            alt=""
            loading="lazy"
            onError={(e) => fallBackToFullImage(e.currentTarget, cover)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
        ) : (
          <span className="px-3 text-center text-[12px] font-medium text-[#9A9893]">{media.some((item) => item.type === "video") ? "Video" : "Creative in progress"}</span>
        )}
        <span className={`absolute left-2.5 top-2.5 rounded-full border border-[#ECEAE4] px-2.5 py-1 text-[11px] font-semibold shadow-[0_1px_4px_rgba(17,17,17,0.08)] ${pill.cls}`}>{pill.label}</span>
        {media.some((item) => item.type === "video") && (
          <span className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#111111] shadow-[0_1px_4px_rgba(17,17,17,0.08)]">
            <svg className="ml-0.5 h-3 w-3" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M6 4l15 8-15 8z" />
            </svg>
          </span>
        )}
        {media.length > 1 && !media.some((item) => item.type === "video") && (
          <span className="absolute right-2.5 top-2.5 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-[#111111] shadow-[0_1px_4px_rgba(17,17,17,0.08)]">1/{media.length}</span>
        )}
      </div>
      <p className="mt-3 line-clamp-2 text-[15px] font-semibold leading-snug text-[#111111]">{post.subject || "Untitled post"}</p>
      <p className="mt-1 flex items-center gap-2 text-[12px] text-[#8F8D87]">
        {post.scheduled_date && new Date(post.scheduled_date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
        {post.content_type && <span className="truncate rounded-md bg-[#F4F3EF] px-1.5 py-0.5 text-[11px] text-[#55544F]">{post.content_type.replace(/\s*\(.*?\)/g, "")}</span>}
      </p>
    </button>
  );
}

function PostCard({ post, feedback, onOpen, compact = false }: { post: Post; feedback?: Feedback; onOpen: () => void; compact?: boolean }) {
  const status = clientStatus(post.workflow_status);
  const media = postMedia(post);
  const cover = post.image_asset_url || media.find((item) => item.type === "image")?.url || null;
  const thumb = cover ? assetPreviewSrc(cover, compact ? 256 : 640) : null;
  return (
    <button type="button" onClick={onOpen} className="block w-full overflow-hidden rounded-lg border border-slate-200 bg-white text-left transition-shadow hover:shadow-md">
      <div className={`relative flex items-center justify-center overflow-hidden bg-slate-100 ${compact ? "h-12" : "aspect-[4/5]"}`}>
        {thumb ? (
          <img src={thumb} alt="" loading="lazy" onError={(e) => fallBackToFullImage(e.currentTarget, cover)} className="h-full w-full object-cover" />
        ) : (
          <span className="text-[10px] font-medium text-slate-400">{media.some((item) => item.type === "video") ? "Video" : "Creative in progress"}</span>
        )}
        {media.length > 1 && (
          <span className="absolute left-1 top-1 rounded-full bg-black/70 px-1.5 text-[9px] font-semibold leading-4 text-white">1/{media.length}</span>
        )}
        {media.some((item) => item.type === "video") && (
          <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white">
            <svg className="ml-px h-2.5 w-2.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M6 4l15 8-15 8z" />
            </svg>
          </span>
        )}
      </div>
      <div className={compact ? "px-1.5 py-1" : "space-y-1 p-3"}>
        {!compact && post.scheduled_date && (
          <p className="text-xs text-slate-500">
            {new Date(post.scheduled_date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
            {post.content_type ? ` · ${post.content_type}` : ""}
          </p>
        )}
        <div className="flex items-center gap-1.5">
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${feedback ? (feedback.action === "approved" ? "bg-green-600" : "bg-rose-500") : status.dot}`} />
          <span className={`truncate font-medium text-slate-900 ${compact ? "text-[10px]" : "text-sm"}`}>{post.subject || "Untitled post"}</span>
        </div>
        {!compact && (
          <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${feedback ? (feedback.action === "approved" ? "bg-green-100 text-green-800" : "bg-rose-100 text-rose-700") : status.tone}`}>
            {feedback ? (feedback.action === "approved" ? `${feedback.client_name || "Client"} approved this` : `${feedback.client_name || "Client"} asked for changes`) : status.label}
          </span>
        )}
      </div>
    </button>
  );
}

function PostPanel({
  token,
  post,
  history,
  captionEdits,
  onClose,
  onSaved,
  onCaptionSaved,
}: {
  token: string;
  post: Post;
  history: Feedback[];
  captionEdits: CaptionEdit[];
  onClose: () => void;
  onSaved: (item: Feedback) => void;
  onCaptionSaved: (edit: CaptionEdit, caption: string) => void;
}) {
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem(`cream_share_name_${token}`) ?? "";
    } catch {
      return "";
    }
  });
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [reviewAgain, setReviewAgain] = useState(false);
  // Approve asks first (what approving does and when it goes out), then shows a thank-you screen.
  const [confirming, setConfirming] = useState(false);
  const [approvedDone, setApprovedDone] = useState(false);
  const [asking, setAsking] = useState(false);
  const [editingCaption, setEditingCaption] = useState(false);
  const [captionDraft, setCaptionDraft] = useState(post.caption ?? "");
  const [captionBusy, setCaptionBusy] = useState(false);
  const [captionError, setCaptionError] = useState<string | null>(null);
  const status = clientStatus(post.workflow_status);
  const latest = history[0];
  const approved = latest?.action === "approved" && !reviewAgain;
  const isLive = post.workflow_status === "published";
  // Replies and caption edits, newest first.
  const replies = [
    ...history.map((item) => ({ kind: "feedback" as const, id: item.id, name: item.client_name, at: item.created_at, item })),
    ...captionEdits.map((item) => ({ kind: "caption" as const, id: item.id, name: item.client_name, at: item.created_at, item: null })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  function rememberName() {
    try {
      localStorage.setItem(`cream_share_name_${token}`, name.trim());
    } catch {
      /* private browsing */
    }
  }

  async function saveCaption() {
    setCaptionError(null);
    if (!name.trim()) {
      setCaptionError("Add your name first.");
      return;
    }
    setCaptionBusy(true);
    rememberName();
    const response = await fetch(`/api/share/calendar/${encodeURIComponent(token)}/caption`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ postId: post.id, name, caption: captionDraft }),
    });
    const body = await response.json().catch(() => ({}));
    setCaptionBusy(false);
    if (!response.ok) {
      setCaptionError(body.error ?? "Could not save. Try again.");
      return;
    }
    onCaptionSaved(body.edit as CaptionEdit, body.caption as string);
    setEditingCaption(false);
    setSaved("Caption saved. The team has been told.");
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function send(action: "approved" | "changes_requested"): Promise<boolean> {
    setError(null);
    setBusy(true);
    rememberName();
    const response = await fetch(`/api/share/calendar/${encodeURIComponent(token)}/feedback`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ postId: post.id, action, name, comment }),
    });
    const body = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) {
      setError(body.error ?? "Could not send. Try again.");
      return false;
    }
    onSaved(body.feedback as Feedback);
    setComment("");
    setReviewAgain(false);
    setSaved(action === "approved" ? "Approved. Thank you." : "Sent. The team will update this post.");
    return true;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 sm:p-6" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <aside className="flex h-full w-full max-w-xl flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[92vh] sm:rounded-[24px]">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold text-slate-900">{post.subject || "Untitled post"}</h2>
            <p className="text-xs text-slate-500">
              {post.scheduled_date && new Date(post.scheduled_date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
              {post.scheduled_time ? `, ${formatTime12(post.scheduled_time)}` : ""}
              {post.content_type ? ` · ${post.content_type}` : ""}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-xl leading-none text-slate-500 hover:bg-slate-100">
            ×
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {postMedia(post).length ? (
            <MediaCarousel items={postMedia(post)} poster={post.image_asset_url} fullscreen={false} />
          ) : (
            <p className="rounded-xl border border-slate-200 bg-slate-100 py-16 text-center text-sm text-slate-500">The creative is still being made.</p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${status.tone}`}>{status.label}</span>
            {(post.platforms ?? []).map((platform) => (
              <span key={platform} className="rounded-full border border-slate-200 px-2.5 py-0.5 text-xs text-slate-600">
                {PLATFORM_NAMES[platform.toLowerCase()] ?? platform}
              </span>
            ))}
          </div>

          {(post.caption || !isLive) && (
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-900">Caption</p>
                {!isLive && !editingCaption && (
                  <button
                    type="button"
                    onClick={() => {
                      setCaptionDraft(post.caption ?? "");
                      setCaptionError(null);
                      setEditingCaption(true);
                    }}
                    className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Edit caption
                  </button>
                )}
              </div>
              {editingCaption ? (
                <div className="space-y-2">
                  <textarea
                    value={captionDraft}
                    onChange={(e) => setCaptionDraft(e.target.value)}
                    rows={8}
                    className="w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm leading-relaxed text-slate-900 focus:border-brand-olive focus:outline-none"
                  />
                  {!name.trim() && (
                    <NamePicker token={token} value={name} onChange={setName} className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
                  )}
                  {captionError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{captionError}</p>}
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setEditingCaption(false)} className="rounded-full border border-slate-300 px-4 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                      Cancel
                    </button>
                    <button type="button" disabled={captionBusy} onClick={() => void saveCaption()} className="rounded-full bg-brand-brown px-4 py-1.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
                      {captionBusy ? "Saving..." : "Save caption"}
                    </button>
                  </div>
                </div>
              ) : post.caption ? (
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{post.caption}</p>
              ) : (
                <p className="text-sm text-slate-400">No caption yet.</p>
              )}
            </div>
          )}
          {Object.entries(post.platform_captions ?? {})
            .filter(([platform, text]) => text?.trim() && (post.platforms ?? []).includes(platform))
            .map(([platform, text]) => (
              <div key={platform}>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-900">
                  Caption for {({ x: "X", linkedin: "LinkedIn", tiktok: "TikTok", youtube: "YouTube" } as Record<string, string>)[platform] ?? platform.charAt(0).toUpperCase() + platform.slice(1)}
                </p>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{text}</p>
              </div>
            ))}
          {post.first_comment && (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-900">First comment</p>
              <p className="whitespace-pre-wrap text-sm text-slate-800">{post.first_comment}</p>
            </div>
          )}

          {replies.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-900">Replies</p>
              <ul className="space-y-2">
                {replies.map((reply) => (
                  <li key={`${reply.kind}-${reply.id}`} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                    <span className="font-medium text-slate-900">{reply.name}</span>{" "}
                    {reply.kind === "caption" ? (
                      <span className="text-blue-700">edited the caption</span>
                    ) : (
                      <span className={reply.item.action === "approved" ? "text-green-700" : "text-rose-700"}>{reply.item.action === "approved" ? "approved" : "asked for changes"}</span>
                    )}
                    <span className="text-xs text-slate-400"> · {new Date(reply.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                    {reply.kind === "feedback" && reply.item.comment && <p className="mt-1 text-slate-700">{reply.item.comment}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {!isLive && approved && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-4">
            <p className="flex items-center gap-2 text-sm text-slate-700">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-green-100 text-green-700">
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
                  <path d="M5 13l4 4L19 7" />
                </svg>
              </span>
              <span>
                <span className="font-semibold text-slate-900">{latest.client_name || "Client"}</span> approved this on{" "}
                {new Date(latest.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
              </span>
            </p>
            <button
              type="button"
              onClick={() => {
                setReviewAgain(true);
                setSaved(null);
              }}
              className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50"
            >
              Review again
            </button>
          </div>
        )}

        {!isLive && !approved && (
          <div className="space-y-3 border-t border-slate-200 px-5 py-4">
            {saved && <p className="rounded-lg bg-green-50 px-3 py-2 text-xs text-green-800">{saved}</p>}
            <div className="flex gap-2">
              {reviewAgain && (
                <button type="button" onClick={() => setReviewAgain(false)} className="rounded-full px-3 py-2.5 text-sm font-semibold text-slate-500 hover:text-slate-800">
                  Cancel
                </button>
              )}
              <button type="button" disabled={busy} onClick={() => (setError(null), setAsking(true))} className="flex-1 rounded-full border border-slate-300 bg-white py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">
                Request changes
              </button>
              <button type="button" disabled={busy} onClick={() => (setError(null), setConfirming(true))} className="flex-1 rounded-full bg-brand-brown py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
                Approve
              </button>
            </div>
          </div>
        )}
      </aside>
      {asking && (
        <ChangesSheet
          token={token}
          name={name}
          onName={setName}
          comment={comment}
          onComment={setComment}
          noun="post"
          busy={busy}
          error={error}
          onCancel={() => setAsking(false)}
          onSend={async () => {
            if (await send("changes_requested")) setAsking(false);
          }}
        />
      )}
      {confirming && (
        <ApproveConfirm
          token={token}
          name={name}
          onName={setName}
          noun="post"
          when={whenText(post.scheduled_date, post.scheduled_time)}
          busy={busy}
          error={error}
          onCancel={() => setConfirming(false)}
          onApprove={async () => {
            if (await send("approved")) {
              setConfirming(false);
              setApprovedDone(true);
            }
          }}
        />
      )}
      {approvedDone && <ApproveDone noun="post" name={name} title={post.subject || "Untitled post"} kind={post.content_type} when={whenText(post.scheduled_date, post.scheduled_time)} onBack={onClose} />}
    </div>
  );
}
