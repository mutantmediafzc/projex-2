import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { graph } from "@/lib/social/meta";
import { monthRange, reportPlatforms, youtubeToken, type Connection } from "@/lib/social/insights";

/**
 * Competitor watch. Instagram accounts are read through Meta's Business Discovery API with the client's own
 * connected Instagram (works for public Business and Creator accounts); YouTube channels through the public
 * YouTube Data API. The client's own accounts are measured the same way, so the comparison is like for like.
 */

export type CompetitorPlatform = "instagram" | "youtube";
export type CompetitorMetrics = {
  followers?: number;
  posts?: number;
  avg_likes?: number;
  avg_comments?: number;
  avg_views?: number;
  engagement_rate?: number;
};
export type CompetitorPost = { id: string; url: string | null; caption: string; image: string | null; date: string; likes: number | null; comments: number | null; views: number | null };
type Profile = { handle: string; external_id: string | null; name: string | null; avatar: string | null; url: string | null };

const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const cleanHandle = (raw: string) =>
  raw
    .trim()
    .replace(/^https?:\/\/(www\.)?(instagram\.com|youtube\.com)\//i, "")
    .replace(/[/?#].*$/, "")
    .replace(/^@/, "");

function summarise(followers: number | undefined, posts: { likes: number | null; comments: number | null; views: number | null }[]): CompetitorMetrics {
  const n = posts.length;
  const sum = (k: "likes" | "comments" | "views") => posts.reduce((a, p) => a + (p[k] ?? 0), 0);
  const avgLikes = n ? sum("likes") / n : undefined;
  const avgComments = n ? sum("comments") / n : undefined;
  const hasViews = posts.some((p) => p.views != null);
  return {
    followers,
    posts: n,
    avg_likes: avgLikes != null ? Math.round(avgLikes) : undefined,
    avg_comments: avgComments != null ? Math.round(avgComments) : undefined,
    avg_views: hasViews && n ? Math.round(sum("views") / n) : undefined,
    engagement_rate: followers && n ? round((((avgLikes ?? 0) + (avgComments ?? 0)) / followers) * 100, 2) : undefined,
  };
}

// ---------- Instagram ----------

type IgMedia = { id: string; caption?: string; like_count?: number; comments_count?: number; timestamp: string; permalink?: string; media_type?: string; thumbnail_url?: string; media_url?: string };
type Discovery = { business_discovery?: { username: string; name?: string; profile_picture_url?: string; followers_count?: number; media_count?: number; media?: { data?: IgMedia[] } } };

async function igDiscover(conn: Connection, handle: string) {
  if (!conn.instagram_id || !conn.page_token) throw new Error("Connect this client's Instagram first: competitors are read through it.");
  const fields = `business_discovery.username(${handle}){username,name,profile_picture_url,followers_count,media_count,media.limit(60){id,caption,like_count,comments_count,timestamp,permalink,media_type,thumbnail_url,media_url}}`;
  try {
    const res = await graph<Discovery>(conn.instagram_id, { fields, access_token: conn.page_token });
    if (!res.business_discovery) throw new Error("not found");
    return res.business_discovery;
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (/not found|Invalid user id|cannot be found|does not exist|business_discovery/i.test(msg)) throw new Error(`@${handle} can't be read. It must be a public Instagram Business or Creator account.`);
    throw e;
  }
}

async function igMonth(conn: Connection, handle: string, month: string) {
  const d = await igDiscover(conn, handle);
  const { startDate, endDate } = monthRange(month);
  const inMonth = (d.media?.data ?? []).filter((m) => {
    const day = new Date(new Date(m.timestamp).getTime() + 4 * 3_600_000).toISOString().slice(0, 10);
    return day >= startDate && day <= endDate;
  });
  const posts: CompetitorPost[] = inMonth.map((m) => ({
    id: m.id,
    url: m.permalink ?? null,
    caption: (m.caption ?? "").slice(0, 160),
    image: m.thumbnail_url ?? (m.media_type !== "VIDEO" ? (m.media_url ?? null) : null),
    date: m.timestamp,
    likes: m.like_count ?? null,
    comments: m.comments_count ?? null,
    views: null,
  }));
  const profile: Profile = { handle: d.username, external_id: null, name: d.name ?? d.username, avatar: d.profile_picture_url ?? null, url: `https://www.instagram.com/${d.username}/` };
  return { profile, metrics: summarise(d.followers_count, posts), top: top(posts) };
}

// ---------- YouTube ----------

async function youtubeAccess(projectId: string) {
  const own = (await reportPlatforms(projectId)).find((p) => p.platform === "youtube")?.conn;
  if (own) return youtubeToken(own);
  // Public channel data can be read with any connected YouTube sign-in.
  const { data } = await supabaseAdmin
    .from("social_connections")
    .select("id, provider, facebook_page_id, page_token, instagram_id, account_id, user_token, token_expires_at, refresh_token")
    .eq("provider", "youtube")
    .not("refresh_token", "is", null)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) throw new Error("Connect YouTube on any client to read YouTube channels.");
  return youtubeToken(data as Connection);
}

type YtChannel = { id: string; snippet?: { title?: string; customUrl?: string; thumbnails?: { default?: { url?: string } } }; statistics?: { subscriberCount?: string }; contentDetails?: { relatedPlaylists?: { uploads?: string } } };

async function ytChannel(token: string, handle: string) {
  const q = /^UC[\w-]{20,}$/.test(handle) ? `id=${handle}` : `forHandle=${encodeURIComponent(handle.startsWith("@") ? handle : `@${handle}`)}`;
  const res = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&${q}`, { headers: { Authorization: `Bearer ${token}` } });
  const body = (await res.json().catch(() => ({}))) as { items?: YtChannel[]; error?: { message?: string } };
  if (!res.ok) throw new Error(body.error?.message ?? `YouTube returned ${res.status}`);
  const ch = body.items?.[0];
  if (!ch) throw new Error(`No YouTube channel found for ${handle}.`);
  return ch;
}

async function ytMonth(token: string, handle: string, month: string) {
  const ch = await ytChannel(token, handle);
  const headers = { Authorization: `Bearer ${token}` };
  const { startDate, endDate } = monthRange(month);
  const uploads = ch.contentDetails?.relatedPlaylists?.uploads;
  type Item = { contentDetails?: { videoId?: string; videoPublishedAt?: string } };
  const items: Item[] = uploads
    ? (((await (await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=50&playlistId=${uploads}`, { headers })).json()) as { items?: Item[] }).items ?? [])
    : [];
  const ids = items.filter((i) => (i.contentDetails?.videoPublishedAt ?? "").slice(0, 10) >= startDate && (i.contentDetails?.videoPublishedAt ?? "").slice(0, 10) <= endDate).map((i) => i.contentDetails!.videoId!);
  type Video = { id: string; snippet?: { title?: string; publishedAt?: string; thumbnails?: { medium?: { url?: string } } }; statistics?: { viewCount?: string; likeCount?: string; commentCount?: string } };
  const videos: Video[] = ids.length
    ? (((await (await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids.join(",")}`, { headers })).json()) as { items?: Video[] }).items ?? [])
    : [];
  const posts: CompetitorPost[] = videos.map((v) => ({
    id: v.id,
    url: `https://www.youtube.com/watch?v=${v.id}`,
    caption: v.snippet?.title ?? "",
    image: v.snippet?.thumbnails?.medium?.url ?? null,
    date: v.snippet?.publishedAt ?? "",
    likes: v.statistics?.likeCount != null ? Number(v.statistics.likeCount) : null,
    comments: v.statistics?.commentCount != null ? Number(v.statistics.commentCount) : null,
    views: v.statistics?.viewCount != null ? Number(v.statistics.viewCount) : null,
  }));
  const followers = ch.statistics?.subscriberCount != null ? Number(ch.statistics.subscriberCount) : undefined;
  const custom = ch.snippet?.customUrl ?? null;
  const profile: Profile = { handle: custom?.replace(/^@/, "") ?? ch.id, external_id: ch.id, name: ch.snippet?.title ?? null, avatar: ch.snippet?.thumbnails?.default?.url ?? null, url: custom ? `https://www.youtube.com/${custom}` : `https://www.youtube.com/channel/${ch.id}` };
  return { profile, metrics: summarise(followers, posts), top: top(posts) };
}

function top(posts: CompetitorPost[]) {
  return [...posts].sort((a, b) => (b.views ?? 0) - (a.views ?? 0) || (b.likes ?? 0) + (b.comments ?? 0) - ((a.likes ?? 0) + (a.comments ?? 0))).slice(0, 3);
}

// ---------- Saving ----------

async function metaConn(projectId: string) {
  return (await reportPlatforms(projectId)).find((p) => p.platform === "instagram")?.conn ?? null;
}

/** Checks a handle exists and can be read, then adds it to the client's watch list. */
export async function addCompetitor(projectId: string, platform: CompetitorPlatform, raw: string, userId: string | null) {
  const handle = cleanHandle(raw);
  if (!handle) throw new Error("Enter the account's handle or link.");
  let profile: Profile;
  if (platform === "instagram") {
    const conn = await metaConn(projectId);
    if (!conn) throw new Error("Connect this client's Instagram first: competitors are read through it.");
    const d = await igDiscover(conn, handle);
    profile = { handle: d.username, external_id: null, name: d.name ?? d.username, avatar: d.profile_picture_url ?? null, url: `https://www.instagram.com/${d.username}/` };
  } else {
    const ch = await ytChannel(await youtubeAccess(projectId), handle);
    const custom = ch.snippet?.customUrl ?? null;
    profile = { handle: custom?.replace(/^@/, "") ?? ch.id, external_id: ch.id, name: ch.snippet?.title ?? null, avatar: ch.snippet?.thumbnails?.default?.url ?? null, url: custom ? `https://www.youtube.com/${custom}` : `https://www.youtube.com/channel/${ch.id}` };
  }
  const { data, error } = await supabaseAdmin
    .from("social_competitors")
    .upsert({ project_id: projectId, platform, ...profile, created_by: userId }, { onConflict: "project_id,platform,handle" })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

/** Makes sure the client's own Instagram and YouTube are on the list (marked as the client), so they sit in the comparison. */
async function ensureSelf(projectId: string) {
  const platforms = await reportPlatforms(projectId);
  const ig = platforms.find((p) => p.platform === "instagram")?.conn;
  const yt = platforms.find((p) => p.platform === "youtube")?.conn;
  const rows: Record<string, unknown>[] = [];
  if (ig?.instagram_id && ig.page_token) {
    const me = await graph<{ username?: string }>(ig.instagram_id, { fields: "username", access_token: ig.page_token }).catch(() => null);
    if (me?.username) rows.push({ project_id: projectId, platform: "instagram", handle: me.username, url: `https://www.instagram.com/${me.username}/`, is_self: true });
  }
  if (yt?.account_id) rows.push({ project_id: projectId, platform: "youtube", handle: yt.account_id, external_id: yt.account_id, is_self: true });
  if (rows.length) await supabaseAdmin.from("social_competitors").upsert(rows, { onConflict: "project_id,platform,handle", ignoreDuplicates: true });
}

/** Pulls one month for the client and every competitor it watches. */
export async function refreshCompetitors(projectId: string, month: string) {
  const { count } = await supabaseAdmin.from("social_competitors").select("id", { count: "exact", head: true }).eq("project_id", projectId).eq("is_self", false);
  if (!count) return { refreshed: 0 };
  await ensureSelf(projectId);
  const { data: list } = await supabaseAdmin.from("social_competitors").select("id, platform, handle, external_id").eq("project_id", projectId);
  const conn = await metaConn(projectId);
  let ytToken: string | null = null;
  let refreshed = 0;
  for (const c of list ?? []) {
    let row: { metrics: CompetitorMetrics; top_posts: CompetitorPost[]; error: string | null };
    try {
      let r: { profile: Profile; metrics: CompetitorMetrics; top: CompetitorPost[] };
      if (c.platform === "instagram") {
        if (!conn) throw new Error("Connect this client's Instagram first: competitors are read through it.");
        r = await igMonth(conn, c.handle as string, month);
      } else {
        ytToken ??= await youtubeAccess(projectId);
        r = await ytMonth(ytToken, (c.external_id as string | null) ?? (c.handle as string), month);
      }
      await supabaseAdmin.from("social_competitors").update({ name: r.profile.name, avatar: r.profile.avatar, url: r.profile.url, external_id: r.profile.external_id ?? c.external_id }).eq("id", c.id);
      row = { metrics: r.metrics, top_posts: r.top, error: null };
    } catch (e) {
      row = { metrics: {}, top_posts: [], error: e instanceof Error ? e.message : "Couldn't read this account." };
    }
    await supabaseAdmin.from("social_competitor_months").upsert({ competitor_id: c.id, month: `${month}-01`, ...row, fetched_at: new Date().toISOString() }, { onConflict: "competitor_id,month" });
    refreshed++;
  }
  return { refreshed };
}

/** The watch list with each account's figures for a month (and the month before, for the change). */
export async function competitorMonth(projectId: string, month: string) {
  const [y, m] = month.split("-").map(Number);
  const prev = `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, "0")}`;
  const { data: list } = await supabaseAdmin.from("social_competitors").select("id, platform, handle, name, avatar, url, is_self").eq("project_id", projectId).order("is_self", { ascending: false }).order("created_at");
  const ids = (list ?? []).map((c) => c.id as string);
  const { data: months } = ids.length
    ? await supabaseAdmin.from("social_competitor_months").select("competitor_id, month, metrics, top_posts, error, fetched_at").in("competitor_id", ids).in("month", [`${month}-01`, `${prev}-01`])
    : { data: [] };
  return (list ?? []).map((c) => {
    const now = months?.find((r) => r.competitor_id === c.id && String(r.month).startsWith(month));
    const before = months?.find((r) => r.competitor_id === c.id && String(r.month).startsWith(prev));
    return {
      ...c,
      metrics: (now?.metrics ?? {}) as CompetitorMetrics,
      previous: (before?.metrics ?? {}) as CompetitorMetrics,
      top_posts: (now?.top_posts ?? []) as CompetitorPost[],
      error: (now?.error as string | null) ?? null,
      fetched_at: (now?.fetched_at as string | null) ?? null,
    };
  });
}
