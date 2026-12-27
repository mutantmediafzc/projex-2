import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { readState } from "@/lib/social/state";
import { exchangeTiktokCode, tiktokProfile } from "@/lib/social/tiktok";

/** TikTok sends the person back here after they approve Cream; saves the account it publishes to. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const state = readState(url.searchParams.get("state"));
  const back = (projectId: string | null, note: string) =>
    NextResponse.redirect(new URL(`/social-media/${projectId ?? ""}?tab=settings&tiktok=${encodeURIComponent(note)}`, url.origin));
  if (!state) return back(null, "expired");
  const code = url.searchParams.get("code");
  if (!code) return back(state.p, url.searchParams.get("error") === "access_denied" ? "denied" : "failed");
  try {
    const token = await exchangeTiktokCode(code, url.origin);
    const profile = await tiktokProfile(token.accessToken).catch(() => ({ openId: token.openId, displayName: null, username: null }));
    const { error } = await supabaseAdmin.from("social_connections").upsert(
      {
        project_id: state.p,
        provider: "tiktok",
        user_token: token.accessToken,
        token_expires_at: token.expiresAt,
        refresh_token: token.refreshToken,
        refresh_expires_at: token.refreshExpiresAt,
        account_id: profile.openId ?? token.openId,
        account_label: profile.username ?? profile.displayName,
        account_name: profile.displayName,
        options: [],
        connected_by: state.u,
        connected_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        last_error: null,
      },
      { onConflict: "project_id,provider" },
    );
    if (error) throw new Error(error.message);
    return back(state.p, "connected");
  } catch (e) {
    console.error("TikTok connect failed", e);
    return back(state.p, "failed");
  }
}
