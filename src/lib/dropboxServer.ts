import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { DROPBOX_APP_KEY } from "@/lib/dropboxApp";

/**
 * Server-only: Cream's own Dropbox connection, used to read creatives for auto-publishing.
 *
 * Mutant's Dropbox shared links are team-only: they open for a signed-in team member but give Meta, TikTok,
 * YouTube and Cream's server the Dropbox sign-in page. So a Super Admin connects a team Dropbox account once
 * (Company Settings > Integrations) and Cream downloads each file through the Dropbox API as that account
 * (sharing/get_shared_link_file), whatever the link's sharing setting.
 *
 * The app ("Cream by Mutant Media X Drive", src/lib/dropboxApp.ts) allows public clients, so sign-in uses PKCE
 * and needs no app secret. The refresh token is kept in app_integrations (service role only).
 */

const appKey = () => DROPBOX_APP_KEY;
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
    // Write scopes: the archive job moves published creatives older than 3 months from Cream's storage into Dropbox.
    scope: "account_info.read files.metadata.read files.content.read files.content.write sharing.read sharing.write",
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

/** Dropbox's API-Arg header has to be ASCII: other characters go as \\u escapes. */
const apiArg = (v: unknown) => JSON.stringify(v).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

/** The connection was made before Cream asked for write access: a Super Admin reconnects Dropbox once. */
export class DropboxNeedsReconnect extends Error {}

async function dropboxCall<T>(url: string, t: string, init: { arg?: unknown; json?: unknown; body?: Buffer; root?: string }): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${t}` };
  if (init.root) headers["Dropbox-API-Path-Root"] = JSON.stringify({ ".tag": "root", root: init.root });
  if (init.arg !== undefined) headers["Dropbox-API-Arg"] = apiArg(init.arg);
  headers["Content-Type"] = init.body ? "application/octet-stream" : "application/json";
  // RPC calls with no arguments still need a JSON body: "null".
  const rpc = url.startsWith("https://api.dropboxapi.com/");
  const res = await fetch(url, { method: "POST", headers, body: init.body ? new Uint8Array(init.body) : init.json !== undefined ? JSON.stringify(init.json) : rpc ? "null" : undefined });
  const text = await res.text();
  if (!res.ok) {
    if (/missing_scope|insufficient_scope/.test(text)) throw new DropboxNeedsReconnect("Dropbox needs reconnecting to let Cream save files.");
    const err = new Error(`Dropbox ${res.status}: ${text.slice(0, 300)}`) as Error & { body?: string; status?: number };
    err.body = text;
    err.status = res.status;
    throw err;
  }
  return (text ? JSON.parse(text) : {}) as T;
}

const CHUNK = 100 * 1024 * 1024;

/**
 * Saves a file into the connected Dropbox and returns a link to it (raw=1, so it serves the file).
 * Files over 100 MB go up in pieces (Dropbox's single upload stops at 150 MB).
 */
export async function dropboxSaveFile(path: string, body: Buffer): Promise<string> {
  const t = await accessToken();
  if (!t) throw new Error("Dropbox isn't connected to Cream.");
  // Overwrite: the path is fixed per post and file, so a run that is retried replaces its copy instead of adding another.
  const commit = { path, mode: "overwrite", autorename: false, mute: true };
  let saved: { path_lower: string };
  if (body.length <= CHUNK) {
    saved = await dropboxCall("https://content.dropboxapi.com/2/files/upload", t, { arg: commit, body });
  } else {
    const start = await dropboxCall<{ session_id: string }>("https://content.dropboxapi.com/2/files/upload_session/start", t, { arg: { close: false }, body: body.subarray(0, CHUNK) });
    let offset = CHUNK;
    while (body.length - offset > CHUNK) {
      await dropboxCall("https://content.dropboxapi.com/2/files/upload_session/append_v2", t, { arg: { cursor: { session_id: start.session_id, offset }, close: false }, body: body.subarray(offset, offset + CHUNK) });
      offset += CHUNK;
    }
    saved = await dropboxCall("https://content.dropboxapi.com/2/files/upload_session/finish", t, { arg: { cursor: { session_id: start.session_id, offset }, commit }, body: body.subarray(offset) });
  }
  const url = new URL(await sharedLinkFor(t, saved.path_lower));
  url.searchParams.delete("dl");
  url.searchParams.set("raw", "1");
  return url.toString();
}

/** A shared link for a file: a new one, or the one it already has. */
async function sharedLinkFor(t: string, path: string, root?: string) {
  try {
    return (await dropboxCall<{ url: string }>("https://api.dropboxapi.com/2/sharing/create_shared_link_with_settings", t, { json: { path }, root })).url;
  } catch (e) {
    if (e instanceof DropboxNeedsReconnect) throw e;
    const list = await dropboxCall<{ links: { url: string }[] }>("https://api.dropboxapi.com/2/sharing/list_shared_links", t, { json: { path, direct_only: true }, root });
    if (!list.links[0]?.url) throw e;
    return list.links[0].url;
  }
}

// ---------- Cream's own Dropbox browser (phones: no Chooser pop-up tab) ----------

// Per connection (the access token): a reconnect to another Dropbox account gets its own team root.
let rootCache: { token: string; id: string | null; at: number } | null = null;
/** The team's root folder, so the browser shows team folders as well as the member's own (null on personal accounts). */
async function teamRoot(t: string) {
  if (rootCache && rootCache.token === t && Date.now() - rootCache.at < 60 * 60_000) return rootCache.id ?? undefined;
  const acct = await dropboxCall<{ root_info?: { root_namespace_id?: string; home_namespace_id?: string } }>("https://api.dropboxapi.com/2/users/get_current_account", t, {}).catch((e) => {
    console.error("Dropbox account lookup failed", e);
    return {} as { root_info?: { root_namespace_id?: string; home_namespace_id?: string } };
  });
  const info = acct.root_info;
  const id = info?.root_namespace_id && info.root_namespace_id !== info.home_namespace_id ? info.root_namespace_id : null;
  rootCache = { token: t, id, at: Date.now() };
  return id ?? undefined;
}

export type DropboxEntry = { name: string; path: string; folder: boolean; size?: number; modified?: string };
type RawEntry = { ".tag": string; name: string; path_lower?: string; path_display?: string; size?: number; server_modified?: string };
const toEntry = (e: RawEntry): DropboxEntry => ({ name: e.name, path: e.path_display ?? e.path_lower ?? "", folder: e[".tag"] === "folder", size: e.size, modified: e.server_modified });

async function browseToken() {
  const t = await accessToken();
  if (!t) throw new Error("Dropbox isn't connected to Cream. A Super Admin connects it in Company Settings > Integrations.");
  return { t, root: await teamRoot(t) };
}

/** One folder's contents ("" is the top), folders first, then newest files first. */
/** Runs a browse call in the team space; if Dropbox refuses that, in the member's own folders instead. */
async function inTeamSpace<T>(run: (t: string, root?: string) => Promise<T>): Promise<T> {
  const { t, root } = await browseToken();
  if (!root) return run(t);
  try {
    return await run(t, root);
  } catch (e) {
    if (e instanceof DropboxNeedsReconnect) throw e;
    // Only a refused team root falls back to the member's own folders; a missing path is a real answer.
    const body = (e as { body?: string }).body ?? "";
    if (!/invalid_root|no_permission|path_root/.test(body)) throw e;
    console.error("Dropbox team space refused; using the member's own folders", e);
    rootCache = { token: t, id: null, at: Date.now() };
    return run(t);
  }
}

export async function dropboxList(path: string, cursor?: string) {
  return inTeamSpace((t, root) => listIn(t, root, path, cursor));
}

async function listIn(t: string, root: string | undefined, path: string, cursor?: string) {
  const res = cursor
    ? await dropboxCall<{ entries: RawEntry[]; cursor: string; has_more: boolean }>("https://api.dropboxapi.com/2/files/list_folder/continue", t, { json: { cursor }, root })
    : await dropboxCall<{ entries: RawEntry[]; cursor: string; has_more: boolean }>("https://api.dropboxapi.com/2/files/list_folder", t, { json: { path, limit: 300 }, root });
  const entries = res.entries.filter((e) => e[".tag"] !== "deleted").map(toEntry);
  return { entries, cursor: res.cursor, hasMore: res.has_more };
}

/** Files and folders whose names match, anywhere in the Dropbox. */
export async function dropboxSearch(query: string, path?: string) {
  return inTeamSpace((t, root) => searchIn(t, root, query, path));
}

async function searchIn(t: string, root: string | undefined, query: string, path?: string) {
  const res = await dropboxCall<{ matches: { metadata: { metadata: RawEntry } }[] }>("https://api.dropboxapi.com/2/files/search_v2", t, {
    json: { query, options: { max_results: 100, file_status: "active", filename_only: true, ...(path ? { path } : {}) } },
    root,
  });
  return { entries: res.matches.map((m) => toEntry(m.metadata.metadata)), cursor: null, hasMore: false };
}

/** A small JPEG preview of an image or video. */
export async function dropboxThumbnail(path: string): Promise<Response | null> {
  const { t, root } = await browseToken();
  const res = await fetch("https://content.dropboxapi.com/2/files/get_thumbnail_v2", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${t}`,
      "Dropbox-API-Arg": apiArg({ resource: { ".tag": "path", path }, format: "jpeg", size: "w480h320", mode: "fitone_bestfit" }),
      ...(root ? { "Dropbox-API-Path-Root": JSON.stringify({ ".tag": "root", root }) } : {}),
    },
  });
  if (!res.ok) return null;
  return new Response(res.body, { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=86400" } });
}

/** Signed thumbnail address, so an <img> can load it without the viewer's sign-in token. */
export const thumbSignature = (path: string) => sign(`thumb:${path}`).slice(0, 32);
export function thumbUrl(path: string) {
  return `/api/dropbox/thumb?p=${encodeURIComponent(path)}&s=${thumbSignature(path)}`;
}

/** The picked files, each with a shared link (the same shape the Dropbox Chooser gives). */
export async function dropboxPick(paths: string[]) {
  const { t, root } = await browseToken();
  const out: { name: string; link: string; bytes: number }[] = [];
  for (const path of paths) {
    const meta = await dropboxCall<RawEntry>("https://api.dropboxapi.com/2/files/get_metadata", t, { json: { path }, root });
    out.push({ name: meta.name, link: await sharedLinkFor(t, meta.path_lower ?? path, root), bytes: meta.size ?? 0 });
  }
  return out;
}
