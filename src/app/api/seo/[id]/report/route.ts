import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { loadReport } from "@/lib/seoReportServer";

/** GET ?month=YYYY-MM: everything the report page shows (signed-in staff). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data: auth } = token ? await supabaseAdmin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const month = request.nextUrl.searchParams.get("month") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "Pick the month." }, { status: 400 });
  return NextResponse.json(await loadReport(id, month));
}
