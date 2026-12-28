import { NextRequest, NextResponse } from "next/server";
import { callerWithRole } from "@/lib/userRoleAccess";
import { metaCampaigns } from "@/lib/ads/meta";
import { googleCampaigns } from "@/lib/ads/google";

/** GET ?platform=meta|google&account=ID: the campaigns in one ad account. */
export async function GET(request: NextRequest) {
  const caller = await callerWithRole(request);
  if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const platform = request.nextUrl.searchParams.get("platform");
  const account = request.nextUrl.searchParams.get("account") ?? "";
  if (!account) return NextResponse.json({ error: "Choose an ad account." }, { status: 400 });
  try {
    if (platform === "meta") return NextResponse.json({ campaigns: await metaCampaigns(account) });
    if (platform === "google") return NextResponse.json({ campaigns: await googleCampaigns(account) });
    return NextResponse.json({ error: "Unknown platform." }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't read the campaigns." }, { status: 502 });
  }
}
