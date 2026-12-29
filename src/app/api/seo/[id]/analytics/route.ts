import { NextRequest, NextResponse } from "next/server";
import { creamUser } from "@/lib/social/auth";
import { liveSeoAnalytics } from "@/lib/seo/liveAnalytics";

export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

/** GET ?from=YYYY-MM-DD&to=YYYY-MM-DD: live Search Console and GA4 figures for the period and the same number of days before. */
export async function GET(request: NextRequest, { params }: Params) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const { status, body } = await liveSeoAnalytics(id, request.nextUrl.searchParams.get("from") ?? "", request.nextUrl.searchParams.get("to") ?? "");
  return NextResponse.json(body, { status });
}
