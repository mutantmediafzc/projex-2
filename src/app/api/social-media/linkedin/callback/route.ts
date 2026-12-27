import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { readState } from "@/lib/social/state";
import { adminOrganisations, exchangeLinkedinCode } from "@/lib/social/linkedin";

/** LinkedIn sends the person back here after they approve Cream; saves the login and the Pages it administers. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const state = readState(url.searchParams.get("state"));
  const back = (projectId: string | null, note: string) =>
    NextResponse.redirect(new URL(`/social-media/${projectId ?? ""}?tab=settings&linkedin=${encodeURIComponent(note)}`, url.origin));
  if (!state) return back(null, "expired");
  const code = url.searchParams.get("code");
  if (!code) return back(state.p, url.searchParams.get("error") === "user_cancelled_authorize" ? "denied" : "failed");
  try {
    const token = await exchangeLinkedinCode(code, url.origin);
    const orgs = await adminOrganisations(token.accessToken);
    const single = orgs.length === 1 ? orgs[0] : null;
    const { error } = await supabaseAdmin.from("social_connections").upsert(
      {
        project_id: state.p,
        provider: "linkedin",
        user_token: token.accessToken,
        token_expires_at: token.expiresAt,
        refresh_token: token.refreshToken,
        refresh_expires_at: token.refreshExpiresAt,
        options: orgs,
        account_id: single?.id ?? null,
        account_label: single?.name ?? null,
        connected_by: state.u,
        connected_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        last_error: null,
      },
      { onConflict: "project_id,provider" },
    );
    if (error) throw new Error(error.message);
    return back(state.p, orgs.length ? "connected" : "no-pages");
  } catch (e) {
    console.error("LinkedIn connect failed", e);
    return back(state.p, "failed");
  }
}
