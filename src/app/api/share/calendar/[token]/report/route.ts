import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { findShareLink } from "@/lib/shareCalendar";
import { loadReport } from "@/lib/seoReportServer";

/** Public: one generated monthly SEO & GEO report for the client's shared link (read-only, nothing internal). */
export async function GET(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { link, error, status } = await findShareLink(token);
  if (!link) return NextResponse.json({ error }, { status });
  const month = request.nextUrl.searchParams.get("month") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "Pick a report." }, { status: 400 });

  // Only reports the team has generated are shared; a report still being prepared stays internal.
  const { data: row } = await supabaseAdmin.from("social_reports").select("kpi_data").eq("project_id", link.project_id).eq("report_month", `${month}-01`).maybeSingle();
  const kpi = (row?.kpi_data ?? {}) as { title?: string; generated?: boolean; draft?: boolean };
  if (!row || !kpi.generated || kpi.draft) return NextResponse.json({ error: "This report isn't ready yet." }, { status: 404 });

  const report = await loadReport(link.project_id, month);
  const narrative = report.narrative ? { ...report.narrative, problems: undefined, checked: undefined } : null;
  return NextResponse.json({ ...report, narrative, manual: null, title: kpi.title ?? null });
}
