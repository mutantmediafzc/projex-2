import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isLeaveAdmin } from "@/lib/leaveAdminAccess";
import { currentLeaveYear, leaveYears, policyFor } from "@/lib/leaveYearBalances";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

async function authorize(request: NextRequest) {
  const header = request.headers.get("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return null;
  const { data } = await supabaseAdmin.auth.getUser(token);
  if (!data.user) return null;
  return (await isLeaveAdmin(supabaseAdmin, data.user))
    ? data.user
    : null;
}

export async function GET(request: NextRequest) {
  const user = await authorize(request);
  if (!user) return NextResponse.json({ error: "HR access required." }, { status: 403 });

  // Allowances are per year.
  const asked = Number(request.nextUrl.searchParams.get("year"));
  const year = leaveYears().includes(asked) ? asked : currentLeaveYear();
  const settings = await policyFor(supabaseAdmin, year);
  return NextResponse.json({ year, years: leaveYears(), settings });
}

export async function PUT(request: NextRequest) {
  const user = await authorize(request);
  if (!user) return NextResponse.json({ error: "HR access required." }, { status: 403 });

  const body = await request.json() as Record<string, unknown>;
  const allowed = [
    "standardAnnualTotal", "standardSickTotal", "standardLieuTotal",
    "excaliburAnnualTotal", "excaliburSickTotal", "excaliburLieuTotal",
  ] as const;
  const columnMap: Record<(typeof allowed)[number], string> = {
    standardAnnualTotal: "standard_annual_total",
    standardSickTotal: "standard_sick_total",
    standardLieuTotal: "standard_lieu_total",
    excaliburAnnualTotal: "excalibur_annual_total",
    excaliburSickTotal: "excalibur_sick_total",
    excaliburLieuTotal: "excalibur_lieu_total",
  };
  const year = Number(body.year ?? currentLeaveYear());
  if (!leaveYears().includes(year)) return NextResponse.json({ error: "Pick a year." }, { status: 400 });
  const update: Record<string, number | string> = {
    updated_at: new Date().toISOString(),
    updated_by: user.id,
  };

  for (const key of allowed) {
    if (body[key] === undefined) continue;
    const value = Number(body[key]);
    if (!Number.isFinite(value) || value < 0 || value > 999) {
      return NextResponse.json({ error: "Leave allowances must be between 0 and 999 days." }, { status: 400 });
    }
    update[columnMap[key]] = value;
  }

  // Start from that year's allowances (or the year before) so a partial save keeps the other values.
  const base = await policyFor(supabaseAdmin, year);
  const row = {
    year,
    standard_annual_total: Number(base.standard_annual_total),
    standard_sick_total: Number(base.standard_sick_total),
    standard_lieu_total: Number(base.standard_lieu_total ?? 0),
    excalibur_annual_total: Number(base.excalibur_annual_total),
    excalibur_sick_total: Number(base.excalibur_sick_total),
    excalibur_lieu_total: Number(base.excalibur_lieu_total ?? 0),
    ...update,
  };
  const { error } = await supabaseAdmin.from("leave_policy_years").upsert(row, { onConflict: "year" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
