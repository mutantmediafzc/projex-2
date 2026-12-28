import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { graph } from "@/lib/social/meta";
import { refreshYoutubeToken } from "@/lib/social/youtube";

/**
 * Server-only: a social client's monthly figures, pulled from the platforms it is connected to.
 *
 * Only platforms that are both assigned to the calendar (social_projects.platforms) and connected in its Settings
 * tab are reported. Each month is saved in social_monthly_metrics, so a report loads instantly and the previous
 * month is there to compare against. A nightly run refreshes the current month (and the previous one early in a
 * new month, while late data settles).
 *
 * Meta replaced Page and Instagram "impressions" and Page "reach" with views and unique viewers in 2025/26, so
 * Views is Meta's views and Reach is unique viewers (Instagram reach; Facebook unique media viewers, 28 days to
 * month end). Every metric is fetched on its own, so one Meta deprecation doesn't blank the whole report.
 */

export const REPORTED_PLATFORMS = ["facebook", "instagram", "youtube", "tiktok"] as const;
export type ReportedPlatform = (typeof REPORTED_PLATFORMS)[number];

export type MonthMetrics = {
  views?: number;
  reach?: number;
  engagement?: number;
  engagement_rate?: number;
  follows?: number;
  unfollows?: number;
  net_followers?: number;
  followers_total?: number;
  profile_taps?: number;
  watch_minutes?: number;
  posts?: number;
};

export type TopPost = { id: string; url: string | null; caption: string; image: string | null; date: string; views: number | null; engagement: number | null; kind?: ContentKind };

/** What a post is, for the content-type tabs and the icon on its thumbnail. */
export type ContentKind = "post" | "carousel" | "reel" | "story" | "video" | "live";

export type Connection = {
  provider: string;
  facebook_page_id: string | null;
  page_token: string | null;
  instagram_id: string | null;
  account_id: string | null;
  user_token: string | null;
  token_expires_at: string | null;
  refresh_token: string | null;
  id: string;
};

/** First and last moment of a month (YYYY-MM) in Dubai time, as unix seconds and dates. */
export function monthRange(month: string) {
  const [y, m] = month.split("-").map(Number);
  const start = Date.UTC(y, m - 1, 1) - 4 * 3_600_000;
  const end = Date.UTC(y, m, 1) - 4 * 3_600_000;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    since: Math.floor(start / 1000),
    until: Math.floor(Math.min(end, Date.now()) / 1000),
    startDate: `${month}-01`,
    endDate: `${month}-${String(lastDay).padStart(2, "0")}`,
  };
}

/** A period to read figures for: unix seconds for Meta, dates for YouTube and Cream's calendar. */
export type Range = { since: number; until: number; startDate: string; endDate: string };

/** Whole days from..to (YYYY-MM-DD, inclusive) in Dubai time, capped at now. */
export function dayRange(from: string, to: string): Range {
  const at = (day: string) => Date.parse(`${day}T00:00:00+04:00`);
  const end = at(to) + 86_400_000;
  return { since: Math.floor(at(from) / 1000), until: Math.floor(Math.min(end, Date.now()) / 1000), startDate: from, endDate: to };
}

export const previousMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

export const currentMonth = () => {
  const d = new Date(Date.now() + 4 * 3_600_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

const rate = (engagement?: number, reach?: number) => (engagement != null && reach ? Math.round((engagement / reach) * 10_000) / 100 : undefined);

async function attempt<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch (e) {
    console.warn("[social insights]", e instanceof Error ? e.message : e);
    return undefined;
  }
}

/** Windows of at most 30 days covering since..until (Instagram limits total_value ranges to 30 days). */
function windows(since: number, until: number) {
  const out: [number, number][] = [];
  for (let s = since; s < until; s += 30 * 86_400) out.push([s, Math.min(s + 30 * 86_400, until)]);
  return out;
}

// ---------- Facebook ----------

type DayValues = { data?: { name: string; values?: { value: number | Record<string, number>; end_time?: string }[] }[] };

/** A Facebook post's format from its link: /reel/ is a Reel, /videos/ a video, anything else a post. */
const facebookKind = (url?: string | null): ContentKind => (url && /\/reels?\//.test(url) ? "reel" : url && /\/videos\//.test(url) ? "video" : "post");

async function facebookDaySum(page: string, token: string, metric: string, since: number, until: number) {
  const res = await graph<DayValues>(`${page}/insights`, { metric, period: "day", since, until, access_token: token });
  return (res.data?.[0]?.values ?? []).reduce((sum, v) => sum + (typeof v.value === "number" ? v.value : 0), 0);
}

/** The month's Facebook posts as Cream's calendar has them (published to Facebook), read back by their post ids. */
async function creamFacebookPosts(projectId: string, range: Range, token: string, fields: string) {
  const { startDate, endDate } = range;
  const { data } = await supabaseAdmin
    .from("social_posts")
    .select("caption, scheduled_date, scheduled_time, platforms, workflow_status, publish_results, image_asset_url, media_urls")
    .eq("project_id", projectId)
    .gte("scheduled_date", startDate)
    .lte("scheduled_date", endDate);
  const rows = (data ?? []).filter((p) => {
    const fb = (p.publish_results as Record<string, { status?: string }> | null)?.facebook;
    const onFacebook = ((p.platforms as string[] | null) ?? []).some((x) => x.toLowerCase() === "facebook");
    return fb ? fb.status === "published" : onFacebook && p.workflow_status === "published";
  });
  type FbPost = { id: string; message?: string; permalink_url?: string; created_time: string; full_picture?: string; shares?: { count?: number }; reactions?: { summary?: { total_count?: number } }; comments?: { summary?: { total_count?: number } } };
  return Promise.all(
    rows.map(async (p, i) => {
      const result = (p.publish_results as Record<string, { id?: string; url?: string | null }> | null)?.facebook;
      const read = result?.id ? await attempt(() => graph<FbPost>(result.id!, { fields, access_token: token })) : undefined;
      return (
        read ?? {
          id: result?.id ?? `cream-${i}`,
          message: (p.caption as string | null) ?? "",
          permalink_url: result?.url ?? undefined,
          created_time: `${String(p.scheduled_date).slice(0, 10)}T${((p.scheduled_time as string | null) ?? "12:00").slice(0, 5)}:00+04:00`,
          full_picture:
            (p.image_asset_url as string | null) ||
            ((p.media_urls as { url: string; type: string }[] | null) ?? []).find((m) => m?.type === "image")?.url ||
            undefined,
        }
      );
    }),
  );
}

async function facebookRange(conn: Connection, range: Range, projectId: string): Promise<{ metrics: MonthMetrics; top: TopPost[] }> {
  if (!conn.facebook_page_id || !conn.page_token) throw new Error("No Facebook Page is chosen for this client.");
  const page = conn.facebook_page_id;
  const token = conn.page_token;
  const { since, until } = range;
  // Unique viewers can't be added up day by day: use Meta's own window that best fits the period.
  const days = Math.max(1, Math.round((until - since) / 86_400));
  const reachPeriod = days <= 1 ? "day" : days <= 7 ? "week" : "days_28";
  const [views, engagement, follows, unfollows, reach28, info] = await Promise.all([
    attempt(() => facebookDaySum(page, token, "page_media_view", since, until)),
    attempt(() => facebookDaySum(page, token, "page_post_engagements", since, until)),
    attempt(() => facebookDaySum(page, token, "page_daily_follows_unique", since, until)),
    attempt(() => facebookDaySum(page, token, "page_daily_unfollows_unique", since, until)),
    attempt(async () => {
      const res = await graph<DayValues>(`${page}/insights`, { metric: "page_total_media_view_unique", period: reachPeriod, since: until - 86_400, until, access_token: token });
      const values = res.data?.[0]?.values ?? [];
      const last = values[values.length - 1]?.value;
      return typeof last === "number" ? last : undefined;
    }),
    attempt(() => graph<{ followers_count?: number; fan_count?: number }>(page, { fields: "followers_count,fan_count", access_token: token })),
  ]);

  type FbPost = {
    id: string;
    message?: string;
    permalink_url?: string;
    created_time: string;
    full_picture?: string;
    shares?: { count?: number };
    reactions?: { summary?: { total_count?: number } };
    comments?: { summary?: { total_count?: number } };
  };
  const fields = "id,message,permalink_url,created_time,full_picture,shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)";
  const listPosts = (edge: string) =>
    attempt(async () => (await graph<{ data?: FbPost[] }>(`${page}/${edge}`, { fields, since, until, limit: 100, access_token: token })).data ?? []);
  // published_posts is the Page's own posts; fall back to /posts. If both fail the count is unknown, not zero.
  // Listing a Page's posts needs pages_read_user_content. Without it, read the posts Cream published there one by one.
  const listed = (await listPosts("published_posts")) ?? (await listPosts("posts")) ?? (await creamFacebookPosts(projectId, range, token, fields));
  const posts = listed ?? [];
  const top = await Promise.all(
    posts.slice(0, 30).map(async (p) => {
      const postViews = await attempt(async () => {
        const res = await graph<DayValues>(`${p.id}/insights`, { metric: "post_media_view", access_token: token });
        const v = res.data?.[0]?.values?.[0]?.value;
        return typeof v === "number" ? v : undefined;
      });
      return {
        id: p.id,
        url: p.permalink_url ?? null,
        caption: (p.message ?? "").slice(0, 160),
        image: p.full_picture ?? null,
        date: p.created_time,
        views: postViews ?? null,
        engagement: (p.reactions?.summary?.total_count ?? 0) + (p.comments?.summary?.total_count ?? 0) + (p.shares?.count ?? 0),
        kind: facebookKind(p.permalink_url),
      } satisfies TopPost;
    }),
  );
  top.sort((a, b) => (b.views ?? -1) - (a.views ?? -1) || (b.engagement ?? 0) - (a.engagement ?? 0));
  return {
    metrics: {
      views,
      reach: reach28,
      engagement,
      engagement_rate: rate(engagement, reach28),
      follows,
      unfollows,
      net_followers: follows != null ? follows - (unfollows ?? 0) : undefined,
      followers_total: info?.followers_count ?? info?.fan_count,
      posts: listed ? posts.length : undefined,
    },
    top: top.slice(0, 12),
  };
}

// ---------- Instagram ----------

type TotalValue = {
  data?: { name: string; total_value?: { value?: number; breakdowns?: { results?: { dimension_values?: string[]; value?: number }[] }[] } }[];
};

async function instagramTotals(ig: string, token: string, metric: string, since: number, until: number, breakdown?: string) {
  let total = 0;
  const parts: Record<string, number> = {};
  for (const [s, u] of windows(since, until)) {
    const res = await graph<TotalValue>(`${ig}/insights`, { metric, period: "day", metric_type: "total_value", since: s, until: u, breakdown, access_token: token });
    const tv = res.data?.[0]?.total_value;
    total += tv?.value ?? 0;
    for (const r of tv?.breakdowns?.[0]?.results ?? []) {
      const key = r.dimension_values?.[0] ?? "";
      parts[key] = (parts[key] ?? 0) + (r.value ?? 0);
    }
  }
  return { total, parts };
}

async function instagramRange(conn: Connection, range: Range): Promise<{ metrics: MonthMetrics; top: TopPost[] }> {
  if (!conn.instagram_id || !conn.page_token) throw new Error("No Instagram account is linked to this client's Facebook Page.");
  const ig = conn.instagram_id;
  const token = conn.page_token;
  const { since, until } = range;
  const [reach, views, engagement, profileTaps, followFlow, info] = await Promise.all([
    attempt(async () => (await instagramTotals(ig, token, "reach", since, until)).total),
    attempt(async () => (await instagramTotals(ig, token, "views", since, until)).total),
    attempt(async () => (await instagramTotals(ig, token, "total_interactions", since, until)).total),
    attempt(async () => (await instagramTotals(ig, token, "profile_links_taps", since, until)).total),
    attempt(async () => (await instagramTotals(ig, token, "follows_and_unfollows", since, until, "follow_type")).parts),
    attempt(() => graph<{ followers_count?: number }>(ig, { fields: "followers_count", access_token: token })),
  ]);
  const follows = followFlow ? (followFlow.FOLLOWER ?? 0) : undefined;
  const unfollows = followFlow ? (followFlow.NON_FOLLOWER ?? 0) : undefined;

  type IgMedia = { id: string; caption?: string; permalink?: string; timestamp: string; media_url?: string; thumbnail_url?: string; media_type?: string; media_product_type?: string };
  const media =
    (await attempt(async () =>
      (
        await graph<{ data?: IgMedia[] }>(`${ig}/media`, {
          fields: "id,caption,permalink,timestamp,media_url,thumbnail_url,media_type,media_product_type",
          since,
          until,
          limit: 100,
          access_token: token,
        })
      ).data ?? [],
    )) ?? [];
  const top = await Promise.all(
    media.slice(0, 30).map(async (m) => {
      const stats = await attempt(async () => {
        const res = await graph<{ data?: { name: string; values?: { value: number }[] }[] }>(`${m.id}/insights`, { metric: "views,total_interactions", access_token: token });
        const get = (name: string) => res.data?.find((d) => d.name === name)?.values?.[0]?.value;
        return { views: get("views"), engagement: get("total_interactions") };
      });
      return {
        id: m.id,
        url: m.permalink ?? null,
        caption: (m.caption ?? "").slice(0, 160),
        image: m.media_type === "VIDEO" ? (m.thumbnail_url ?? null) : (m.media_url ?? m.thumbnail_url ?? null),
        date: m.timestamp,
        views: stats?.views ?? null,
        engagement: stats?.engagement ?? null,
        kind: (m.media_product_type === "REELS" ? "reel" : m.media_product_type === "STORY" ? "story" : m.media_type === "CAROUSEL_ALBUM" ? "carousel" : m.media_type === "VIDEO" ? "video" : "post") as ContentKind,
      } satisfies TopPost;
    }),
  );
  top.sort((a, b) => (b.views ?? -1) - (a.views ?? -1) || (b.engagement ?? 0) - (a.engagement ?? 0));
  return {
    metrics: {
      views,
      reach,
      engagement,
      engagement_rate: rate(engagement, reach),
      follows,
      unfollows,
      net_followers: follows != null ? follows - (unfollows ?? 0) : undefined,
      followers_total: info?.followers_count,
      profile_taps: profileTaps,
      posts: media.length,
    },
    top: top.slice(0, 12),
  };
}

// ---------- YouTube ----------

export async function youtubeToken(conn: Connection) {
  const expires = conn.token_expires_at ? new Date(conn.token_expires_at).getTime() : 0;
  if (conn.user_token && expires - Date.now() > 5 * 60_000) return conn.user_token;
  if (!conn.refresh_token) throw new Error("The YouTube sign-in has expired. Reconnect it in the Settings tab.");
  const next = await refreshYoutubeToken(conn.refresh_token);
  await supabaseAdmin.from("social_connections").update({ user_token: next.accessToken, token_expires_at: next.expiresAt, updated_at: new Date().toISOString() }).eq("id", conn.id);
  return next.accessToken;
}

async function youtubeRange(conn: Connection, range: Range): Promise<{ metrics: MonthMetrics; top: TopPost[] }> {
  const token = await youtubeToken(conn);
  const { startDate, endDate } = range;
  const headers = { Authorization: `Bearer ${token}` };
  const report = async (params: Record<string, string>) => {
    const q = new URLSearchParams({ ids: "channel==MINE", startDate, endDate, ...params });
    const res = await fetch(`https://youtubeanalytics.googleapis.com/v2/reports?${q}`, { headers });
    const data = (await res.json().catch(() => ({}))) as { rows?: (string | number)[][]; error?: { message?: string; status?: string } };
    if (!res.ok) {
      if (res.status === 403) throw new Error("Reconnect YouTube in the Settings tab so Cream can read the channel's analytics.");
      throw new Error(data.error?.message ?? `YouTube returned ${res.status}`);
    }
    return data.rows ?? [];
  };
  const [totals] = await report({ metrics: "views,estimatedMinutesWatched,likes,comments,shares,subscribersGained,subscribersLost" });
  const [views, minutes, likes, comments, shares, gained, lost] = (totals ?? []).map(Number);
  // Top videos are the ones published this month (from the uploads playlist), ranked by their views in the month.
  type Upload = { contentDetails?: { videoId?: string; videoPublishedAt?: string }; snippet?: { title?: string; thumbnails?: { medium?: { url?: string } } } };
  const uploads =
    (await attempt(async () => {
      const ch = await fetch("https://www.googleapis.com/youtube/v3/channels?part=contentDetails&mine=true", { headers });
      const playlist = ((await ch.json()) as { items?: { contentDetails?: { relatedPlaylists?: { uploads?: string } } }[] }).items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
      if (!playlist) return [];
      const res = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&maxResults=50&playlistId=${playlist}`, { headers });
      return ((await res.json()) as { items?: Upload[] }).items ?? [];
    })) ?? [];
  const inMonth = uploads.filter((u) => {
    const day = u.contentDetails?.videoPublishedAt?.slice(0, 10) ?? "";
    return day >= startDate && day <= endDate && u.contentDetails?.videoId;
  });
  const ids = inMonth.map((u) => u.contentDetails!.videoId!);
  const perVideo = ids.length ? ((await attempt(() => report({ metrics: "views,likes,comments", dimensions: "video", filters: `video==${ids.join(",")}`, sort: "-views", maxResults: "50" }))) ?? []) : [];
  const topRows = ids
    .map((id) => {
      const row = perVideo.find((r) => String(r[0]) === id);
      return [id, Number(row?.[1] ?? 0), Number(row?.[2] ?? 0), Number(row?.[3] ?? 0)] as [string, number, number, number];
    })
    .sort((x, y) => y[1] - x[1])
    .slice(0, 5);
  const details = inMonth.map((u) => ({ id: u.contentDetails!.videoId!, snippet: { title: u.snippet?.title, publishedAt: u.contentDetails?.videoPublishedAt, thumbnails: u.snippet?.thumbnails } }));
  const stats = await attempt(async () => {
    const res = await fetch("https://www.googleapis.com/youtube/v3/channels?part=statistics&mine=true", { headers });
    return ((await res.json()) as { items?: { statistics?: { subscriberCount?: string } }[] }).items?.[0]?.statistics;
  });
  const engagement = (likes ?? 0) + (comments ?? 0) + (shares ?? 0);
  return {
    metrics: {
      views,
      engagement,
      engagement_rate: rate(engagement, views),
      follows: gained,
      unfollows: lost,
      net_followers: gained != null ? gained - (lost ?? 0) : undefined,
      followers_total: stats?.subscriberCount ? Number(stats.subscriberCount) : undefined,
      watch_minutes: minutes,
      posts: uploads.length ? inMonth.length : undefined,
    },
    top: topRows.map((r) => {
      const d = details.find((v) => v.id === String(r[0]));
      return {
        id: String(r[0]),
        url: `https://www.youtube.com/watch?v=${r[0]}`,
        caption: d?.snippet?.title ?? "",
        image: d?.snippet?.thumbnails?.medium?.url ?? null,
        date: d?.snippet?.publishedAt ?? "",
        views: Number(r[1]),
        engagement: Number(r[2]) + Number(r[3]),
      };
    }),
  };
}

// ---------- Saving ----------

/** The platforms a client's report covers: assigned to the calendar and connected. */
export async function reportPlatforms(projectId: string) {
  const [{ data: project }, { data: conns }] = await Promise.all([
    supabaseAdmin.from("social_projects").select("platforms").eq("id", projectId).maybeSingle(),
    supabaseAdmin
      .from("social_connections")
      .select("id, provider, facebook_page_id, page_token, instagram_id, account_id, user_token, token_expires_at, refresh_token")
      .eq("project_id", projectId),
  ]);
  const assigned = new Set(((project?.platforms as string[] | null) ?? []).map((p) => p.toLowerCase()));
  const byProvider = new Map(((conns ?? []) as Connection[]).map((c) => [c.provider, c]));
  const out: { platform: ReportedPlatform; conn: Connection }[] = [];
  const meta = byProvider.get("meta");
  if (assigned.has("facebook") && meta?.facebook_page_id) out.push({ platform: "facebook", conn: meta });
  if (assigned.has("instagram") && meta?.instagram_id) out.push({ platform: "instagram", conn: meta });
  const yt = byProvider.get("youtube");
  if (assigned.has("youtube") && yt?.account_id) out.push({ platform: "youtube", conn: yt });
  const tt = byProvider.get("tiktok");
  if (assigned.has("tiktok") && tt?.account_id) out.push({ platform: "tiktok", conn: tt });
  return out;
}

const PULL: Partial<Record<ReportedPlatform, (conn: Connection, range: Range, projectId: string) => Promise<{ metrics: MonthMetrics; top: TopPost[] }>>> = {
  facebook: facebookRange,
  instagram: instagramRange,
  youtube: (conn, range) => youtubeRange(conn, range),
};

/** Live figures for any period (the Analytics tab). Nothing is saved. */
export async function rangeFigures(projectId: string, from: string, to: string) {
  const platforms = await reportPlatforms(projectId);
  const range = dayRange(from, to);
  return Promise.all(
    platforms.map(async ({ platform, conn }) => {
      const pull = PULL[platform];
      if (!pull) return { platform, metrics: {} as MonthMetrics, top_posts: [] as TopPost[], error: "TikTok figures arrive once TikTok approves Cream's analytics permissions." };
      try {
        const r = await pull(conn, range, projectId);
        return { platform, metrics: r.metrics, top_posts: r.top, error: null as string | null };
      } catch (e) {
        return { platform, metrics: {} as MonthMetrics, top_posts: [] as TopPost[], error: e instanceof Error ? e.message : "Couldn't read the figures." };
      }
    }),
  );
}

/** Pulls and saves one month for every reported platform of a client. */
export async function refreshMonth(projectId: string, month: string) {
  const platforms = await reportPlatforms(projectId);
  const results = await Promise.all(
    platforms.map(async ({ platform, conn }) => {
      const pull = PULL[platform];
      let row: { metrics: MonthMetrics; top_posts: TopPost[]; error: string | null };
      if (!pull) {
        row = { metrics: {}, top_posts: [], error: "TikTok figures arrive once TikTok approves Cream's analytics permissions." };
      } else {
        try {
          const r = await pull(conn, monthRange(month), projectId);
          row = { metrics: r.metrics, top_posts: r.top.slice(0, 5), error: null };
        } catch (e) {
          row = { metrics: {}, top_posts: [], error: e instanceof Error ? e.message : "Couldn't read the figures." };
        }
      }
      await supabaseAdmin.from("social_monthly_metrics").upsert(
        { project_id: projectId, month: `${month}-01`, platform, ...row, fetched_at: new Date().toISOString() },
        { onConflict: "project_id,month,platform" },
      );
      return { platform, ...row };
    }),
  );
  return results;
}

export async function savedMonth(projectId: string, month: string) {
  const { data } = await supabaseAdmin
    .from("social_monthly_metrics")
    .select("platform, metrics, top_posts, error, fetched_at")
    .eq("project_id", projectId)
    .eq("month", `${month}-01`);
  return (data ?? []) as { platform: ReportedPlatform; metrics: MonthMetrics; top_posts: TopPost[]; error: string | null; fetched_at: string }[];
}

/** Nightly: the current month for every active social client with a connected account, plus last month early on. */
export async function refreshAll() {
  const { data: projects } = await supabaseAdmin.from("social_projects").select("id").eq("service", "social").eq("status", "active");
  const month = currentMonth();
  const day = new Date(Date.now() + 4 * 3_600_000).getUTCDate();
  const months = day <= 3 ? [month, previousMonth(month)] : [month];
  const ids: string[] = [];
  for (const p of projects ?? []) if ((await reportPlatforms(p.id as string)).length) ids.push(p.id as string);
  // Four clients at a time keeps the run well inside the function's time limit.
  for (let i = 0; i < ids.length; i += 4) {
    await Promise.all(ids.slice(i, i + 4).map(async (id) => {
      for (const m of months) await refreshMonth(id, m);
    }));
  }
  return { clients: ids, months };
}

// ---------- Views over time (Analytics tab) ----------

export type SeriesBucket = { from: string; to: string };

/** Day, week or fortnight buckets covering from..to, so a chart has at most about 31 points. */
function buckets(from: string, to: string): SeriesBucket[] {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  const days = Math.round((end - start) / 86_400_000) + 1;
  const size = days <= 31 ? 1 : days <= 93 ? 7 : 14;
  const out: SeriesBucket[] = [];
  for (let t = start; t <= end; t += size * 86_400_000) {
    const last = Math.min(t + (size - 1) * 86_400_000, end);
    out.push({ from: new Date(t).toISOString().slice(0, 10), to: new Date(last).toISOString().slice(0, 10) });
  }
  return out;
}

const bucketOf = (list: SeriesBucket[], day: string) => list.findIndex((b) => day >= b.from && day <= b.to);

async function inBatches<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>) {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  return out;
}

async function facebookViewsSeries(conn: Connection, list: SeriesBucket[]) {
  const values = list.map(() => 0);
  const all = dayRange(list[0].from, list[list.length - 1].to);
  // Meta returns at most 93 days of daily values per request.
  for (let s = all.since; s < all.until; s += 90 * 86_400) {
    const res = await graph<DayValues>(`${conn.facebook_page_id}/insights`, { metric: "page_media_view", period: "day", since: s, until: Math.min(s + 90 * 86_400, all.until), access_token: conn.page_token ?? "" });
    for (const v of res.data?.[0]?.values ?? []) {
      if (typeof v.value !== "number" || !v.end_time) continue;
      const day = new Date(Date.parse(v.end_time) - 86_400_000).toISOString().slice(0, 10);
      const i = bucketOf(list, day);
      if (i >= 0) values[i] += v.value;
    }
  }
  return values;
}

async function instagramViewsSeries(conn: Connection, list: SeriesBucket[]) {
  return inBatches(list, 8, async (b) => {
    const r = dayRange(b.from, b.to);
    if (r.until <= r.since) return 0;
    return (await attempt(async () => (await instagramTotals(conn.instagram_id!, conn.page_token!, "views", r.since, r.until)).total)) ?? 0;
  });
}

async function youtubeViewsSeries(conn: Connection, list: SeriesBucket[]) {
  const token = await youtubeToken(conn);
  const q = new URLSearchParams({ ids: "channel==MINE", startDate: list[0].from, endDate: list[list.length - 1].to, metrics: "views", dimensions: "day", sort: "day" });
  const res = await fetch(`https://youtubeanalytics.googleapis.com/v2/reports?${q}`, { headers: { Authorization: `Bearer ${token}` } });
  const data = (await res.json().catch(() => ({}))) as { rows?: (string | number)[][] };
  const values = list.map(() => 0);
  for (const [day, views] of data.rows ?? []) {
    const i = bucketOf(list, String(day));
    if (i >= 0) values[i] += Number(views) || 0;
  }
  return values;
}

/** Views per day (or per week or fortnight for long periods) for each connected platform. */
export async function rangeSeries(projectId: string, from: string, to: string) {
  const list = buckets(from, to);
  const platforms = await reportPlatforms(projectId);
  const series: Partial<Record<ReportedPlatform, number[]>> = {};
  await Promise.all(
    platforms.map(async ({ platform, conn }) => {
      const pull =
        platform === "facebook" && conn.facebook_page_id && conn.page_token
          ? facebookViewsSeries
          : platform === "instagram" && conn.instagram_id && conn.page_token
            ? instagramViewsSeries
            : platform === "youtube"
              ? youtubeViewsSeries
              : null;
      if (!pull) return;
      const values = await attempt(() => pull(conn, list));
      if (values) series[platform] = values;
    }),
  );
  return { buckets: list, series };
}

// ---------- Analytics tab: breakdowns (Meta's "Content overview") ----------

export type Breakdown = { kind: "ads" | "followers"; a: number; b: number; series: { a: number[]; b: number[] } };
export type TypeTotals = Partial<Record<"post" | "carousel" | "reel" | "story" | "live", { views?: number; interactions?: number; reach?: number }>>;

/** Facebook Page views split by a breakdown dimension (is_from_ads or is_from_followers), per bucket and in total. */
async function facebookViewsSplit(conn: Connection, list: SeriesBucket[], breakdown: "is_from_ads" | "is_from_followers"): Promise<Breakdown | undefined> {
  const a = list.map(() => 0);
  const b = list.map(() => 0);
  const all = dayRange(list[0].from, list[list.length - 1].to);
  let seen = false;
  for (let s = all.since; s < all.until; s += 90 * 86_400) {
    const res = await graph<DayValues>(`${conn.facebook_page_id}/insights`, {
      metric: "page_media_view",
      period: "day",
      breakdown,
      since: s,
      until: Math.min(s + 90 * 86_400, all.until),
      access_token: conn.page_token ?? "",
    });
    for (const v of res.data?.[0]?.values ?? []) {
      if (!v.end_time || typeof v.value !== "object" || v.value === null) continue;
      seen = true;
      const day = new Date(Date.parse(v.end_time) - 86_400_000).toISOString().slice(0, 10);
      const i = bucketOf(list, day);
      if (i < 0) continue;
      for (const [key, value] of Object.entries(v.value)) {
        // "1"/"true" is the ads (or followers) share; everything else is organic (or non-followers).
        const yes = /^(1|true|yes)$/i.test(key);
        if (yes) b[i] += Number(value) || 0;
        else a[i] += Number(value) || 0;
      }
    }
  }
  if (!seen) return undefined;
  const sum = (x: number[]) => x.reduce((t, n) => t + n, 0);
  // a = organic / non-followers, b = ads / followers
  return { kind: breakdown === "is_from_ads" ? "ads" : "followers", a: sum(a), b: sum(b), series: { a, b } };
}

/** Instagram views per bucket split by follower type, and the period's totals by content type. */
async function instagramSplit(conn: Connection, list: SeriesBucket[]) {
  const ig = conn.instagram_id!;
  const token = conn.page_token!;
  const followers = await attempt(async () => {
    const rows = await inBatches(list, 8, async (bucket) => {
      const r = dayRange(bucket.from, bucket.to);
      if (r.until <= r.since) return { FOLLOWER: 0, NON_FOLLOWER: 0 } as Record<string, number>;
      return (await instagramTotals(ig, token, "views", r.since, r.until, "follower_type")).parts;
    });
    const f = rows.map((p) => p.FOLLOWER ?? 0);
    const n = rows.map((p) => p.NON_FOLLOWER ?? 0);
    const sum = (x: number[]) => x.reduce((t, v) => t + v, 0);
    return sum(f) + sum(n) > 0 ? ({ kind: "followers", a: sum(n), b: sum(f), series: { a: n, b: f } } satisfies Breakdown) : undefined;
  });
  const all = dayRange(list[0].from, list[list.length - 1].to);
  const byType = async (metric: string) => (await instagramTotals(ig, token, metric, all.since, all.until, "media_product_type")).parts;
  const [views, interactions, reach] = await Promise.all([attempt(() => byType("views")), attempt(() => byType("total_interactions")), attempt(() => byType("reach"))]);
  const types: TypeTotals = {};
  const map: Record<string, keyof TypeTotals> = { POST: "post", CAROUSEL_CONTAINER: "carousel", AD: "post", REEL: "reel", STORY: "story" };
  for (const [source, values] of [["views", views], ["interactions", interactions], ["reach", reach]] as const) {
    for (const [key, value] of Object.entries(values ?? {})) {
      const t = map[key];
      if (!t) continue;
      types[t] = { ...(types[t] ?? {}), [source]: ((types[t]?.[source] as number | undefined) ?? 0) + value };
    }
  }
  return { followers, types: Object.keys(types).length ? types : undefined };
}

/**
 * Facebook views and interactions by format (Posts, Stories, Reels, Live). Meta's Page insights
 * have no content-type breakdown, so each item's own post_media_view is added up, as Meta Business
 * Suite's Content overview does.
 */
async function facebookTypes(conn: Connection, from: string, to: string): Promise<{ types?: TypeTotals; problems: string[] }> {
  const page = conn.facebook_page_id!;
  const token = conn.page_token!;
  const { since, until } = dayRange(from, to);
  type Item = { kind: keyof TypeTotals; postId: string; interactions?: number };
  const items = new Map<string, Item>();
  const inRange = (t?: string) => {
    const at = t ? Date.parse(t) / 1000 : NaN;
    return at >= since && at < until;
  };
  /** Every page of an edge, up to 500 items. */
  async function list<T>(edge: string, params: Record<string, string | number>) {
    const out: T[] = [];
    let after: string | undefined;
    for (let i = 0; i < 5; i++) {
      const res = await graph<{ data?: T[]; paging?: { cursors?: { after?: string }; next?: string } }>(`${page}/${edge}`, { ...params, limit: 100, access_token: token, ...(after ? { after } : {}) });
      out.push(...(res.data ?? []));
      after = res.paging?.next ? res.paging.cursors?.after : undefined;
      if (!after) break;
    }
    return out;
  }

  const problems: string[] = [];
  /** Like attempt(), but keeps Meta's reason so the tab can say why a format is missing. */
  const note = async <T,>(label: string, fn: () => Promise<T>) => {
    try {
      return await fn();
    } catch (e) {
      problems.push(`${label}: ${e instanceof Error ? e.message : String(e)}`);
      return undefined;
    }
  };
  const [stories, reels, lives, posts] = await Promise.all([
    note("Stories", () => list<{ post_id?: string; creation_time?: string; status?: string }>("stories", { since, until })),
    note("Reels", () => list<{ id: string; post_id?: string; created_time?: string }>("video_reels", { fields: "id,post_id,created_time", since, until })),
    note("Live", () => list<{ id: string; creation_time?: string; video?: { id: string } }>("live_videos", { fields: "id,creation_time,video{id}", since, until })),
    note("Posts", () =>
      list<{ id: string; created_time?: string; permalink_url?: string; shares?: { count?: number }; reactions?: { summary?: { total_count?: number } }; comments?: { summary?: { total_count?: number } } }>(
        "published_posts",
        { fields: "id,created_time,permalink_url,shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)", since, until },
      ),
    ),
  ]);
  // Without the Page's own post list the Posts figure would be a guess, so show no formats at all.
  if (!posts) return { problems };

  // Story times come back as Unix seconds (as a string) or as an ISO date.
  const storyTime = (t?: string) => (t && /^\d+$/.test(t) ? new Date(Number(t) * 1000).toISOString() : t);
  for (const st of stories ?? []) if (st.post_id && inRange(storyTime(st.creation_time))) items.set(st.post_id, { kind: "story", postId: st.post_id });
  for (const r of reels ?? []) if (inRange(r.created_time)) items.set(r.post_id ?? `${page}_${r.id}`, { kind: "reel", postId: r.post_id ?? `${page}_${r.id}` });
  for (const l of lives ?? []) if (l.video?.id && inRange(l.creation_time)) items.set(`${page}_${l.video.id}`, { kind: "live", postId: `${page}_${l.video.id}` });
  for (const p of posts ?? []) {
    const interactions = (p.reactions?.summary?.total_count ?? 0) + (p.comments?.summary?.total_count ?? 0) + (p.shares?.count ?? 0);
    const known = items.get(p.id);
    if (known) {
      known.interactions = interactions;
      continue;
    }
    const kind = facebookKind(p.permalink_url);
    items.set(p.id, { kind: kind === "reel" ? "reel" : "post", postId: p.id, interactions });
  }

  const totals: TypeTotals = {};
  let read = 0;
  let viewError: string | undefined;
  await inBatches([...items.values()], 25, async (item) => {
    let views: number | undefined;
    try {
      const res = await graph<DayValues>(`${item.postId}/insights`, { metric: "post_media_view", access_token: token });
      const v = res.data?.[0]?.values?.[0]?.value;
      views = typeof v === "number" ? v : undefined;
    } catch (e) {
      viewError ??= e instanceof Error ? e.message : String(e);
    }
    if (views != null) read++;
    const t = (totals[item.kind] ??= {});
    if (views != null) t.views = (t.views ?? 0) + views;
    if (item.interactions != null) t.interactions = (t.interactions ?? 0) + item.interactions;
  });
  // Items listed but no views readable: the figures would all be 0, which is wrong, so show none.
  if (items.size && !read) return { problems: [...problems, `Views per post: ${viewError ?? "Meta returned no views for any post"}`] };
  // Every format is listed (zero when nothing was posted), so the tabs show 0 rather than "–".
  for (const k of ["post", "story", "reel", "live"] as const) totals[k] ??= { views: 0, interactions: 0 };
  return { types: totals, problems };
}

/**
 * The extras the Analytics tab shows per platform: views by organic/ads and followers/non-followers
 * (where Meta provides them), per bucket for the chart and in total, and Instagram totals by content type.
 */
export async function rangeDetail(projectId: string, from: string, to: string) {
  const list = buckets(from, to);
  const platforms = await reportPlatforms(projectId);
  const out: Partial<Record<ReportedPlatform, { breakdowns: Breakdown[]; types?: TypeTotals; problems?: string[] }>> = {};
  await Promise.all(
    platforms.map(async ({ platform, conn }) => {
      if (platform === "facebook" && conn.facebook_page_id && conn.page_token) {
        const [ads, followers, types] = await Promise.all([
          attempt(() => facebookViewsSplit(conn, list, "is_from_ads")),
          attempt(() => facebookViewsSplit(conn, list, "is_from_followers")),
          attempt(() => facebookTypes(conn, from, to)),
        ]);
        out.facebook = { breakdowns: [ads, followers].filter((x): x is Breakdown => Boolean(x)), types: types?.types, problems: types?.problems };
      }
      if (platform === "instagram" && conn.instagram_id && conn.page_token) {
        const r = await instagramSplit(conn, list);
        out.instagram = { breakdowns: r.followers ? [r.followers] : [], types: r.types };
      }
    }),
  );
  return out;
}
