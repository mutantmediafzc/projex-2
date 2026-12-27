import { proxiedUrl } from "@/lib/social/media";

/**
 * Server-only: TikTok Direct Post through Cream's TikTok app (Login Kit + Content Posting API).
 * Needs TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET.
 *
 * Until TikTok audits the app, everything it posts is private to the account (SELF_ONLY) and the account
 * itself must be private. Set TIKTOK_AUDITED=true once the audit passes and posts go out public.
 * Media is pulled by TikTok from Cream's verified creamcrm.io media address (see media.ts).
 */

const OPEN = "https://open.tiktokapis.com/v2";
const clientKey = () => process.env.TIKTOK_CLIENT_KEY || "awotia1d8w78okvf";
const clientSecret = () => process.env.TIKTOK_CLIENT_SECRET ?? "";
export const tiktokConfigured = () => Boolean(clientKey() && clientSecret());
const audited = () => process.env.TIKTOK_AUDITED === "true";

const SCOPES = ["user.info.basic", "user.info.profile", "video.publish"];

export const tiktokRedirectUri = (origin: string) => `${origin}/api/social-media/tiktok/callback`;

export function tiktokAuthUrl(state: string, origin: string) {
  const params = new URLSearchParams({
    client_key: clientKey(),
    response_type: "code",
    scope: SCOPES.join(","),
    redirect_uri: tiktokRedirectUri(origin),
    state,
  });
  return `https://www.tiktok.com/v2/auth/authorize/?${params}`;
}

type TokenResponse = {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  refresh_expires_in?: number;
  open_id?: string;
  error?: string;
  error_description?: string;
};

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch(`${OPEN}/oauth/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_key: clientKey(), client_secret: clientSecret(), ...body }),
  });
  const data = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!res.ok || !data.access_token) throw new Error(data.error_description || data.error || `TikTok returned ${res.status}`);
  const now = Date.now();
  return {
    accessToken: data.access_token,
    expiresAt: new Date(now + (data.expires_in ?? 86_400) * 1000).toISOString(),
    refreshToken: data.refresh_token ?? null,
    refreshExpiresAt: data.refresh_expires_in ? new Date(now + data.refresh_expires_in * 1000).toISOString() : null,
    openId: data.open_id ?? null,
  };
}

export const exchangeTiktokCode = (code: string, origin: string) =>
  tokenRequest({ code, grant_type: "authorization_code", redirect_uri: tiktokRedirectUri(origin) });

export const refreshTiktokToken = (refreshToken: string) => tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken });

type TikTokError = { error?: { code?: string; message?: string } };

async function tt<T>(token: string, path: string, body?: unknown, method: "GET" | "POST" = "POST"): Promise<T> {
  const res = await fetch(`${OPEN}/${path.replace(/^\//, "")}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { "Content-Type": "application/json; charset=UTF-8" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & TikTokError;
  const code = data.error?.code;
  if (!res.ok || (code && code !== "ok")) {
    if (code === "unaudited_client_can_only_post_to_private_accounts") {
      throw new Error("TikTok hasn't audited Cream's app yet, so it can only post to a private TikTok account. Make the account private for now, or wait for the audit.");
    }
    throw new Error(data.error?.message || code || `TikTok returned ${res.status}`);
  }
  return data;
}

export async function tiktokProfile(token: string) {
  const data = await tt<{ data?: { user?: { open_id?: string; display_name?: string; username?: string } } }>(
    token,
    "user/info/?fields=open_id,display_name,username",
    undefined,
    "GET",
  );
  return { openId: data.data?.user?.open_id ?? null, displayName: data.data?.user?.display_name ?? null, username: data.data?.user?.username ?? null };
}

type CreatorInfo = { privacy_level_options?: string[]; comment_disabled?: boolean; duet_disabled?: boolean; stitch_disabled?: boolean; max_video_post_duration_sec?: number };

const isVideo = (url: string, type?: string) => type === "video" || /\.(mp4|mov|m4v|webm)(\?|$)/i.test(url);

/** Posts a video, or a photo post of up to 35 images. Waits up to two minutes for TikTok to finish. */
export async function publishTiktok(
  token: string,
  input: { caption: string; title: string; media: { url: string; type: "image" | "video" }[]; username: string | null },
): Promise<{ id: string; url: string | null }> {
  if (!input.media.length) throw new Error("TikTok needs a video or photos. Add the creative to the post.");
  const creator = await tt<{ data?: CreatorInfo }>(token, "post/publish/creator_info/query/", {});
  const options = creator.data?.privacy_level_options ?? [];
  const privacy = audited() && options.includes("PUBLIC_TO_EVERYONE") ? "PUBLIC_TO_EVERYONE" : "SELF_ONLY";

  const video = input.media.find((m) => isVideo(m.url, m.type));
  let publishId: string;
  if (video) {
    const res = await tt<{ data?: { publish_id?: string } }>(token, "post/publish/video/init/", {
      post_info: {
        title: input.caption.slice(0, 2200),
        privacy_level: privacy,
        disable_comment: Boolean(creator.data?.comment_disabled),
        disable_duet: Boolean(creator.data?.duet_disabled),
        disable_stitch: Boolean(creator.data?.stitch_disabled),
      },
      source_info: { source: "PULL_FROM_URL", video_url: proxiedUrl(video.url) },
    });
    publishId = res.data?.publish_id ?? "";
  } else {
    const photos = input.media.slice(0, 35);
    const res = await tt<{ data?: { publish_id?: string } }>(token, "post/publish/content/init/", {
      post_info: {
        title: input.title.slice(0, 90),
        description: input.caption.slice(0, 4000),
        privacy_level: privacy,
        disable_comment: Boolean(creator.data?.comment_disabled),
        auto_add_music: true,
      },
      source_info: { source: "PULL_FROM_URL", photo_cover_index: 0, photo_images: photos.map((p) => proxiedUrl(p.url, { jpeg: true })) },
      post_mode: "DIRECT_POST",
      media_type: "PHOTO",
    });
    publishId = res.data?.publish_id ?? "";
  }
  if (!publishId) throw new Error("TikTok didn't start the post.");

  for (let i = 0; i < 24; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const status = await tt<{ data?: { status?: string; fail_reason?: string; publicaly_available_post_id?: (string | number)[] } }>(
      token,
      "post/publish/status/fetch/",
      { publish_id: publishId },
    );
    const s = status.data?.status;
    if (s === "FAILED") throw new Error(`TikTok rejected the post: ${status.data?.fail_reason ?? "unknown reason"}.`);
    if (s === "PUBLISH_COMPLETE") {
      const postId = status.data?.publicaly_available_post_id?.[0];
      const url = postId && input.username ? `https://www.tiktok.com/@${input.username}/${video ? "video" : "photo"}/${postId}` : input.username ? `https://www.tiktok.com/@${input.username}` : null;
      return { id: String(postId ?? publishId), url };
    }
  }
  // Still processing: TikTok finishes it on its side; the account shows it shortly.
  return { id: publishId, url: input.username ? `https://www.tiktok.com/@${input.username}` : null };
}
