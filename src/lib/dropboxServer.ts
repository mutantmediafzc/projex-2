import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * Server-only: Cream's own Dropbox connection, used to read creatives for auto-publishing.
 *
 * Mutant's Dropbox shared links are team-only: they open for a signed-in team member but give Meta, TikTok,
 * YouTube and Cream's server the Dropbox sign-in page. So a Super Admin connects a team Dropbox account once
 * (Company Settings > Integrations) and Cream downloads each file through the Dropbox API as that account
 * (sharing/get_shared_link_file), whatever the link's sharing setting.
 *
 * The app ("Cream by Mutant Media", NEXT_PUBLIC_DROPBOX_APP_KEY) allows public clients, so sign-in uses PKCE
 * and needs no app secret. The refresh token is kept in app_integrations (service role only).
 */

const appKey = () => process.env.NEXT_PUBLIC_DROPBOX_APP_KEY || "9zaqh6ael25k8n9";
const stateSecret = () => process.env.SUPABASE_SERVICE_ROLE_KEY ?? "cream";
export const dropboxRedirectUri = (origin: string) => `${origin}/api/dropbox/callback`;

const sign = (v: string) => createHmac("sha256", stateSecret()).update(`dropbox:${v}`).digest("base64url");

/** The sign-in address and the PKCE verifier, which travels inside the signed state. */
export function dropboxAuthUrl(userId: string, origin: string, back: string) {
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const payload = Buffer.from(JSON.stringify({ u: userId, t: Date.now(), b: back, v: verifier })).toString("base64url");
  const params = new URLSearchParams({
    client_id: appKey(),
    response_type: "code",
    redirect_uri: dropboxRedirectUri(origin),
    token_access_type: "offline",
    code_challenge: challenge,
    code_challenge_method: "S256",
    scope: "account_info.read files.metadata.read files.content.read sharing.read",
    state: `${payload}.${sign(payload)}`,
  });
  return `https://www.dropbox.com/oauth2/authorize?${params}`;
}

export function readDropboxState(state: string | null): { u: string; b: string; v: string } | null {
  const [payload, signature] = (state ?? "").split(".");
  if (!payload || !signature) return null;
  const a = Buffer.from(sign(payload));
  const b = Buffer.from(signature);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as { u: string; t: number; b: string; v: string };
  if (Date.now() - data.t > 15 * 60_000) return null;
  return { u: data.u, b: data.b.startsWith("/") ? data.b : "/integrations", v: data.v };
}

async function token(body: Record<string, string>) {
  const res = await fetch("https://api.dropboxapi.com/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: appKey(), ...body }),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error_description?: string; error?: string };
  if (!res.ok || !data.access_token) throw new Error(data.error_description || data.error || `Dropbox returned ${res.status}`);
  return { accessToken: data.access_token, refreshToken: data.refresh_token ?? null, expiresAt: new Date(Date.now() + (data.expires_in ?? 14_400) * 1000).toISOString() };
}

export async function connectDropbox(code: string, verifier: string, origin: string, userId: string) {
  const t = await token({ code, grant_type: "authorization_code", code_verifier: verifier, redirect_uri: dropboxRedirectUri(origin) });
  if (!t.refreshToken) throw new Error("Dropbox didn't give Cream a lasting sign-in.");
  const acct = await fetch("https://api.dropboxapi.com/2/users/get_current_account", { method: "POST", headers: { Authorization: `Bearer ${t.accessToken}` } })
    .then((r) => r.json() as Promise<{ email?: string; name?: { display_name?: string } }>)
    .catch(() => ({}) as { email?: string; name?: { display_name?: string } });
  const { error } = await supabaseAdmin.from("app_integrations").upsert({
    provider: "dropbox",
    refresh_token: t.refreshToken,
    access_token: t.accessToken,
    expires_at: t.expiresAt,
    account_label: acct.email ?? acct.name?.display_name ?? null,
    connected_by: userId,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}

export async function disconnectDropbox() {
  const { error } = await supabaseAdmin.from("app_integrations").delete().eq("provider", "dropbox");
  if (error) throw new Error(error.message);
}

export async function dropboxStatus() {
  const { data } = await supabaseAdmin.from("app_integrations").select("account_label, updated_at").eq("provider", "dropbox").maybeSingle();
  return data ? { connected: true, account: data.account_label as string | null, since: data.updated_at as string } : { connected: false, account: null, since: null };
}

async function accessToken() {
  const { data } = await supabaseAdmin.from("app_integrations").select("refresh_token, access_token, expires_at").eq("provider", "dropbox").maybeSingle();
  if (!data) return null;
  if (data.access_token && data.expires_at && new Date(data.expires_at as string).getTime() - Date.now() > 5 * 60_000) return data.access_token as string;
  const t = await token({ grant_type: "refresh_token", refresh_token: data.refresh_token as string });
  await supabaseAdmin.from("app_integrations").update({ access_token: t.accessToken, expires_at: t.expiresAt, updated_at: new Date().toISOString() }).eq("provider", "dropbox");
  return t.accessToken;
}

/** The shared link as Dropbox's API wants it: no raw/dl switches, rlkey kept. */
function sharedLink(link: string) {
  const url = new URL(link);
  url.searchParams.delete("raw");
  url.searchParams.delete("dl");
  return url.toString();
}

/**
 * Downloads a Dropbox shared-link file through the API as the connected team member.
 * Returns null when Dropbox isn't connected to Cream (callers then try the public link).
 */
export async function dropboxSharedFile(link: string, range?: string | null): Promise<Response | null> {
  const t = await accessToken();
  if (!t) return null;
  const res = await fetch("https://content.dropboxapi.com/2/sharing/get_shared_link_file", {
    method: "POST",
    // A byte range when asked (phones stream video in pieces and won't play a file served all at once).
    headers: { ...(range ? { Range: range } : {}), Authorization: `Bearer ${t}`, "Dropbox-API-Arg": JSON.stringify({ url: sharedLink(link) }).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`) },
  });
  if (!res.ok) {
    console.error("Dropbox API download failed", { status: res.status, body: (await res.text().catch(() => "")).slice(0, 300) });
    return null;
  }
  // The API answers application/octet-stream; give the file's real type from its name.
  const name = (() => {
    try {
      return JSON.parse(res.headers.get("dropbox-api-result") ?? "{}").name as string | undefined;
    } catch {
      return undefined;
    }
  })() ?? new URL(link).pathname;
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const type =
    { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", heic: "image/heic", mp4: "video/mp4", mov: "video/quicktime", m4v: "video/mp4", webm: "video/webm" }[ext] ??
    "application/octet-stream";
  const headers = new Headers(res.headers);
  headers.set("content-type", type);
  headers.set("accept-ranges", "bytes");
  return new Response(res.body, { status: res.status === 206 ? 206 : 200, headers });
}
