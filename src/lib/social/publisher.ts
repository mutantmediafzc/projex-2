import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/notify";
import { graph, isRateLimit } from "@/lib/social/meta";
import { approvedPostIds } from "@/lib/social/approval";
import sharp from "sharp";
import { fetchFile, fileUrl, proxiedUrl } from "@/lib/social/media";
import { deleteLinkedinPost, publishLinkedin, refreshLinkedinToken } from "@/lib/social/linkedin";
import { publishTiktok, refreshTiktokToken } from "@/lib/social/tiktok";
import { deleteYoutubeVideo, publishYoutube, refreshYoutubeToken } from "@/lib/social/youtube";

/**
 * Server-only: publishes approved Content Calendar posts to Facebook, Instagram, LinkedIn Pages, TikTok and YouTube
 * at their scheduled time, for each platform whose account is connected in the client's Settings tab.
 *
 * A post is published automatically when it has "Publish automatically" ticked, it sits in Scheduled
 * (which only the client's approval can reach), and its date and time (Dubai) have arrived. Each platform is
 * tried once; its result is saved on the post (publish_results), so nothing is ever posted twice. A failed
 * platform waits for someone to press Publish now again.
 */

export const AUTO_PLATFORMS = ["facebook", "instagram", "linkedin", "tiktok", "youtube"] as const;
type AutoPlatform = (typeof AUTO_PLATFORMS)[number];
type Provider = "meta" | "linkedin" | "tiktok" | "youtube";
const PROVIDER_OF: Record<AutoPlatform, Provider> = { facebook: "meta", instagram: "meta", linkedin: "linkedin", tiktok: "tiktok", youtube: "youtube" };
export const PLATFORM_NAMES: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", linkedin: "LinkedIn", tiktok: "TikTok", youtube: "YouTube" };

type Media = { url: string; type: "image" | "video" };
/** retrying: Meta's request limit was hit; Cream tries again on its own (at = first try, tried = last try). */
type Result = { status: "published" | "failed" | "removed" | "processing" | "retrying"; id?: string; url?: string | null; at: string; error?: string; container?: string; tried?: string; attempts?: number };
/** How often, and for how long, Cream tries again after Meta's request limit. */
const RETRY_EVERY_MS = 15 * 60_000;
const RETRY_FOR_MS = 6 * 60 * 60_000;
const RETRY_MESSAGE = "Meta's request limit was reached for a moment. Cream tries again automatically every 15 minutes.";

/** Instagram hasn't finished processing a video yet: the container is kept and the next run publishes it. */
class StillProcessing extends Error {
  constructor(public containerId: string) {
    super("Instagram is still processing the video. It goes out automatically within a few minutes.");
  }
}
/** How long Cream keeps checking a video Instagram is processing before giving up. */
const PROCESSING_LIMIT_MS = 2 * 60 * 60_000;
type Post = {
  id: string;
  project_id: string;
  platforms: string[] | null;
  caption: string | null;
  hashtags: string[] | null;
  media_urls: Media[] | null;
  video_url: string | null;
  image_asset_url: string | null;
  content_type: string | null;
  first_comment: string | null;
  platform_captions: Record<string, string> | null;
  subject: string | null;
  scheduled_date: string | null;
  scheduled_time: string | null;
  publish_results: Record<string, Result> | null;
  workflow_status: string | null;
};
type Connection = {
  id: string;
  provider: Provider;
  facebook_page_id: string | null;
  page_token: string | null;
  instagram_id: string | null;
  user_token: string | null;
  token_expires_at: string | null;
  refresh_token: string | null;
  account_id: string | null;
  account_label: string | null;
};
const CONNECTION_FIELDS = "id, provider, facebook_page_id, page_token, instagram_id, user_token, token_expires_at, refresh_token, account_id, account_label";

/** The client's connected accounts by provider; only ones ready to publish (a Page or account chosen). */
async function connectionsFor(projectId: string) {
  const { data } = await supabaseAdmin.from("social_connections").select(CONNECTION_FIELDS).eq("project_id", projectId);
  const out: Partial<Record<Provider, Connection>> = {};
  for (const c of (data ?? []) as Connection[]) {
    if (c.provider === "meta" ? c.facebook_page_id : c.account_id) out[c.provider] = c;
  }
  return out;
}

/** A LinkedIn, TikTok or YouTube access token that is still valid, refreshed (and saved) when it is about to expire. */
async function freshToken(conn: Connection) {
  const expires = conn.token_expires_at ? new Date(conn.token_expires_at).getTime() : 0;
  if (conn.user_token && expires - Date.now() > 10 * 60_000) return conn.user_token;
  if (!conn.refresh_token) {
    if (conn.user_token && expires > Date.now()) return conn.user_token;
    throw new Error(`The ${{ linkedin: "LinkedIn", tiktok: "TikTok", youtube: "YouTube", meta: "Facebook" }[conn.provider]} sign-in has expired. Reconnect it in the Settings tab.`);
  }
  const next =
    conn.provider === "linkedin"
      ? await refreshLinkedinToken(conn.refresh_token)
      : conn.provider === "youtube"
        ? await refreshYoutubeToken(conn.refresh_token)
        : await refreshTiktokToken(conn.refresh_token);
  await supabaseAdmin
    .from("social_connections")
    .update({
      user_token: next.accessToken,
      token_expires_at: next.expiresAt,
      refresh_token: next.refreshToken ?? conn.refresh_token,
      ...(next.refreshExpiresAt ? { refresh_expires_at: next.refreshExpiresAt } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", conn.id);
  return next.accessToken;
}

const POST_FIELDS =
  "id, project_id, platforms, caption, hashtags, media_urls, video_url, image_asset_url, content_type, first_comment, platform_captions, subject, scheduled_date, scheduled_time, publish_results, workflow_status";

const isVideo = (url: string) => /\.(mp4|mov|m4v|webm)(\?|$)/i.test(url);

function mediaOf(post: Post): Media[] {
  // Dropbox shared links open a page; fileUrl() makes them serve the file itself.
  const saved = (post.media_urls ?? []).filter((m) => m && typeof m.url === "string" && m.url).map((m) => ({ ...m, url: fileUrl(m.url) }));
  if (saved.length) return saved;
  if (post.video_url && isVideo(post.video_url)) return [{ url: fileUrl(post.video_url), type: "video" }];
  if (post.image_asset_url) return [{ url: fileUrl(post.image_asset_url), type: "image" }];
  return [];
}

/** The caption for one platform: its own caption if the team wrote one, else the main caption; hashtags after. */
function captionOf(post: Post, platform?: string) {
  const own = platform ? post.platform_captions?.[platform]?.trim() : "";
  const tags = (post.hashtags ?? []).filter(Boolean).map((t) => `#${t.replace(/^#/, "")}`).join(" ");
  return [own || post.caption?.trim() || "", tags].filter(Boolean).join("\n\n");
}

/** The post's go-live moment: its calendar date at its time, Dubai time (UTC+4, no daylight saving). */
export function dueAt(post: { scheduled_date: string | null; scheduled_time: string | null }) {
  if (!post.scheduled_date) return null;
  const date = post.scheduled_date.slice(0, 10);
  const time = (post.scheduled_time || "09:00").slice(0, 5);
  return new Date(`${date}T${time}:00+04:00`);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- Stories ----------

/**
 * Which creative goes to the feed and which to Stories.
 * "Story (9:16)": the first creative is the Story. "Static Post (4:5) + Story (9:16)": the first creative is the
 * feed post and the second (the 9:16 version, when added) is the Story; with only one creative, it is used for both.
 */
function splitStory(post: Post): { feed: Media[]; story: Media | null; storyOnly: boolean } {
  const media = mediaOf(post);
  const type = (post.content_type ?? "").toLowerCase();
  if (type.startsWith("carousel") && media.length < 2) {
    throw new Error(`A carousel needs 2 to 10 slides and this post has ${media.length}. Add the slides (or change the content type), then press Publish now.`);
  }
  if (type.startsWith("story")) return { feed: [], story: media[0] ?? null, storyOnly: true };
  if (type.includes("+ story")) return { feed: media.slice(0, 1), story: media[1] ?? media[0] ?? null, storyOnly: false };
  return { feed: media, story: null, storyOnly: false };
}

/**
 * Meta fetches each creative from the address it is given, and it can't read Dropbox shared links reliably
 * ("format could not be recognised"). So Facebook and Instagram get Cream's own signed creamcrm.io address,
 * which serves images as JPEG, turned upright and kept within Instagram's size limit. Videos keep their direct
 * link for now (a function response can't carry a whole video).
 */
const forMeta = (m: Media): Media => (m.type === "image" ? { ...m, url: proxiedUrl(m.url, { jpeg: true }) } : m);

/**
 * Meta gives up when a creative takes too long to download ("It takes too long to download the media"), which
 * happened on a 9-slide carousel: each slide went through the proxy (Singapore), Dropbox and a JPEG conversion
 * while Instagram waited. So before publishing, each image is converted once and put in Cream's storage, and
 * Facebook and Instagram get a fast signed link to that copy. The proxy address stays as the fallback.
 */
const staged = new Map<string, { url: string; expires: number }>();
const STAGE_BUCKET = "project-files";

async function stageImage(postId: string, m: Media, index: number): Promise<Media> {
  if (m.type !== "image") return m;
  const hit = staged.get(m.url);
  if (hit && hit.expires > Date.now()) return { ...m, url: hit.url };
  try {
    const res = await fetchFile(m.url);
    const input = Buffer.from(await res.arrayBuffer());
    const jpeg = await sharp(input)
      .rotate()
      .resize({ width: 2160, height: 2160, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 90 })
      .toBuffer();
    const path = `social-publish/${postId}/${index}-${Date.now()}.jpg`;
    const { error } = await supabaseAdmin.storage.from(STAGE_BUCKET).upload(path, jpeg, { contentType: "image/jpeg", upsert: true });
    if (error) throw error;
    const { data, error: signError } = await supabaseAdmin.storage.from(STAGE_BUCKET).createSignedUrl(path, 60 * 60 * 6);
    if (signError || !data?.signedUrl) throw signError ?? new Error("No signed link");
    staged.set(m.url, { url: data.signedUrl, expires: Date.now() + 5 * 60 * 60 * 1000 });
    return { ...m, url: data.signedUrl };
  } catch (e) {
    console.error("Couldn't stage the creative for Meta; using the proxy address", e);
    return forMeta(m);
  }
}

/**
 * Videos too: Instagram fetches the video itself, and a Dropbox link (a redirect to Dropbox's file host) made it
 * fail to process the video, over and over. A copy in Cream's storage behind a plain signed link is what Meta reads
 * reliably. Videos over the size limit keep their own link.
 */
const VIDEO_STAGE_LIMIT = 45 * 1024 * 1024;
const VIDEO_BUCKET = "social-media";
async function stageVideo(postId: string, m: Media, index: number): Promise<Media> {
  if (m.type !== "video") return m;
  const hit = staged.get(m.url);
  if (hit && hit.expires > Date.now()) return { ...m, url: hit.url };
  try {
    const res = await fetchFile(m.url);
    const size = Number(res.headers.get("content-length") ?? 0);
    if (size > VIDEO_STAGE_LIMIT) return m;
    const body = Buffer.from(await res.arrayBuffer());
    if (body.length > VIDEO_STAGE_LIMIT) return m;
    const type = res.headers.get("content-type")?.startsWith("video/") ? res.headers.get("content-type")! : "video/mp4";
    const ext = type.includes("quicktime") ? "mov" : "mp4";
    const path = `social-publish/${postId}/${index}-${Date.now()}.${ext}`;
    // The social-media bucket takes videos (project-files only takes documents and images).
    const { error } = await supabaseAdmin.storage.from(VIDEO_BUCKET).upload(path, body, { contentType: type, upsert: true });
    if (error) throw error;
    const { data, error: signError } = await supabaseAdmin.storage.from(VIDEO_BUCKET).createSignedUrl(path, 60 * 60 * 6);
    if (signError || !data?.signedUrl) throw signError ?? new Error("No signed link");
    staged.set(m.url, { url: data.signedUrl, expires: Date.now() + 5 * 60 * 60 * 1000 });
    return { ...m, url: data.signedUrl };
  } catch (e) {
    console.error("Couldn't stage the video for Meta; using its own link", e);
    return m;
  }
}

const stageMedia = (postId: string, m: Media, index: number) => (m.type === "video" ? stageVideo(postId, m, index) : stageImage(postId, m, index));

async function metaSplit(post: Post) {
  const { feed, story, storyOnly } = splitStory(post);
  // A few at a time, so a 10-slide carousel doesn't open ten Dropbox downloads at once.
  const out: Media[] = [];
  for (let i = 0; i < feed.length; i += 3) {
    out.push(...(await Promise.all(feed.slice(i, i + 3).map((m, j) => stageMedia(post.id, m, i + j)))));
  }
  return { feed: out, story: story ? await stageMedia(post.id, story, 99) : null, storyOnly };
}

/**
 * A Facebook Page Story. Photos: an unpublished photo, then photo_stories. Videos: Facebook's three-step
 * video_stories upload (start, hand Facebook the file's address, finish), so a 9:16 video goes out as a Story.
 */
async function facebookStory(page: string, token: string, story: Media) {
  if (story.type === "image") {
    const photo = await graph<{ id: string }>(`${page}/photos`, { url: story.url, published: false, access_token: token }, "POST");
    await graph(`${page}/photo_stories`, { photo_id: photo.id, access_token: token }, "POST");
    return;
  }
  const start = await graph<{ video_id: string; upload_url: string }>(`${page}/video_stories`, { upload_phase: "start", access_token: token }, "POST");
  const upload = await fetch(start.upload_url, { method: "POST", headers: { Authorization: `OAuth ${token}`, file_url: story.url } });
  if (!upload.ok) {
    const body = await upload.text().catch(() => "");
    throw new Error(`Facebook couldn't take the Story video (${upload.status}). ${body.slice(0, 200)}`.trim());
  }
  await graph(`${page}/video_stories`, { upload_phase: "finish", video_id: start.video_id, access_token: token }, "POST");
}

// ---------- Facebook ----------

/** A Facebook Page Reel: start an upload, hand Facebook the file's address, then publish it with the caption. */
async function facebookReel(page: string, token: string, url: string, description: string) {
  const start = await graph<{ video_id: string; upload_url: string }>(`${page}/video_reels`, { upload_phase: "start", access_token: token }, "POST");
  const upload = await fetch(start.upload_url, { method: "POST", headers: { Authorization: `OAuth ${token}`, file_url: url } });
  if (!upload.ok) throw new Error(`Facebook couldn't take the Reel video (${upload.status}).`);
  await graph(`${page}/video_reels`, { upload_phase: "finish", video_id: start.video_id, video_state: "PUBLISHED", description, access_token: token }, "POST");
  return { id: start.video_id, url: `https://www.facebook.com/reel/${start.video_id}` };
}

async function publishFacebook(post: Post, conn: Connection): Promise<{ id: string; url: string | null; note?: string }> {
  if (!conn.facebook_page_id || !conn.page_token) throw new Error("No Facebook Page is connected for this client.");
  const page = conn.facebook_page_id;
  const token = conn.page_token;
  const { feed, story, storyOnly } = await metaSplit(post);
  if (storyOnly) {
    if (!story) throw new Error("A Story needs an image or a video. Add the creative to the post.");
    await facebookStory(page, token, story);
    return { id: `story:${page}`, url: `https://www.facebook.com/${page}` };
  }
  // The post first; then its Story (for "+ Story" types). A Story problem is reported beside the live post.
  const posted = await publishFacebookFeed(post, page, token, feed);
  if (!story) return posted;
  try {
    await facebookStory(page, token, story);
    return posted;
  } catch (error) {
    return { ...posted, note: `The Story didn't go out: ${error instanceof Error ? error.message : "unknown error"}` };
  }
}

async function publishFacebookFeed(post: Post, page: string, token: string, media: Media[]): Promise<{ id: string; url: string | null }> {
  const message = captionOf(post, "facebook");
  const videos = media.filter((m) => m.type === "video");
  const images = media.filter((m) => m.type === "image");

  if (videos.length) {
    // Reels go to the Page's Reels (Facebook's three-step video_reels upload); other videos, or a Reel Facebook
    // won't take as one, go up as a Page video.
    if ((post.content_type ?? "").toLowerCase().startsWith("reel")) {
      const reel = await facebookReel(page, token, videos[0].url, message).catch((e) => {
        console.warn("Facebook Reel upload failed; posting as a Page video", e);
        return null;
      });
      if (reel) return reel;
    }
    const res = await graph<{ id: string }>(`${page}/videos`, { file_url: videos[0].url, description: message, access_token: token }, "POST");
    return { id: res.id, url: `https://www.facebook.com/${page}/videos/${res.id}` };
  }
  if (images.length === 1) {
    const res = await graph<{ id: string; post_id?: string }>(`${page}/photos`, { url: images[0].url, message, access_token: token }, "POST");
    const id = res.post_id ?? res.id;
    return { id, url: `https://www.facebook.com/${id}` };
  }
  if (images.length > 1) {
    const ids: string[] = [];
    for (const image of images.slice(0, 10)) {
      const res = await graph<{ id: string }>(`${page}/photos`, { url: image.url, published: false, access_token: token }, "POST");
      ids.push(res.id);
    }
    const params: Record<string, string> = { message, access_token: token };
    ids.forEach((id, i) => (params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id })));
    const res = await graph<{ id: string }>(`${page}/feed`, params, "POST");
    return { id: res.id, url: `https://www.facebook.com/${res.id}` };
  }
  const res = await graph<{ id: string }>(`${page}/feed`, { message, access_token: token }, "POST");
  return { id: res.id, url: `https://www.facebook.com/${res.id}` };
}

// ---------- Instagram ----------

/** Waits for Meta to finish processing a container (videos take a while). */
async function waitForContainer(id: string, token: string) {
  // Every 6 seconds rather than 3: each check counts against Meta's request limit, shared by every client.
  for (let i = 0; i < 20; i++) {
    const res = await graph<{ status_code?: string; status?: string }>(id, { fields: "status_code,status", access_token: token });
    if (res.status_code === "FINISHED" || res.status_code === "PUBLISHED") return;
    if (res.status_code === "ERROR" || res.status_code === "EXPIRED") throw new Error(`Instagram could not process the media (${res.status ?? res.status_code}).`);
    await sleep(6000);
  }
  throw new StillProcessing(id);
}

async function container(ig: string, token: string, params: Record<string, string | boolean | undefined>, resumable = false) {
  const res = await graph<{ id: string }>(`${ig}/media`, { ...params, access_token: token }, "POST");
  try {
    await waitForContainer(res.id, token);
  } catch (error) {
    // Only the post's own container can be picked up again later; a slow carousel item fails as before.
    if (error instanceof StillProcessing && !resumable) throw new Error("Instagram is still processing the video. Press Publish now again in a few minutes.");
    throw error;
  }
  return res.id;
}

/** A container saved on an earlier run: publish it if Instagram has finished; null if it's gone and a new one is needed. */
async function resumeContainer(ig: string, token: string, saved: Result): Promise<{ id: string; url: string | null } | null> {
  if (!saved.container) return null;
  const res = await graph<{ status_code?: string; status?: string }>(saved.container, { fields: "status_code,status", access_token: token }).catch(() => null);
  const code = res?.status_code;
  if (code === "FINISHED") return publishContainer(ig, token, saved.container);
  if (code === "IN_PROGRESS") {
    if (Date.now() - new Date(saved.at).getTime() > PROCESSING_LIMIT_MS) throw new Error("Instagram didn't finish processing the video. Press Publish now to try again.");
    throw new StillProcessing(saved.container);
  }
  // Instagram couldn't process the video: try a fresh upload, but not forever (each try costs Meta requests).
  if (code === "ERROR" && (saved.attempts ?? 1) >= 3) {
    throw new Error(`Instagram couldn't process the video after 3 tries (${res?.status ?? "processing error"}). Check the video's format (MP4, H.264, under 90 seconds for a Reel), then press Publish now.`);
  }
  return null; // ERROR, EXPIRED or unreadable: start again with a new container.
}

async function publishContainer(ig: string, token: string, creationId: string) {
  const res = await graph<{ id: string }>(`${ig}/media_publish`, { creation_id: creationId, access_token: token }, "POST");
  const info = await graph<{ permalink?: string }>(res.id, { fields: "permalink", access_token: token }).catch(() => ({ permalink: undefined }));
  return { id: res.id, url: info.permalink ?? null };
}

async function publishInstagram(post: Post, conn: Connection): Promise<{ id: string; url: string | null; note?: string }> {
  if (!conn.instagram_id || !conn.page_token) throw new Error("No Instagram account is connected for this client.");
  const ig = conn.instagram_id;
  const token = conn.page_token;
  const caption = captionOf(post, "instagram");
  const { feed: media, story, storyOnly } = await metaSplit(post);
  if (!media.length && !story) throw new Error("Instagram needs an image or video. Add the creative to the post.");

  const item = (m: Media, extra: Record<string, string | boolean | undefined> = {}) =>
    m.type === "video" ? { media_type: extra.media_type ?? "REELS", video_url: m.url, ...extra } : { image_url: m.url, ...extra };

  let result: { id: string; url: string | null } | null = null;
  const saved = post.publish_results?.instagram;
  if (saved?.status === "processing") result = await resumeContainer(ig, token, saved);
  if (result) {
    // Picked up a video Instagram finished processing since the last run.
  } else if (storyOnly) {
    const id = await container(ig, token, item(story!, { media_type: "STORIES" }), true);
    result = await publishContainer(ig, token, id);
  } else if (media.length > 1) {
    const children: string[] = [];
    for (const m of media.slice(0, 10)) {
      children.push(await container(ig, token, m.type === "video" ? { media_type: "VIDEO", video_url: m.url, is_carousel_item: true } : { image_url: m.url, is_carousel_item: true }));
    }
    const id = await container(ig, token, { media_type: "CAROUSEL", children: children.join(","), caption });
    result = await publishContainer(ig, token, id);
  } else {
    const m = media[0];
    const cover = m.type === "video" && post.image_asset_url ? proxiedUrl(post.image_asset_url, { jpeg: true }) : undefined;
    const id = await container(ig, token, item(m, { caption, cover_url: cover }), true);
    result = await publishContainer(ig, token, id);
  }

  // "Static Post + Story" and "Reel + Story": the Story creative (or the same one) also goes to Stories.
  // The post is already live by now, so a Story problem is reported beside it rather than failing (and later
  // re-posting) the whole thing.
  let note: string | undefined;
  if (story && !storyOnly) {
    try {
      const storyId = await container(ig, token, item(story, { media_type: "STORIES" }));
      await publishContainer(ig, token, storyId);
    } catch (error) {
      note = `The Story didn't go out: ${error instanceof Error ? error.message : "unknown error"}`;
    }
  }
  if (post.first_comment?.trim() && !storyOnly) {
    await graph(`${result.id}/comments`, { message: post.first_comment.trim(), access_token: token }, "POST").catch(() => null);
  }
  return note ? { ...result, note } : result;
}

// ---------- Running ----------

// ---------- LinkedIn and TikTok ----------

async function publishToLinkedin(post: Post, conn: Connection) {
  if (!conn.account_id) throw new Error("No LinkedIn Page is chosen for this client (Settings tab).");
  const { feed, story, storyOnly } = splitStory(post);
  return publishLinkedin(await freshToken(conn), conn.account_id, {
    text: captionOf(post, "linkedin"),
    title: post.subject ?? "",
    media: storyOnly && story ? [story] : feed,
  });
}

async function publishToTiktok(post: Post, conn: Connection) {
  const { feed, story, storyOnly } = splitStory(post);
  const caption = captionOf(post, "tiktok");
  return publishTiktok(await freshToken(conn), {
    caption,
    title: post.subject || caption.split("\n")[0] || "",
    media: storyOnly && story ? [story] : feed,
    username: conn.account_label,
  });
}

async function publishToYoutube(post: Post, conn: Connection) {
  const { feed, story, storyOnly } = splitStory(post);
  const description = captionOf(post, "youtube");
  return publishYoutube(await freshToken(conn), {
    title: post.subject || description.split("\n")[0] || "",
    description,
    media: storyOnly && story ? [story] : feed,
  });
}

const PUBLISHERS: Record<AutoPlatform, (post: Post, conn: Connection) => Promise<{ id: string; url: string | null; note?: string }>> = {
  facebook: publishFacebook,
  instagram: publishInstagram,
  linkedin: publishToLinkedin,
  tiktok: publishToTiktok,
  youtube: publishToYoutube,
};

/** Publishes one post to every connected platform it hasn't been published to yet. */
export async function publishPost(postId: string, options: { retryFailed?: boolean; metaPaused?: boolean } = {}) {
  // Claim the post so two runs can't publish it at the same time.
  const staleBefore = new Date(Date.now() - 10 * 60_000).toISOString();
  const { data: claimed } = await supabaseAdmin
    .from("social_posts")
    .update({ publishing_at: new Date().toISOString() })
    .eq("id", postId)
    .or(`publishing_at.is.null,publishing_at.lt.${staleBefore}`)
    .select(POST_FIELDS)
    .maybeSingle();
  if (!claimed) return { postId, skipped: "already publishing" };
  const post = claimed as unknown as Post;

  try {
    const conns = await connectionsFor(post.project_id);
    const results: Record<string, Result> = { ...(post.publish_results ?? {}) };
    // Platforms Cream publishes for this client: on the post, and with the account connected in Settings.
    const autoOnes = AUTO_PLATFORMS.filter((p) => (post.platforms ?? []).includes(p) && conns[PROVIDER_OF[p]]);
    const targets = autoOnes.filter((p) => {
      const done = results[p];
      return !done || done.status === "processing" || done.status === "retrying" || (done.status === "failed" && options.retryFailed);
    });

    // Once Meta says its limit is reached, the other Meta platforms wait too instead of adding more calls.
    let metaLimited = Boolean(options.metaPaused);
    for (const platform of targets) {
      const at = new Date().toISOString();
      const firstTry = results[platform]?.status === "retrying" ? results[platform].at : at;
      if (metaLimited && PROVIDER_OF[platform] === "meta") {
        results[platform] = { status: "retrying", at: firstTry, tried: at, error: RETRY_MESSAGE };
        continue;
      }
      try {
        const out: { id: string; url: string | null; note?: string } = await PUBLISHERS[platform](post, conns[PROVIDER_OF[platform]]!);
        results[platform] = { status: "published", id: out.id, url: out.url, at, ...(out.note ? { error: out.note } : {}) };
      } catch (error) {
        if (error instanceof StillProcessing) {
          // Keep the first time it was tried, so a video that never finishes is given up on.
          const before = results[platform];
          const same = before?.status === "processing" && before.container === error.containerId;
          const started = same ? before.at : before?.status === "processing" ? before.at : at;
          // A new container means Instagram rejected the last one: count the tries.
          const attempts = same ? (before.attempts ?? 1) : before?.status === "processing" ? (before.attempts ?? 1) + 1 : 1;
          results[platform] = { status: "processing", at: started, container: error.containerId, error: error.message, attempts };
        } else if (isRateLimit(error) && PROVIDER_OF[platform] === "meta") {
          metaLimited = true;
          // A temporary limit: try again later, and only call it failed after six hours of trying.
          results[platform] =
            Date.now() - new Date(firstTry).getTime() > RETRY_FOR_MS
              ? { status: "failed", at, error: `Meta's request limit kept blocking it for six hours (${error instanceof Error ? error.message : "limit reached"}). Press Publish now to try again.` }
              : { status: "retrying", at: firstTry, tried: at, error: RETRY_MESSAGE };
        } else {
          results[platform] = { status: "failed", at, error: error instanceof Error ? error.message : "Publishing failed" };
        }
      }
    }

    // Live links go where the calendar already shows them.
    const { data: current } = await supabaseAdmin.from("social_posts").select("published_urls").eq("id", post.id).maybeSingle();
    const urls = { ...((current?.published_urls as Record<string, string> | null) ?? {}) };
    for (const [platform, r] of Object.entries(results)) if (r.status === "published" && r.url) urls[platform] = r.url;

    // Live once every platform on the post that Cream publishes to has gone out, and no others need doing by hand.
    const manualOnes = (post.platforms ?? []).filter((p) => !(autoOnes as readonly string[]).includes(p));
    const allLive = autoOnes.length > 0 && autoOnes.every((p) => results[p]?.status === "published") && manualOnes.length === 0;

    await supabaseAdmin
      .from("social_posts")
      .update({
        publish_results: results,
        published_urls: urls,
        publishing_at: null,
        ...(allLive ? { workflow_status: "published", status: "published" } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", post.id);

    const failed = targets.filter((p) => results[p]?.status === "failed");
    if (failed.length) await notifyFailure(post, failed.map((p) => `${PLATFORM_NAMES[p]}: ${results[p].error}`));
    return { postId, published: targets.filter((p) => results[p]?.status === "published"), failed, live: allLive, metaLimited };
  } catch (error) {
    await supabaseAdmin.from("social_posts").update({ publishing_at: null }).eq("id", post.id);
    throw error;
  }
}

async function notifyFailure(post: Post, lines: string[]) {
  const { data: client } = await supabaseAdmin
    .from("social_projects")
    .select("name, account_manager_ids, social_media_specialist_ids, company:companies(name)")
    .eq("id", post.project_id)
    .maybeSingle();
  if (!client) return;
  const company = (Array.isArray(client.company) ? client.company[0] : client.company) as { name?: string } | null;
  const name = company?.name || (client.name as string) || "Client";
  const people = [...((client.account_manager_ids as string[] | null) ?? []), ...((client.social_media_specialist_ids as string[] | null) ?? [])];
  await notifyUsers(people, {
    name: `Post didn't publish: ${name}`,
    content: `"${post.subject || "Untitled post"}" could not be published automatically. ${lines.join(" · ")} Fix it, then press Publish now on the post.`,
    source: "social_workflow",
    link: `/social-media/${post.project_id}?open=${post.id}`,
    priority: "high",
  });
}

/** Every post due now: ticked for auto-publishing, client-approved (Scheduled), and its time has arrived. */
export async function publishDuePosts(now = new Date()) {
  const { data, error } = await supabaseAdmin
    .from("social_posts")
    .select("id, project_id, scheduled_date, scheduled_time, platforms, publish_results")
    .eq("auto_publish", true)
    .eq("workflow_status", "for_publishing")
    .not("scheduled_date", "is", null)
    .lte("scheduled_date", new Date(now.getTime() + 86_400_000).toISOString());
  if (error) throw new Error(error.message);
  // Only platforms whose account is connected for the client (Settings tab); the rest are published by the team.
  const { data: conns } = await supabaseAdmin.from("social_connections").select("project_id, provider, facebook_page_id, account_id");
  const connected = new Map<string, Set<Provider>>();
  for (const c of conns ?? []) {
    if (!(c.provider === "meta" ? c.facebook_page_id : c.account_id)) continue;
    const set = connected.get(c.project_id as string) ?? new Set<Provider>();
    set.add(c.provider as Provider);
    connected.set(c.project_id as string, set);
  }
  // And only posts actually approved: by the client on the shared calendar, or internally by a Super Admin.
  const approved = await approvedPostIds((data ?? []).map((p) => p.id as string));
  const due = (data ?? []).filter((p) => {
    const providers = connected.get(p.project_id as string);
    if (!providers || !approved.has(p.id as string)) return false;
    const at = dueAt(p as { scheduled_date: string | null; scheduled_time: string | null });
    if (!at || at > now) return false;
    const results = (p.publish_results as Record<string, Result> | null) ?? {};
    return AUTO_PLATFORMS.some(
      (platform) =>
        ((p.platforms as string[] | null) ?? []).includes(platform) &&
        providers.has(PROVIDER_OF[platform]) &&
        (!results[platform] ||
          results[platform].status === "processing" ||
          // Held back by Meta's limit: again once 15 minutes have passed since the last try.
          (results[platform].status === "retrying" && now.getTime() - new Date(results[platform].tried ?? results[platform].at).getTime() >= RETRY_EVERY_MS)),
    );
  });
  const out = [];
  // When Meta's limit is hit on one post, the rest of this run's Meta publishing waits for the next try.
  let metaPaused = false;
  for (const p of due) {
    try {
      const result = await publishPost(p.id as string, { metaPaused });
      if ("metaLimited" in result && result.metaLimited) metaPaused = true;
      out.push(result);
    } catch (e) {
      out.push({ postId: p.id, error: e instanceof Error ? e.message : "failed" });
    }
  }
  return { checked: data?.length ?? 0, due: due.length, results: out };
}

/**
 * Takes a published post down (the ids saved in publish_results). Facebook, LinkedIn and YouTube posts are deleted;
 * Instagram and TikTok don't let apps delete posts, so those are left for the team to delete in the app.
 * Each removed platform's result becomes "removed"; one that is refused keeps "published" with the error noted.
 */
export async function removePost(postId: string) {
  const { data: post } = await supabaseAdmin.from("social_posts").select("id, project_id, publish_results").eq("id", postId).maybeSingle();
  if (!post) throw new Error("Post not found.");
  const conns = await connectionsFor(post.project_id as string);
  const results: Record<string, Result> = { ...((post.publish_results as Record<string, Result> | null) ?? {}) };
  const out: Record<string, string> = {};
  for (const [platform, r] of Object.entries(results)) {
    if (r.status !== "published" || !r.id) continue;
    if (platform === "instagram" || platform === "tiktok") {
      const app = PLATFORM_NAMES[platform];
      results[platform] = { ...r, error: `${app} doesn't let apps delete posts. Delete it in the ${app} app.` };
      out[platform] = `delete it in the ${app} app`;
      continue;
    }
    try {
      if (platform === "facebook") {
        if (!conns.meta?.page_token) throw new Error("This client's Facebook Page isn't connected.");
        await graph(r.id, { access_token: conns.meta.page_token }, "DELETE");
      } else if (platform === "linkedin") {
        if (!conns.linkedin) throw new Error("This client's LinkedIn Page isn't connected.");
        await deleteLinkedinPost(await freshToken(conns.linkedin), r.id);
      } else if (platform === "youtube") {
        if (!conns.youtube) throw new Error("This client's YouTube channel isn't connected.");
        await deleteYoutubeVideo(await freshToken(conns.youtube), r.id);
      } else continue;
      results[platform] = { ...r, status: "removed", at: new Date().toISOString(), error: undefined };
      out[platform] = "removed";
    } catch (e) {
      const error = e instanceof Error ? e.message : "The removal was refused";
      results[platform] = { ...r, error: `Couldn't remove: ${error}` };
      out[platform] = error;
    }
  }
  await supabaseAdmin.from("social_posts").update({ publish_results: results }).eq("id", postId);
  return out;
}
