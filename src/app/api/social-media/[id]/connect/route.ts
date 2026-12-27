import { NextRequest, NextResponse } from "next/server";
import { creamUser } from "@/lib/social/auth";
import { metaAuthUrl, metaConfigured } from "@/lib/social/meta";

/** POST: the Facebook sign-in address for connecting this client's Page and Instagram. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await creamUser(request);
  if (!user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  if (!metaConfigured()) return NextResponse.json({ error: "Cream's Meta app isn't set up yet (META_APP_ID and META_APP_SECRET)." }, { status: 503 });
  const { id } = await params;
  return NextResponse.json({ url: metaAuthUrl(id, user.id, request.nextUrl.origin) });
}
