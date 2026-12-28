import { NextRequest, NextResponse } from "next/server";
import { creamUser } from "@/lib/social/auth";
import { rangeDetail, rangeFigures, rangeSeries, reportPlatforms } from "@/lib/social/insights";

export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** GET ?from=YYYY-MM-DD&to=YYYY-MM-DD: live figures for the period and for the same number of days before it. */
export async function GET(request: NextRequest, { params }: Params) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const from = request.nextUrl.searchParams.get("from") ?? "";
  const to = request.nextUrl.searchParams.get("to") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
    return NextResponse.json({ error: "Pick a start and end date." }, { status: 400 });
  }
  const start = Date.parse(`${from}T00:00:00Z`);
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - start) / DAY) + 1;
  if (days > 400) return NextResponse.json({ error: "Pick a period of 13 months or less." }, { status: 400 });
  const prevFrom = iso(start - days * DAY);
  const prevTo = iso(start - DAY);
  const [platforms, current, previous, series, detail] = await Promise.all([
    reportPlatforms(id),
    rangeFigures(id, from, to),
    rangeFigures(id, prevFrom, prevTo),
    rangeSeries(id, from, to),
    rangeDetail(id, from, to),
  ]);
  return NextResponse.json({ platforms: platforms.map((p) => p.platform), from, to, previousFrom: prevFrom, previousTo: prevTo, current, previous, series, detail });
}
