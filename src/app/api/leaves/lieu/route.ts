import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isLeaveAdmin } from "@/lib/leaveAdminAccess";
import { currentLeaveYear, yearBalance } from "@/lib/leaveYearBalances";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

/** Admins and Super Admins add lieu days to a staff member's lieu balance. */
export async function POST(request: NextRequest) {
  const header = request.headers.get("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data: authData } = await supabaseAdmin.auth.getUser(token);
  if (!(await isLeaveAdmin(supabaseAdmin, authData.user))) {
    return NextResponse.json({ error: "Only Admins and Super Admins can add lieu days." }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const userId = String(body.userId || "");
  const days = Number(body.days);
  if (!userId || !Number.isFinite(days) || days <= 0 || days > 60 || Math.round(days * 2) !== days * 2) {
    return NextResponse.json({ error: "Choose a staff member and a number of days (half days allowed)." }, { status: 400 });
  }

  const { data: employee, error } = await supabaseAdmin.from("users").select("id").eq("id", userId).single();
  if (error || !employee) return NextResponse.json({ error: "Staff member not found." }, { status: 404 });
  // Lieu days go on this year's balance.
  const year = currentLeaveYear();
  const current = await yearBalance(supabaseAdmin, userId, year);
  const lieuLeaveTotal = current.lieu_total + days;
  const { error: updateError } = await supabaseAdmin
    .from("leave_year_balances")
    .upsert({ ...current, lieu_total: lieuLeaveTotal, updated_at: new Date().toISOString() }, { onConflict: "user_id,year" });
  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 });
  return NextResponse.json({ lieuLeaveTotal });
}
