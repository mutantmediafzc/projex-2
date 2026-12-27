import { NextRequest, NextResponse } from "next/server";
import { creamUser } from "@/lib/social/auth";
import { loadSocialReport } from "@/lib/socialReportServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

/** GET ?month=YYYY-MM: the month's social report (figures, targets, deliverables and write-up). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  // ?months=1: every pulled month's figures per platform (the Reports list totals them).
  if (request.nextUrl.searchParams.get("months")) {
    const { data } = await supabaseAdmin.from("social_monthly_metrics").select("month, platform, metrics, fetched_at").eq("project_id", id);
    return NextResponse.json({ rows: (data ?? []).map((r) => ({ month: (r.month as string).slice(0, 7), platform: r.platform, metrics: r.metrics ?? {}, fetched_at: r.fetched_at })) });
  }
  const month = request.nextUrl.searchParams.get("month") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "Pick a month." }, { status: 400 });
  return NextResponse.json(await loadSocialReport(id, month));
}
