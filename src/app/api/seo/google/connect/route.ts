import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { seoAuthUrl } from "@/lib/google/oauth";

/** POST { back }: the Google sign-in address for connecting the reporting account. */
export async function POST(request: NextRequest) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data } = token ? await supabaseAdmin.auth.getUser(token) : { data: { user: null } };
  if (!data.user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { back } = (await request.json().catch(() => ({}))) as { back?: string };
  return NextResponse.json({ url: seoAuthUrl(data.user.id, request.nextUrl.origin, back ?? "/seo") });
}
