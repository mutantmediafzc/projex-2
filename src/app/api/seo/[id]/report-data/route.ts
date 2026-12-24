import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { PULL_GROUPS, pullClientMonth, type PullGroup } from "@/lib/seoMonthlyPull";

export const maxDuration = 300;

/** POST { month: "YYYY-MM", only?: ["search" | "ai" | "traffic" | "health" | "links" | "answers"] }: pull this client's Search Console and GA4 figures for the month (signed-in staff). */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data: auth } = token ? await supabaseAdmin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { month?: string; only?: string[] };
  if (!body.month || !/^\d{4}-\d{2}$/.test(body.month)) return NextResponse.json({ error: "Pick the month." }, { status: 400 });
  try {
    const only = (body.only ?? []).filter((g): g is PullGroup => (PULL_GROUPS as readonly string[]).includes(g));
    return NextResponse.json(await pullClientMonth(id, body.month, only));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Pull failed" }, { status: 422 });
  }
}
