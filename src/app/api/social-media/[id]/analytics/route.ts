import { NextRequest, NextResponse } from "next/server";
import { creamUser } from "@/lib/social/auth";
import { liveSocialAnalytics } from "@/lib/social/liveAnalytics";

export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

/** GET ?from=YYYY-MM-DD&to=YYYY-MM-DD: live figures for the period and for the same number of days before it. */
export async function GET(request: NextRequest, { params }: Params) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const { status, body } = await liveSocialAnalytics(id, request.nextUrl.searchParams.get("from") ?? "", request.nextUrl.searchParams.get("to") ?? "", request.nextUrl.searchParams.get("part"));
  return NextResponse.json(body, { status });
}
