import { NextRequest, NextResponse } from "next/server";
import { callerWithRole } from "@/lib/userRoleAccess";
import { metaAccounts } from "@/lib/ads/meta";
import { googleAccounts } from "@/lib/ads/google";

/** GET ?platform=meta|google: the ad accounts Cream can read. */
export async function GET(request: NextRequest) {
  const caller = await callerWithRole(request);
  if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const platform = request.nextUrl.searchParams.get("platform");
  try {
    if (platform === "meta") return NextResponse.json({ accounts: await metaAccounts() });
    if (platform === "google") return NextResponse.json({ accounts: await googleAccounts() });
    return NextResponse.json({ error: "Unknown platform." }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't read the ad accounts." }, { status: 502 });
  }
}
