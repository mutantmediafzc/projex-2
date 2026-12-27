import { NextRequest, NextResponse } from "next/server";
import { superAdminUser } from "@/lib/superAdmin";
import { dropboxAuthUrl } from "@/lib/dropboxServer";

/** POST { back }: the Dropbox sign-in address for Cream's company Dropbox (Super Admins only). */
export async function POST(request: NextRequest) {
  const user = await superAdminUser(request);
  if (!user) return NextResponse.json({ error: "Only Super Admins can connect the company Dropbox." }, { status: 403 });
  const { back } = (await request.json().catch(() => ({}))) as { back?: string };
  return NextResponse.json({ url: dropboxAuthUrl(user.id, request.nextUrl.origin, back ?? "/integrations") });
}
