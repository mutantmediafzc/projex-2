import { NextRequest, NextResponse } from "next/server";
import { creamUser } from "@/lib/social/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { addCompetitor, competitorMonth, refreshCompetitors, type CompetitorPlatform } from "@/lib/social/competitors";

export const maxDuration = 120;

/** GET ?month=YYYY-MM: the client's competitor watch list with the month's figures. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const month = request.nextUrl.searchParams.get("month") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "Pick a month." }, { status: 400 });
  return NextResponse.json({ accounts: await competitorMonth(id, month) });
}

/** POST { platform, handle, month } adds a competitor and pulls its month; POST { refresh: true, month } re-pulls everyone. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await creamUser(request);
  if (!user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { platform?: CompetitorPlatform; handle?: string; month?: string; refresh?: boolean };
  const month = body.month ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "Pick a month." }, { status: 400 });
  try {
    if (!body.refresh) {
      if (body.platform !== "instagram" && body.platform !== "youtube") return NextResponse.json({ error: "Choose Instagram or YouTube." }, { status: 400 });
      await addCompetitor(id, body.platform, body.handle ?? "", user.id);
    }
    await refreshCompetitors(id, month);
    return NextResponse.json({ accounts: await competitorMonth(id, month) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't add the account." }, { status: 422 });
  }
}

/** DELETE ?competitor=ID removes a competitor (never the client's own account). */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const competitor = request.nextUrl.searchParams.get("competitor") ?? "";
  await supabaseAdmin.from("social_competitors").delete().eq("id", competitor).eq("project_id", id).eq("is_self", false);
  return NextResponse.json({ ok: true });
}
