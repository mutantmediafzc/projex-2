import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendReportGenerated } from "@/lib/seoReportNotify";

/** POST { month, title, issues }: tells the client's team (Notification settings > seo.report_generated) that a report is ready to review. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data: auth } = token ? await supabaseAdmin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { month?: string; title?: string; issues?: number };
  if (!body.month || !/^\d{4}-\d{2}$/.test(body.month)) return NextResponse.json({ error: "Expected { month }" }, { status: 400 });
  const result = await sendReportGenerated({ projectId: id, month: body.month, title: body.title, issues: body.issues, origin: new URL(request.url).origin, generatorId: auth.user.id });
  if ("error" in result && result.error) return NextResponse.json({ error: result.error }, { status: 404 });
  return NextResponse.json(result);
}
