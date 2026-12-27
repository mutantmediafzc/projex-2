import { NextRequest, NextResponse } from "next/server";
import { creamUser } from "@/lib/social/auth";
import { dropboxAuthUrl } from "@/lib/dropboxServer";

/** POST { back }: the Dropbox sign-in address for connecting Cream's Dropbox (one connection for all clients). */
export async function POST(request: NextRequest) {
  const user = await creamUser(request);
  if (!user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { back } = (await request.json().catch(() => ({}))) as { back?: string };
  return NextResponse.json({ url: dropboxAuthUrl(user.id, request.nextUrl.origin, back ?? "/social-media") });
}
