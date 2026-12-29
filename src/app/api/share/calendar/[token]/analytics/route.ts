import { NextRequest, NextResponse } from "next/server";
import { findShareLink } from "@/lib/shareCalendar";
import { liveSeoAnalytics } from "@/lib/seo/liveAnalytics";

export const maxDuration = 120;

/** Public: the SEO & GEO client's live Search Console and GA4 figures (?from=&to=), for the portal's Analytics tab. */
export async function GET(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { link, error, status } = await findShareLink(token);
  if (!link) return NextResponse.json({ error }, { status });
  const result = await liveSeoAnalytics(link.project_id, request.nextUrl.searchParams.get("from") ?? "", request.nextUrl.searchParams.get("to") ?? "");
  // Settings gaps and Google's error messages are for the team, not the client.
  const body = result.body as { errors?: unknown };
  if (Array.isArray(body.errors)) body.errors = [];
  return NextResponse.json(result.body, { status: result.status });
}
