import { NextRequest, NextResponse } from "next/server";
import { creamUser } from "@/lib/social/auth";
import { previousMonth, refreshMonth, reportPlatforms, savedMonth } from "@/lib/social/insights";

export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

/** GET ?month=YYYY-MM: the month's saved figures and the month before, for each platform the report covers. */
export async function GET(request: NextRequest, { params }: Params) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const month = request.nextUrl.searchParams.get("month") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "Pick a month." }, { status: 400 });
  const [platforms, current, previous] = await Promise.all([reportPlatforms(id), savedMonth(id, month), savedMonth(id, previousMonth(month))]);
  return NextResponse.json({ platforms: platforms.map((p) => p.platform), current, previous });
}

/** POST { month }: pulls the month again from every connected platform, then returns it like GET. */
export async function POST(request: NextRequest, { params }: Params) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const { month = "" } = (await request.json().catch(() => ({}))) as { month?: string };
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "Pick a month." }, { status: 400 });
  await refreshMonth(id, month);
  // The previous month is pulled too the first time, so the comparison isn't empty.
  if (!(await savedMonth(id, previousMonth(month))).length) await refreshMonth(id, previousMonth(month));
  const [platforms, current, previous] = await Promise.all([reportPlatforms(id), savedMonth(id, month), savedMonth(id, previousMonth(month))]);
  return NextResponse.json({ platforms: platforms.map((p) => p.platform), current, previous });
}
