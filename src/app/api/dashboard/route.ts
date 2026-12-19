import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * Deal counts for the dashboard. Deals live in campaign_form_submissions, which the
 * browser cannot read, so the counts are worked out here for any signed-in user.
 */

async function authenticate(request: NextRequest) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  return error ? null : data.user;
}

export async function GET(request: NextRequest) {
  const user = await authenticate(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await supabaseAdmin.from("campaign_form_submissions").select("lead_status, created_at, lead_status_updated_at, assigned_user_id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const now = Date.now();
  const weekAgo = new Date(now - 7 * 86_400_000).toISOString();
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  const rows = data ?? [];
  const open = rows.filter((row) => row.lead_status !== "won" && row.lead_status !== "lost");

  return NextResponse.json({
    openDeals: open.length,
    myOpenDeals: open.filter((row) => row.assigned_user_id === user.id).length,
    newThisWeek: rows.filter((row) => (row.created_at ?? "") >= weekAgo).length,
    wonThisMonth: rows.filter((row) => row.lead_status === "won" && (row.lead_status_updated_at ?? "") >= monthStart).length,
  });
}
