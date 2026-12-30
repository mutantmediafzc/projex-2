import { NextRequest, NextResponse } from "next/server";
import { findShareLink } from "@/lib/shareCalendar";
import { liveSocialAnalytics } from "@/lib/social/liveAnalytics";

export const maxDuration = 120;

/** Public: live figures from the social calendar's connected accounts (?from=&to=), for the portal's Analytics tab. */
export async function GET(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { link, error, status } = await findShareLink(token);
  if (!link) return NextResponse.json({ error }, { status });
  const result = await liveSocialAnalytics(link.project_id, request.nextUrl.searchParams.get("from") ?? "", request.nextUrl.searchParams.get("to") ?? "", request.nextUrl.searchParams.get("part"));
  // A platform's own error text (tokens, permissions) is for the team; the client sees a plain line.
  const body = result.body as { current?: { error: string | null }[] };
  for (const row of body.current ?? []) if (row.error) row.error = "These figures aren't available right now.";
  return NextResponse.json(result.body, { status: result.status });
}
