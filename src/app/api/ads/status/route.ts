import { NextRequest, NextResponse } from "next/server";
import { callerWithRole } from "@/lib/userRoleAccess";
import { metaAdsStatus } from "@/lib/ads/meta";
import { googleAdsStatus } from "@/lib/ads/google";

/** GET: whether Meta Ads and Google Ads are connected for reporting. */
export async function GET(request: NextRequest) {
  const caller = await callerWithRole(request);
  if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const [meta, google] = await Promise.all([metaAdsStatus(), googleAdsStatus()]);
  return NextResponse.json({ meta, google, canConnect: caller.role !== "staff" });
}
