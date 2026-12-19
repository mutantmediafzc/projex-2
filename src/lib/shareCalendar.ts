import { supabaseAdmin } from "@/lib/supabaseAdmin";

export type SharedLink = { id: string; project_id: string; expires_at: string | null };

/** Finds a share link by token. Returns an error message for unknown or expired links. */
export async function findShareLink(token: string): Promise<{ link: SharedLink | null; error: string | null; status: number }> {
  if (!token || token.length < 10) return { link: null, error: "This link isn't valid.", status: 404 };
  const { data } = await supabaseAdmin.from("social_public_links").select("id, project_id, expires_at").eq("token", token).maybeSingle();
  if (!data) return { link: null, error: "This link isn't valid. Ask your account manager for a new one.", status: 404 };
  if (data.expires_at && new Date(data.expires_at) < new Date()) {
    return { link: null, error: "This link has been turned off. Ask your account manager for a new one.", status: 410 };
  }
  return { link: data, error: null, status: 200 };
}
