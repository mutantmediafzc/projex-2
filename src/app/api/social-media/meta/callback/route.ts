import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { exchangeCode, readMetaState } from "@/lib/social/meta";

/** Facebook sends the person back here after they approve Cream; saves the login and the Pages it manages. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const state = readMetaState(url.searchParams.get("state"));
  const back = (projectId: string | null, note: string) =>
    NextResponse.redirect(new URL(`/social-media/${projectId ?? ""}?tab=settings&meta=${encodeURIComponent(note)}`, url.origin));
  if (!state) return back(null, "expired");
  const code = url.searchParams.get("code");
  if (!code) return back(state.p, url.searchParams.get("error_reason") === "user_denied" ? "denied" : "failed");
  try {
    const result = await exchangeCode(code, url.origin);
    const single = result.pages.length === 1 ? result.pages[0] : null;
    const { error } = await supabaseAdmin.from("social_connections").upsert(
      {
        project_id: state.p,
        provider: "meta",
        account_name: result.accountName,
        user_token: result.userToken,
        token_expires_at: result.expiresAt,
        options: result.pages,
        // With one Page there's nothing to pick; otherwise the team chooses in Settings.
        facebook_page_id: single?.id ?? null,
        facebook_page_name: single?.name ?? null,
        page_token: single?.token ?? null,
        instagram_id: single?.instagram?.id ?? null,
        instagram_username: single?.instagram?.username ?? null,
        connected_by: state.u,
        connected_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        last_error: null,
      },
      { onConflict: "project_id,provider" },
    );
    if (error) throw new Error(error.message);
    return back(state.p, result.pages.length ? "connected" : "no-pages");
  } catch (e) {
    console.error("Meta connect failed", e);
    return back(state.p, "failed");
  }
}
