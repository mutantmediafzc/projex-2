import { createHmac, timingSafeEqual } from "crypto";

/**
 * Server-only: Facebook Login for the Meta app that publishes to client Facebook Pages and Instagram
 * professional accounts. Needs META_APP_ID and META_APP_SECRET (Cream's Meta app, not a client's).
 */

export const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v24.0";
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;
// Cream's Meta app ("Cream", Mutant Media business). The ID and login configuration are public values;
// only META_APP_SECRET has to be set in Vercel.
const appId = () => process.env.META_APP_ID || "1880960623238128";
const loginConfigId = () => process.env.META_LOGIN_CONFIG_ID || "1196826373001340";
const appSecret = () => process.env.META_APP_SECRET ?? "";
export const metaConfigured = () => Boolean(appId() && appSecret());

const SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "business_management",
  "instagram_basic",
  "instagram_content_publish",
  "instagram_manage_comments",
];

const sign = (v: string) => createHmac("sha256", appSecret()).update(`social:${v}`).digest("base64url");
export const metaRedirectUri = (origin: string) => `${origin}/api/social-media/meta/callback`;

export function metaAuthUrl(projectId: string, userId: string, origin: string) {
  const payload = Buffer.from(JSON.stringify({ p: projectId, u: userId, t: Date.now() })).toString("base64url");
  const params = new URLSearchParams({
    client_id: appId(),
    redirect_uri: metaRedirectUri(origin),
    response_type: "code",
    // Facebook Login for Business apps take their permissions from a login configuration, not `scope`.
    ...(loginConfigId() ? { config_id: loginConfigId(), override_default_response_type: "true" } : { scope: SCOPES.join(",") }),
    state: `${payload}.${sign(payload)}`,
  });
  return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${params}`;
}

export function readMetaState(state: string | null): { p: string; u: string } | null {
  const [payload, signature] = (state ?? "").split(".");
  if (!payload || !signature) return null;
  const a = Buffer.from(sign(payload));
  const b = Buffer.from(signature);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as { p: string; u: string; t: number };
  if (Date.now() - data.t > 15 * 60_000) return null;
  return { p: data.p, u: data.u };
}

type GraphError = { error?: { message?: string; error_user_msg?: string; code?: number; error_subcode?: number } };

/** A Meta error with its code, so callers can tell a temporary limit from a real failure. */
export class MetaError extends Error {
  constructor(message: string, public code?: number, public subcode?: number) {
    super(message);
  }
}

/**
 * Meta's request limits (app, user, Page, Instagram account): temporary, they lift on their own within the hour.
 * https://developers.facebook.com/docs/graph-api/overview/rate-limiting
 */
const LIMIT_CODES = [4, 17, 32, 613, 80001, 80002, 80004, 80005, 80006, 80008, 80014];
export function isRateLimit(error: unknown) {
  if (error instanceof MetaError && error.code !== undefined && LIMIT_CODES.includes(error.code)) return true;
  return error instanceof Error && /request limit|rate limit|too many calls|limit reached/i.test(error.message);
}

/** A Graph API call; throws Meta's own message on failure. */
export async function graph<T>(path: string, params: Record<string, string | number | boolean | undefined> = {}, method: "GET" | "POST" | "DELETE" = "GET"): Promise<T> {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]));
  const url = `${GRAPH}/${path.replace(/^\//, "")}`;
  const res = method === "POST" ? await fetch(url, { method: "POST", body: query }) : await fetch(`${url}?${query}`, { method });
  const data = (await res.json().catch(() => ({}))) as T & GraphError;
  if (!res.ok || (data as GraphError).error) {
    const e = (data as GraphError).error;
    throw new MetaError(e?.error_user_msg || e?.message || `Meta returned ${res.status}`, e?.code, e?.error_subcode);
  }
  return data;
}

export type PageOption = { id: string; name: string; token: string; instagram: { id: string; username: string } | null };

/** Code from the login -> long-lived user token -> every Page it manages, each with a page token and linked Instagram. */
export async function exchangeCode(code: string, origin: string) {
  const short = await graph<{ access_token: string }>("oauth/access_token", { client_id: appId(), client_secret: appSecret(), redirect_uri: metaRedirectUri(origin), code });
  const long = await graph<{ access_token: string; expires_in?: number }>("oauth/access_token", {
    grant_type: "fb_exchange_token",
    client_id: appId(),
    client_secret: appSecret(),
    fb_exchange_token: short.access_token,
  });
  const me = await graph<{ name?: string }>("me", { fields: "name", access_token: long.access_token });
  const pages: PageOption[] = [];
  let next: string | undefined = "me/accounts";
  let after: string | undefined;
  for (let i = 0; next && i < 10; i++) {
    const res: { data: { id: string; name: string; access_token: string; instagram_business_account?: { id: string; username?: string } }[]; paging?: { cursors?: { after?: string }; next?: string } } = await graph(next, {
      fields: "id,name,access_token,instagram_business_account{id,username}",
      limit: 100,
      after,
      access_token: long.access_token,
    });
    for (const p of res.data) {
      pages.push({ id: p.id, name: p.name, token: p.access_token, instagram: p.instagram_business_account ? { id: p.instagram_business_account.id, username: p.instagram_business_account.username ?? "" } : null });
    }
    after = res.paging?.next ? res.paging.cursors?.after : undefined;
    next = after ? "me/accounts" : undefined;
  }
  return {
    userToken: long.access_token,
    expiresAt: long.expires_in ? new Date(Date.now() + long.expires_in * 1000).toISOString() : null,
    accountName: me.name ?? null,
    pages,
  };
}
