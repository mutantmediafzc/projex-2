import { createHmac, timingSafeEqual } from "crypto";

/** Server-only: signed OAuth `state` for the LinkedIn and TikTok sign-ins (project, user, time). */

const secret = () => process.env.SOCIAL_STATE_SECRET || process.env.CRON_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const sign = (v: string) => createHmac("sha256", secret()).update(`social-state:${v}`).digest("base64url");

export function makeState(projectId: string, userId: string) {
  const payload = Buffer.from(JSON.stringify({ p: projectId, u: userId, t: Date.now() })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function readState(state: string | null): { p: string; u: string } | null {
  const [payload, signature] = (state ?? "").split(".");
  if (!payload || !signature) return null;
  const a = Buffer.from(sign(payload));
  const b = Buffer.from(signature);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as { p: string; u: string; t: number };
  if (Date.now() - data.t > 15 * 60_000) return null;
  return { p: data.p, u: data.u };
}

/** Signs a media address so the public media route only serves files Cream asked for. */
export function signMedia(value: string) {
  return createHmac("sha256", secret()).update(`social-media:${value}`).digest("base64url").slice(0, 32);
}
