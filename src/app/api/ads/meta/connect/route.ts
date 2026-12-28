import { NextRequest, NextResponse } from "next/server";
import { callerWithRole } from "@/lib/userRoleAccess";
import { metaAuthUrl, metaConfigured } from "@/lib/social/meta";
import { ADS_STATE } from "@/lib/ads/state";

/** POST: the Facebook sign-in address for connecting Cream's Meta Ads reporting login (Admins). */
export async function POST(request: NextRequest) {
  const caller = await callerWithRole(request);
  if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (caller.role === "staff") return NextResponse.json({ error: "Only Admins can connect Meta Ads." }, { status: 403 });
  if (!metaConfigured()) return NextResponse.json({ error: "Cream's Meta app isn't set up yet (META_APP_SECRET)." }, { status: 503 });
  return NextResponse.json({ url: metaAuthUrl(ADS_STATE, caller.id, request.nextUrl.origin) });
}
