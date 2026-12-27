import { fetchFile } from "@/lib/social/media";

/**
 * Server-only: YouTube uploads through Cream's Google Cloud project ("Cream", production account),
 * using the same OAuth client as Google Calendar and the SEO reports (GOOGLE_CALENDAR_CLIENT_ID / _SECRET).
 *
 * The client signs in with the Google account that owns (or manages) the channel and picks the channel on
 * Google's screen. Uploads go out public; vertical videos of three minutes or less show as Shorts.
 */

const clientId = () => process.env.GOOGLE_CALENDAR_CLIENT_ID ?? "";
const clientSecret = () => process.env.GOOGLE_CALENDAR_CLIENT_SECRET ?? "";
export const youtubeConfigured = () => Boolean(clientId() && clientSecret());

const SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
  // Monthly report figures (views, watch time, subscribers) from the YouTube Analytics API.
  "https://www.googleapis.com/auth/yt-analytics.readonly",
];
export const youtubeRedirectUri = (origin: string) => `${origin}/api/social-media/youtube/callback`;

export function youtubeAuthUrl(state: string, origin: string) {
  const params = new URLSearchParams({
    client_id: clientId(),
    redirect_uri: youtubeRedirectUri(origin),
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    include_granted_scopes: "false",
    prompt: "consent select_account",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId(), client_secret: clientSecret(), ...body }),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; refresh_token?: string; scope?: string; error?: string; error_description?: string };
  if (!res.ok || !data.access_token) throw new Error(data.error_description || data.error || `Google returned ${res.status}`);
  return {
    accessToken: data.access_token,
    expiresAt: new Date(Date.now() + (data.expires_in ?? 3600) * 1000).toISOString(),
    refreshToken: data.refresh_token ?? null,
    refreshExpiresAt: null as string | null,
    scope: data.scope ?? "",
  };
}

export const exchangeYoutubeCode = (code: string, origin: string) =>
  tokenRequest({ code, grant_type: "authorization_code", redirect_uri: youtubeRedirectUri(origin) });

export const refreshYoutubeToken = (refreshToken: string) => tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken });

type ApiError = { error?: { message?: string; errors?: { reason?: string }[] } };

function explain(data: ApiError, status: number) {
  const reason = data.error?.errors?.[0]?.reason;
  if (reason === "quotaExceeded" || reason === "uploadLimitExceeded") return "YouTube's daily upload limit for Cream has been reached. It resets at midnight Pacific time; press Publish now then.";
  if (reason === "youtubeSignupRequired") return "That Google account has no YouTube channel. Reconnect with the account that owns the client's channel.";
  return data.error?.message || `YouTube returned ${status}`;
}

/** The channel the signed-in account (or the brand account picked on Google's screen) publishes to. */
export async function youtubeChannel(token: string) {
  const res = await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", { headers: { Authorization: `Bearer ${token}` } });
  const data = (await res.json().catch(() => ({}))) as ApiError & { items?: { id: string; snippet?: { title?: string; customUrl?: string } }[] };
  if (!res.ok) throw new Error(explain(data, res.status));
  const ch = data.items?.[0];
  if (!ch) return null;
  return { id: ch.id, title: ch.snippet?.title ?? null, handle: ch.snippet?.customUrl ?? null };
}

const isVideo = (url: string, type?: string) => type === "video" || /\.(mp4|mov|m4v|webm)(\?|$)/i.test(url);
// YouTube refuses < and > in titles and descriptions.
const clean = (s: string) => s.replace(/[<>]/g, "").trim();

/** Uploads the post's video (resumable upload) and returns its watch address. */
export async function publishYoutube(
  token: string,
  input: { title: string; description: string; media: { url: string; type: "image" | "video" }[] },
): Promise<{ id: string; url: string | null }> {
  const video = input.media.find((m) => isVideo(m.url, m.type));
  if (!video) throw new Error("YouTube needs a video. Images and carousels can't go to YouTube.");

  const file = await fetchFile(video.url);
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = file.headers.get("content-type")?.startsWith("video/") ? file.headers.get("content-type")! : "video/mp4";

  const title = clean(input.title).slice(0, 100) || "Video";
  const start = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": mime,
      "X-Upload-Content-Length": String(bytes.length),
    },
    body: JSON.stringify({
      snippet: { title, description: clean(input.description).slice(0, 5000), categoryId: "22" },
      status: { privacyStatus: "public", selfDeclaredMadeForKids: false },
    }),
  });
  if (!start.ok) throw new Error(explain((await start.json().catch(() => ({}))) as ApiError, start.status));
  const location = start.headers.get("location");
  if (!location) throw new Error("YouTube didn't start the upload.");

  const put = await fetch(location, { method: "PUT", headers: { "Content-Type": mime, "Content-Length": String(bytes.length) }, body: bytes });
  const data = (await put.json().catch(() => ({}))) as ApiError & { id?: string };
  if (!put.ok || !data.id) throw new Error(explain(data, put.status));
  return { id: data.id, url: `https://www.youtube.com/watch?v=${data.id}` };
}

export async function deleteYoutubeVideo(token: string, id: string) {
  const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?id=${encodeURIComponent(id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok && res.status !== 404) throw new Error(explain((await res.json().catch(() => ({}))) as ApiError, res.status));
}
