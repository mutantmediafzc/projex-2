import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/notify";
import { graph } from "@/lib/social/meta";
import { approvedPostIds } from "@/lib/social/approval";

/**
 * Server-only: publishes approved Content Calendar posts to Facebook and Instagram at their scheduled time.
 *
 * A post is published automatically when it has "Publish automatically" ticked, it sits in For Publishing
 * (which only the client's approval can reach), and its date and time (Dubai) have arrived. Each platform is
 * tried once; its result is saved on the post (publish_results), so nothing is ever posted twice. A failed
 * platform waits for someone to press Publish now again.
 */

export const AUTO_PLATFORMS = ["facebook", "instagram"] as const;
type AutoPlatform = (typeof AUTO_PLATFORMS)[number];

type Media = { url: string; type: "image" | "video" };
type Result = { status: "published" | "failed" | "removed"; id?: string; url?: string | null; at: string; error?: string };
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
  subject: string | null;
  scheduled_date: string | null;
  scheduled_time: string | null;
  publish_results: Record<string, Result> | null;
  workflow_status: string | null;
};
type Connection = { facebook_page_id: string | null; page_token: string | null; instagram_id: string | null };

const POST_FIELDS =
  "id, project_id, platforms, caption, hashtags, media_urls, video_url, image_asset_url, content_type, first_comment, subject, scheduled_date, scheduled_time, publish_results, workflow_status";

const isVideo = (url: string) => /\.(mp4|mov|m4v|webm)(\?|$)/i.test(url);

function mediaOf(post: Post): Media[] {
  const saved = (post.media_urls ?? []).filter((m) => m && typeof m.url === "string" && m.url);
  if (saved.length) return saved;
  if (post.video_url && isVideo(post.video_url)) return [{ url: post.video_url, type: "video" }];
  if (post.image_asset_url) return [{ url: post.image_asset_url, type: "image" }];
  return [];
}

function captionOf(post: Post) {
  const tags = (post.hashtags ?? []).filter(Boolean).map((t) => `#${t.replace(/^#/, "")}`).join(" ");
  return [post.caption?.trim() ?? "", tags].filter(Boolean).join("\n\n");
}

/** The post's go-live moment: its calendar date at its time, Dubai time (UTC+4, no daylight saving). */
export function dueAt(post: { scheduled_date: string | null; scheduled_time: string | null }) {
  if (!post.scheduled_date) return null;
  const date = post.scheduled_date.slice(0, 10);
  const time = (post.scheduled_time || "12:00").slice(0, 5);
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

/** A Facebook Page photo Story (Facebook's API takes photo Stories; a video Story is left to the team). */
async function facebookStory(page: string, token: string, story: Media) {
  if (story.type !== "image") return;
  const photo = await graph<{ id: string }>(`${page}/photos`, { url: story.url, published: false, access_token: token }, "POST");
  await graph(`${page}/photo_stories`, { photo_id: photo.id, access_token: token }, "POST");
}

// ---------- Facebook ----------

async function publishFacebook(post: Post, conn: Connection): Promise<{ id: string; url: string | null }> {
  if (!conn.facebook_page_id || !conn.page_token) throw new Error("No Facebook Page is connected for this client.");
  const page = conn.facebook_page_id;
  const token = conn.page_token;
  const message = captionOf(post);
  const { feed: media, story, storyOnly } = splitStory(post);
  if (story) await facebookStory(page, token, story);
  if (storyOnly) {
    if (!story) throw new Error("A Story needs an image. Add the creative to the post.");
    return { id: `story:${page}`, url: `https://www.facebook.com/${page}` };
  }
  const videos = media.filter((m) => m.type === "video");
  const images = media.filter((m) => m.type === "image");

  if (videos.length) {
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
  for (let i = 0; i < 40; i++) {
    const res = await graph<{ status_code?: string; status?: string }>(id, { fields: "status_code,status", access_token: token });
    if (res.status_code === "FINISHED" || res.status_code === "PUBLISHED") return;
    if (res.status_code === "ERROR" || res.status_code === "EXPIRED") throw new Error(`Instagram could not process the media (${res.status ?? res.status_code}).`);
    await sleep(3000);
  }
  throw new Error("Instagram is still processing the video. Press Publish now again in a few minutes.");
}

async function container(ig: string, token: string, params: Record<string, string | boolean | undefined>) {
  const res = await graph<{ id: string }>(`${ig}/media`, { ...params, access_token: token }, "POST");
  await waitForContainer(res.id, token);
  return res.id;
}

async function publishContainer(ig: string, token: string, creationId: string) {
  const res = await graph<{ id: string }>(`${ig}/media_publish`, { creation_id: creationId, access_token: token }, "POST");
  const info = await graph<{ permalink?: string }>(res.id, { fields: "permalink", access_token: token }).catch(() => ({ permalink: undefined }));
  return { id: res.id, url: info.permalink ?? null };
}

async function publishInstagram(post: Post, conn: Connection): Promise<{ id: string; url: string | null }> {
  if (!conn.instagram_id || !conn.page_token) throw new Error("No Instagram account is connected for this client.");
  const ig = conn.instagram_id;
  const token = conn.page_token;
  const caption = captionOf(post);
  const { feed: media, story, storyOnly } = splitStory(post);
  if (!media.length && !story) throw new Error("Instagram needs an image or video. Add the creative to the post.");

  const item = (m: Media, extra: Record<string, string | boolean | undefined> = {}) =>
    m.type === "video" ? { media_type: extra.media_type ?? "REELS", video_url: m.url, ...extra } : { image_url: m.url, ...extra };

  let result: { id: string; url: string | null };
  if (storyOnly) {
    const id = await container(ig, token, item(story!, { media_type: "STORIES" }));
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
    const cover = m.type === "video" && post.image_asset_url && post.image_asset_url !== m.url ? post.image_asset_url : undefined;
    const id = await container(ig, token, item(m, { caption, cover_url: cover }));
    result = await publishContainer(ig, token, id);
  }

  // "Static Post + Story": the Story creative (or the same one) also goes to Stories.
  if (story && !storyOnly) {
    const storyId = await container(ig, token, item(story, { media_type: "STORIES" }));
    await publishContainer(ig, token, storyId);
  }
  if (post.first_comment?.trim() && !storyOnly) {
    await graph(`${result.id}/comments`, { message: post.first_comment.trim(), access_token: token }, "POST").catch(() => null);
  }
  return result;
}

// ---------- Running ----------

const PUBLISHERS: Record<AutoPlatform, (post: Post, conn: Connection) => Promise<{ id: string; url: string | null }>> = {
  facebook: publishFacebook,
  instagram: publishInstagram,
};

/** Publishes one post to every connected platform it hasn't been published to yet. */
export async function publishPost(postId: string, options: { retryFailed?: boolean } = {}) {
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
    const { data: conn } = await supabaseAdmin
      .from("social_connections")
      .select("facebook_page_id, page_token, instagram_id")
      .eq("project_id", post.project_id)
      .eq("provider", "meta")
      .maybeSingle();
    const results: Record<string, Result> = { ...(post.publish_results ?? {}) };
    const targets = AUTO_PLATFORMS.filter((p) => (post.platforms ?? []).includes(p)).filter((p) => {
      const done = results[p];
      return !done || (done.status === "failed" && options.retryFailed);
    });

    for (const platform of targets) {
      const at = new Date().toISOString();
      try {
        if (!conn) throw new Error("Facebook and Instagram are not connected for this client (Settings tab).");
        const out = await PUBLISHERS[platform](post, conn as Connection);
        results[platform] = { status: "published", id: out.id, url: out.url, at };
      } catch (error) {
        results[platform] = { status: "failed", at, error: error instanceof Error ? error.message : "Publishing failed" };
      }
    }

    // Live links go where the calendar already shows them.
    const { data: current } = await supabaseAdmin.from("social_posts").select("published_urls").eq("id", post.id).maybeSingle();
    const urls = { ...((current?.published_urls as Record<string, string> | null) ?? {}) };
    for (const [platform, r] of Object.entries(results)) if (r.status === "published" && r.url) urls[platform] = r.url;

    // Live once every platform on the post that Cream publishes to has gone out, and no others need doing by hand.
    const autoOnes = AUTO_PLATFORMS.filter((p) => (post.platforms ?? []).includes(p));
    const manualOnes = (post.platforms ?? []).filter((p) => !(AUTO_PLATFORMS as readonly string[]).includes(p));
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
    if (failed.length) await notifyFailure(post, failed.map((p) => `${p === "instagram" ? "Instagram" : "Facebook"}: ${results[p].error}`));
    return { postId, published: targets.filter((p) => results[p]?.status === "published"), failed, live: allLive };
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
    link: `/social-media/${post.project_id}?post=${post.id}`,
    priority: "high",
  });
}

/** Every post due now: ticked for auto-publishing, client-approved (For Publishing), and its time has arrived. */
export async function publishDuePosts(now = new Date()) {
  const { data, error } = await supabaseAdmin
    .from("social_posts")
    .select("id, project_id, scheduled_date, scheduled_time, platforms, publish_results")
    .eq("auto_publish", true)
    .eq("workflow_status", "for_publishing")
    .not("scheduled_date", "is", null)
    .lte("scheduled_date", new Date(now.getTime() + 86_400_000).toISOString());
  if (error) throw new Error(error.message);
  // Only clients whose Facebook Page is connected (Settings tab); the rest are published by the team as before.
  const { data: conns } = await supabaseAdmin.from("social_connections").select("project_id").eq("provider", "meta").not("facebook_page_id", "is", null);
  const connected = new Set((conns ?? []).map((c) => c.project_id as string));
  // And only posts actually approved: by the client on the shared calendar, or internally by a Super Admin.
  const approved = await approvedPostIds((data ?? []).map((p) => p.id as string));
  const due = (data ?? []).filter((p) => {
    if (!connected.has(p.project_id as string) || !approved.has(p.id as string)) return false;
    const at = dueAt(p as { scheduled_date: string | null; scheduled_time: string | null });
    if (!at || at > now) return false;
    const results = (p.publish_results as Record<string, Result> | null) ?? {};
    return AUTO_PLATFORMS.some((platform) => ((p.platforms as string[] | null) ?? []).includes(platform) && !results[platform]);
  });
  const out = [];
  for (const p of due) {
    try {
      out.push(await publishPost(p.id as string));
    } catch (e) {
      out.push({ postId: p.id, error: e instanceof Error ? e.message : "failed" });
    }
  }
  return { checked: data?.length ?? 0, due: due.length, results: out };
}

/**
 * Takes a published post down from Facebook and Instagram (the ids saved in publish_results).
 * Each platform's result becomes "removed"; one that Meta refuses keeps "published" with the error noted.
 */
export async function removePost(postId: string) {
  const { data: post } = await supabaseAdmin.from("social_posts").select("id, project_id, publish_results").eq("id", postId).maybeSingle();
  if (!post) throw new Error("Post not found.");
  const { data: conn } = await supabaseAdmin.from("social_connections").select("page_token").eq("project_id", post.project_id).eq("provider", "meta").maybeSingle();
  if (!conn?.page_token) throw new Error("This client's Facebook Page isn't connected.");
  const results: Record<string, Result> = { ...((post.publish_results as Record<string, Result> | null) ?? {}) };
  const out: Record<string, string> = {};
  for (const [platform, r] of Object.entries(results)) {
    if (r.status !== "published" || !r.id) continue;
    if (platform === "instagram") {
      // Meta's API has no way to delete an Instagram post; it has to be deleted in the Instagram app.
      results[platform] = { ...r, error: "Instagram doesn't let apps delete posts. Delete it in the Instagram app." };
      out[platform] = "delete it in the Instagram app";
      continue;
    }
    try {
      await graph(r.id, { access_token: conn.page_token as string }, "DELETE");
      results[platform] = { ...r, status: "removed", at: new Date().toISOString(), error: undefined };
      out[platform] = "removed";
    } catch (e) {
      const error = e instanceof Error ? e.message : "Meta refused the removal";
      results[platform] = { ...r, error: `Couldn't remove: ${error}` };
      out[platform] = error;
    }
  }
  await supabaseAdmin.from("social_posts").update({ publish_results: results }).eq("id", postId);
  return out;
}
