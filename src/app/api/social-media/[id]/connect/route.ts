import { NextRequest, NextResponse } from "next/server";
import { creamUser } from "@/lib/social/auth";
import { metaAuthUrl, metaConfigured } from "@/lib/social/meta";
import { linkedinAuthUrl, linkedinConfigured } from "@/lib/social/linkedin";
import { tiktokAuthUrl, tiktokConfigured } from "@/lib/social/tiktok";
import { youtubeAuthUrl, youtubeConfigured } from "@/lib/social/youtube";
import { makeState } from "@/lib/social/state";

/** POST { provider }: the sign-in address for connecting this client's Facebook/Instagram, LinkedIn Page, TikTok or YouTube channel. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await creamUser(request);
  if (!user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const { provider = "meta" } = (await request.json().catch(() => ({}))) as { provider?: string };
  const origin = request.nextUrl.origin;
  if (provider === "linkedin") {
    if (!linkedinConfigured()) return NextResponse.json({ error: "Cream's LinkedIn app isn't set up yet (LINKEDIN_CLIENT_SECRET)." }, { status: 503 });
    return NextResponse.json({ url: linkedinAuthUrl(makeState(id, user.id), origin) });
  }
  if (provider === "tiktok") {
    if (!tiktokConfigured()) return NextResponse.json({ error: "Cream's TikTok app isn't set up yet (TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET)." }, { status: 503 });
    return NextResponse.json({ url: tiktokAuthUrl(makeState(id, user.id), origin) });
  }
  if (provider === "youtube") {
    if (!youtubeConfigured()) return NextResponse.json({ error: "Cream's Google app isn't set up yet (GOOGLE_CALENDAR_CLIENT_ID and GOOGLE_CALENDAR_CLIENT_SECRET)." }, { status: 503 });
    return NextResponse.json({ url: youtubeAuthUrl(makeState(id, user.id), origin) });
  }
  if (!metaConfigured()) return NextResponse.json({ error: "Cream's Meta app isn't set up yet (META_APP_ID and META_APP_SECRET)." }, { status: 503 });
  return NextResponse.json({ url: metaAuthUrl(id, user.id, origin) });
}
