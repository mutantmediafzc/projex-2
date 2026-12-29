import { NextRequest, NextResponse } from "next/server";
import { creamUser } from "@/lib/social/auth";
import { suggestSocialPillars } from "@/lib/socialReportServer";

export const maxDuration = 120;

/** POST { month }: Claude suggests content pillars for that month's strategy. Nothing is saved; the team keeps or edits them. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await creamUser(request);
  if (!user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const { month } = (await request.json().catch(() => ({}))) as { month?: string };
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "Pick the month." }, { status: 400 });
  try {
    const pillars = await suggestSocialPillars(id, month);
    if (!pillars.length) return NextResponse.json({ error: "No pillars came back. Try again." }, { status: 502 });
    return NextResponse.json({ pillars });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not suggest pillars" }, { status: 500 });
  }
}
