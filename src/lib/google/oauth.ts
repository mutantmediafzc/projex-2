import { createHmac, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * Server-only: the one Google login Cream reads client Search Console and GA4 through
 * (Mutant's production account). Uses the same OAuth client as Google Calendar.
 */

// Google Ads (adwords) is for Performance Marketing reporting; Cream only reads campaigns and their figures.
// Business Profile (business.manage) is for posting SEO & GEO articles to clients' Google Business Profiles.
const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/webmasters.readonly", "https://www.googleapis.com/auth/analytics.readonly", "https://www.googleapis.com/auth/adwords", "https://www.googleapis.com/auth/business.manage"];
const clientId = () => process.env.GOOGLE_CALENDAR_CLIENT_ID ?? "";
const clientSecret = () => process.env.GOOGLE_CALENDAR_CLIENT_SECRET ?? "";
const sign = (v: string) => createHmac("sha256", clientSecret()).update(`seo:${v}`).digest("base64url");

export const seoRedirectUri = (origin: string) => `${origin}/api/seo/google/callback`;

export function seoAuthUrl(userId: string, origin: string, back: string) {
  const payload = Buffer.from(JSON.stringify({ u: userId, t: Date.now(), b: back })).toString("base64url");
  const params = new URLSearchParams({
    client_id: clientId(),
    redirect_uri: seoRedirectUri(origin),
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent select_account",
    state: `${payload}.${sign(payload)}`,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

export function readState(state: string | null): { u: string; b: string } | null {
  const [payload, signature] = (state ?? "").split(".");
  if (!payload || !signature) return null;
  const a = Buffer.from(sign(payload));
  const b = Buffer.from(signature);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as { u: string; t: number; b: string };
  if (Date.now() - data.t > 10 * 60_000) return null;
  return { u: data.u, b: data.b.startsWith("/") ? data.b : "/seo" };
}

async function token(body: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId(), client_secret: clientSecret(), ...body }),
  });
  const data = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; id_token?: string; scope?: string; error?: string; error_description?: string };
  if (!res.ok || !data.access_token) throw new Error(data.error_description || data.error || "Google sign-in failed.");
  return data;
}

export async function saveConnectionFromCode(code: string, origin: string, userId: string) {
  const data = await token({ grant_type: "authorization_code", code, redirect_uri: seoRedirectUri(origin) });
  if (!data.refresh_token) throw new Error("Google did not return a refresh token.");
  const claims = data.id_token ? (JSON.parse(Buffer.from(data.id_token.split(".")[1], "base64url").toString()) as { email?: string }) : {};
  const scopes = data.scope ?? "";
  if (!scopes.includes("webmasters.readonly") || !scopes.includes("analytics.readonly")) throw new Error("Tick both Search Console and Analytics when Google asks.");
  const { error } = await supabaseAdmin
    .from("seo_google_connection")
    .upsert({ id: "default", google_email: claims.email ?? "unknown", refresh_token: data.refresh_token, scopes, connected_by: userId, connected_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  cached = null;
}

let cached: { token: string; expires: number } | null = null;

/** Access token from the connected Google account, or null when nobody has connected one. */
export async function connectionAccessToken(): Promise<string | null> {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  const { data } = await supabaseAdmin.from("seo_google_connection").select("refresh_token").eq("id", "default").maybeSingle();
  if (!data?.refresh_token) return null;
  const fresh = await token({ grant_type: "refresh_token", refresh_token: data.refresh_token as string });
  cached = { token: fresh.access_token!, expires: Date.now() + (fresh.expires_in ?? 3600) * 1000 };
  return cached.token;
}

export async function connectionEmail() {
  const { data } = await supabaseAdmin.from("seo_google_connection").select("google_email, connected_at").eq("id", "default").maybeSingle();
  return data ? { email: data.google_email as string, connectedAt: data.connected_at as string } : null;
}
