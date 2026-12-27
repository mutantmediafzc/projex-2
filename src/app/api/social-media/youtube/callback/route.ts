import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { readState } from "@/lib/social/state";
import { exchangeYoutubeCode, youtubeChannel } from "@/lib/social/youtube";

/** Google sends the person back here after they approve Cream; saves the YouTube channel it uploads to. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const state = readState(url.searchParams.get("state"));
  const back = (projectId: string | null, note: string) =>
    NextResponse.redirect(new URL(`/social-media/${projectId ?? ""}?tab=settings&youtube=${encodeURIComponent(note)}`, url.origin));
  if (!state) return back(null, "expired");
  const code = url.searchParams.get("code");
  if (!code) return back(state.p, url.searchParams.get("error") === "access_denied" ? "denied" : "failed");
  try {
    const token = await exchangeYoutubeCode(code, url.origin);
    if (!token.scope.includes("youtube.upload")) return back(state.p, "no-scope");
    const channel = await youtubeChannel(token.accessToken);
    if (!channel) return back(state.p, "no-channel");
    const { error } = await supabaseAdmin.from("social_connections").upsert(
      {
        project_id: state.p,
        provider: "youtube",
        user_token: token.accessToken,
        token_expires_at: token.expiresAt,
        refresh_token: token.refreshToken,
        refresh_expires_at: null,
        account_id: channel.id,
        account_label: channel.handle ?? channel.title,
        account_name: channel.title,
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
    console.error("YouTube connect failed", e);
    return back(state.p, "failed");
  }
}
