import { fetchFile } from "@/lib/social/media";

/**
 * Server-only: LinkedIn company Page publishing through Cream's LinkedIn app (Community Management API).
 * Needs LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET. Posts go out as the organisation; native LinkedIn
 * Articles can't be published through the API, so those stay with the team.
 */

export const LINKEDIN_VERSION = process.env.LINKEDIN_VERSION || "202607";
const API = "https://api.linkedin.com/rest";
const clientId = () => process.env.LINKEDIN_CLIENT_ID || "77kby22qke17v1";
const clientSecret = () => process.env.LINKEDIN_CLIENT_SECRET ?? "";
export const linkedinConfigured = () => Boolean(clientId() && clientSecret());

const SCOPES = ["r_organization_social", "w_organization_social", "rw_organization_admin"];

export const linkedinRedirectUri = (origin: string) => `${origin}/api/social-media/linkedin/callback`;

export function linkedinAuthUrl(state: string, origin: string) {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId(),
    redirect_uri: linkedinRedirectUri(origin),
    state,
    scope: SCOPES.join(" "),
  });
  return `https://www.linkedin.com/oauth/v2/authorization?${params}`;
}

type TokenResponse = { access_token: string; expires_in: number; refresh_token?: string; refresh_token_expires_in?: number; error_description?: string };

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId(), client_secret: clientSecret(), ...body }),
  });
  const data = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!res.ok || !data.access_token) throw new Error(data.error_description || `LinkedIn returned ${res.status}`);
  const now = Date.now();
  return {
    accessToken: data.access_token,
    expiresAt: new Date(now + data.expires_in * 1000).toISOString(),
    refreshToken: data.refresh_token ?? null,
    refreshExpiresAt: data.refresh_token_expires_in ? new Date(now + data.refresh_token_expires_in * 1000).toISOString() : null,
  };
}

export const exchangeLinkedinCode = (code: string, origin: string) =>
  tokenRequest({ grant_type: "authorization_code", code, redirect_uri: linkedinRedirectUri(origin) });

export const refreshLinkedinToken = (refreshToken: string) => tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken });

/** A versioned LinkedIn REST call; throws LinkedIn's own message on failure. */
export async function li<T>(token: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<{ data: T; headers: Headers }> {
  const res = await fetch(`${API}/${path.replace(/^\//, "")}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "LinkedIn-Version": LINKEDIN_VERSION,
      "X-Restli-Protocol-Version": "2.0.0",
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const text = await res.text();
  const data = (text ? JSON.parse(text) : {}) as T & { message?: string };
  if (!res.ok) throw new Error((data as { message?: string }).message || `LinkedIn returned ${res.status}`);
  return { data, headers: res.headers };
}

export type OrgOption = { id: string; name: string };

/** The LinkedIn Pages the signed-in person administers. */
export async function adminOrganisations(token: string): Promise<OrgOption[]> {
  const { data } = await li<{ elements?: { organization?: string; organizationTarget?: string }[] }>(
    token,
    "organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED&count=100",
  );
  const ids = [...new Set((data.elements ?? []).map((e) => (e.organization ?? e.organizationTarget ?? "").split(":").pop() ?? "").filter(Boolean))];
  const out: OrgOption[] = [];
  for (const id of ids) {
    const org = await li<{ localizedName?: string; vanityName?: string }>(token, `organizations/${id}`).then((r) => r.data).catch(() => null);
    out.push({ id, name: org?.localizedName || org?.vanityName || `LinkedIn Page ${id}` });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

const isVideo = (url: string, type?: string) => type === "video" || /\.(mp4|mov|m4v|webm)(\?|$)/i.test(url);

async function uploadImage(token: string, owner: string, url: string) {
  const { data } = await li<{ value: { uploadUrl: string; image: string } }>(token, "images?action=initializeUpload", {
    method: "POST",
    body: { initializeUploadRequest: { owner } },
  });
  const file = await fetchFile(url);
  const put = await fetch(data.value.uploadUrl, { method: "PUT", headers: { Authorization: `Bearer ${token}` }, body: await file.arrayBuffer() });
  if (!put.ok) throw new Error(`LinkedIn didn't accept the image (${put.status}).`);
  return data.value.image;
}

async function uploadVideo(token: string, owner: string, url: string) {
  const head = await fetchFile(url, { start: 0, end: 0 });
  const total = Number(head.headers.get("content-range")?.split("/").pop() || head.headers.get("content-length") || 0);
  await head.body?.cancel();
  if (!total) throw new Error("Couldn't read the video's size.");
  const { data } = await li<{ value: { uploadInstructions: { uploadUrl: string; firstByte: number; lastByte: number }[]; video: string; uploadToken?: string } }>(
    token,
    "videos?action=initializeUpload",
    { method: "POST", body: { initializeUploadRequest: { owner, fileSizeBytes: total, uploadCaptions: false, uploadThumbnail: false } } },
  );
  const parts: string[] = [];
  for (const step of data.value.uploadInstructions) {
    const chunk = await fetchFile(url, { start: step.firstByte, end: step.lastByte });
    let bytes = await chunk.arrayBuffer();
    // A server that ignores Range sends the whole file: cut the part out of it.
    if (chunk.status === 200 && bytes.byteLength > step.lastByte - step.firstByte + 1) bytes = bytes.slice(step.firstByte, step.lastByte + 1);
    const put = await fetch(step.uploadUrl, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: bytes });
    if (!put.ok) throw new Error(`LinkedIn didn't accept the video (${put.status}).`);
    parts.push(put.headers.get("etag") ?? "");
  }
  await li(token, "videos?action=finalizeUpload", {
    method: "POST",
    body: { finalizeUploadRequest: { video: data.value.video, uploadToken: data.value.uploadToken ?? "", uploadedPartIds: parts } },
  });
  // Give LinkedIn up to a minute to process it before the post is created.
  for (let i = 0; i < 12; i++) {
    const status = await li<{ status?: string }>(token, `videos/${encodeURIComponent(data.value.video)}`).then((r) => r.data.status).catch(() => null);
    if (status === "AVAILABLE") break;
    if (status === "PROCESSING_FAILED") throw new Error("LinkedIn couldn't process the video.");
    await new Promise((r) => setTimeout(r, 5000));
  }
  return data.value.video;
}

/**
 * LinkedIn's "little text" format treats | { } @ [ ] ( ) < > # \ * _ ~ as markup, so they are escaped,
 * and #words become real hashtags.
 */
function littleText(text: string) {
  return text.replace(/([\\|{}@[\]()<>#*_~])/g, "\\$1").replace(/\\#([\p{L}\p{N}_]+)/gu, "{hashtag|\\#|$1}");
}

/** Posts to the organisation's feed: text, one image, 2 to 20 images, or a video. */
export async function publishLinkedin(
  token: string,
  orgId: string,
  input: { text: string; title: string; media: { url: string; type: "image" | "video" }[] },
): Promise<{ id: string; url: string }> {
  const owner = `urn:li:organization:${orgId}`;
  const video = input.media.find((m) => isVideo(m.url, m.type));
  const images = input.media.filter((m) => !isVideo(m.url, m.type)).slice(0, 20);
  let content: Record<string, unknown> | undefined;
  if (video) content = { media: { id: await uploadVideo(token, owner, video.url), title: input.title || undefined } };
  else if (images.length > 1) {
    const ids: string[] = [];
    for (const image of images) ids.push(await uploadImage(token, owner, image.url));
    content = { multiImage: { images: ids.map((id) => ({ id })) } };
  } else if (images.length === 1) content = { media: { id: await uploadImage(token, owner, images[0].url) } };

  const { headers } = await li(token, "posts", {
    method: "POST",
    body: {
      author: owner,
      commentary: littleText(input.text),
      visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      ...(content ? { content } : {}),
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    },
  });
  const id = headers.get("x-restli-id") || headers.get("x-linkedin-id") || "";
  return { id, url: id ? `https://www.linkedin.com/feed/update/${id}/` : `https://www.linkedin.com/company/${orgId}/` };
}

export async function deleteLinkedinPost(token: string, urn: string) {
  await li(token, `posts/${encodeURIComponent(urn)}`, { method: "DELETE" });
}
