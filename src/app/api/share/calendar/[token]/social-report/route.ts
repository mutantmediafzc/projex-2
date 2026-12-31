import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { findShareLink } from "@/lib/shareCalendar";
import { loadSocialReport } from "@/lib/socialReportServer";
import { creamUser } from "@/lib/social/auth";
import { socialSeries } from "@/lib/social/series";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * Public: one published monthly social media report for the client's shared link, exactly as the team
 * sees it in Cream, read-only. A report the team hasn't published stays internal.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { link, error, status } = await findShareLink(token);
  if (!link) return NextResponse.json({ error }, { status });
  const month = request.nextUrl.searchParams.get("month") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "Pick a report." }, { status: 400 });

  const { data: row } = await supabaseAdmin.from("social_monthly_reports").select("status").eq("project_id", link.project_id).eq("month", `${month}-01`).maybeSingle();
  // Cream's own PDF (a signed-in team member) can print a report before it's published.
  const staff = row && row.status !== "published" ? await creamUser(request) : null;
  if (!row || (row.status !== "published" && !staff)) return NextResponse.json({ error: "This report isn't ready yet." }, { status: 404 });

  const [report, series] = await Promise.all([loadSocialReport(link.project_id, month), socialSeries(link.project_id, month)]);
  // The figures' fetch errors are the team's to fix; the client sees the report without them.
  return NextResponse.json({ ...report, series, current: report.current.map((r) => ({ ...r, error: null })), previous: report.previous.map((r) => ({ ...r, error: null })) });
}
