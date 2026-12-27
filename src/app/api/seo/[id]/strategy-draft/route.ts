import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { draftStrategyFromReport } from "@/lib/seoStrategyServer";

/** POST { reportMonth }: drafts next month's strategy from that report, unless one already exists. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data: auth } = token ? await supabaseAdmin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { reportMonth?: string };
  if (!body.reportMonth || !/^\d{4}-\d{2}$/.test(body.reportMonth)) return NextResponse.json({ error: "Expected { reportMonth }" }, { status: 400 });
  try {
    return NextResponse.json(await draftStrategyFromReport(id, body.reportMonth, auth.user.id));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not draft the strategy" }, { status: 500 });
  }
}
