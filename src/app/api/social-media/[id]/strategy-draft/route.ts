import { NextRequest, NextResponse } from "next/server";
import { creamUser } from "@/lib/social/auth";
import { draftSocialStrategy } from "@/lib/socialReportServer";

// Drafting now also writes the content pillars with Claude.
export const maxDuration = 120;

/** POST { reportMonth }: drafts next month's social strategy from that month's report, unless one already exists. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await creamUser(request);
  if (!user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const { reportMonth } = (await request.json().catch(() => ({}))) as { reportMonth?: string };
  if (!reportMonth || !/^\d{4}-\d{2}$/.test(reportMonth)) return NextResponse.json({ error: "Expected { reportMonth }" }, { status: 400 });
  try {
    return NextResponse.json(await draftSocialStrategy(id, reportMonth, user.id));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not draft the strategy" }, { status: 500 });
  }
}
