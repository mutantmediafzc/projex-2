import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendSocialReportPublished } from "@/lib/socialReportNotify";

/** POST { month }: the report was just published; tells the client's team (Notification settings > social.report_published). */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data: auth } = token ? await supabaseAdmin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { month?: string };
  if (!body.month || !/^\d{4}-\d{2}$/.test(body.month)) return NextResponse.json({ error: "Expected { month }" }, { status: 400 });
  const { data: report } = await supabaseAdmin.from("social_monthly_reports").select("title, status").eq("project_id", id).eq("month", `${body.month}-01`).maybeSingle();
  if (report?.status !== "published") return NextResponse.json({ error: "The report is not published." }, { status: 409 });
  return NextResponse.json(await sendSocialReportPublished({ projectId: id, month: body.month, title: report.title as string | null, publisherId: auth.user.id }));
}
