import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isLeaveAdmin } from "@/lib/leaveAdminAccess";
import { MAX_CARRY_OVER, policyFor, usedFromRequests, currentLeaveYear, emptyYearBalance, leaveYears, yearBalances, type YearBalance } from "@/lib/leaveYearBalances";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

async function authorizeHR(request: NextRequest) {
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
  const hrUser = await authorizeHR(request);
  if (!hrUser) return NextResponse.json({ error: "HR access required." }, { status: 403 });

  const asked = Number(request.nextUrl.searchParams.get("year"));
  const year = leaveYears().includes(asked) ? asked : currentLeaveYear();

  const [
    { data: users, error: usersError },
    { data: members, error: membersError },
    { data: policy, error: policyError },
  ] = await Promise.all([
    supabaseAdmin.from("users").select("id, full_name, email, is_active, maternity_leave_eligible").order("full_name"),
    supabaseAdmin.from("excalibur_leave_members").select("user_id"),
    policyFor(supabaseAdmin, year).then((data) => ({ data, error: null as { message: string } | null })),
  ]);

  if (usersError || membersError || policyError) {
    return NextResponse.json(
      { error: usersError?.message || membersError?.message || policyError?.message },
      { status: 500 },
    );
  }

  let balances: Map<string, YearBalance>;
  try {
    balances = await yearBalances(supabaseAdmin, year);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't read the balances." }, { status: 500 });
  }

  const excaliburIds = new Set((members || []).map((member) => member.user_id));
  const hasRecord = (b: YearBalance | undefined) =>
    Boolean(b && (b.annual_used || b.sick_used || b.lieu_used || b.lieu_total || b.maternity_used || b.ticket_price || b.ticket_price_claimed || b.carry_over));
  const employees = (users || [])
    // Staff who have left only show in a year where they have leave recorded.
    .filter((user) => user.is_active !== false || hasRecord(balances.get(user.id)))
    .map((user) => {
      const isExcalibur = excaliburIds.has(user.id);
      const b = balances.get(user.id) ?? emptyYearBalance(user.id, year);
      const baseAnnual = isExcalibur ? policy.excalibur_annual_total : policy.standard_annual_total;
      return {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        is_active: user.is_active !== false,
        is_excalibur: isExcalibur,
        carry_over: b.carry_over,
        annual_leave_used: b.annual_used,
        annual_leave_total: Number(baseAnnual) + b.carry_over,
        sick_leave_used: b.sick_used,
        sick_leave_total: isExcalibur ? policy.excalibur_sick_total : policy.standard_sick_total,
        lieu_leave_used: b.lieu_used,
        lieu_leave_total: b.lieu_total,
        maternity_leave_eligible: user.maternity_leave_eligible,
        maternity_leave_used: b.maternity_used,
        // Maternity counts once a maternity leave is approved (or the person is marked eligible).
        maternity_leave_total: user.maternity_leave_eligible || b.maternity_used > 0 ? 90 : 0,
        ticket_price: isExcalibur ? 0 : b.ticket_price,
        ticket_price_claimed: b.ticket_price_claimed,
      };
    });

  return NextResponse.json({ year, years: leaveYears(), maxCarryOver: MAX_CARRY_OVER, usedFromRequests: usedFromRequests(year), employees });
}

export async function PATCH(request: NextRequest) {
  const hrUser = await authorizeHR(request);
  if (!hrUser) return NextResponse.json({ error: "HR access required." }, { status: 403 });

  const body = await request.json() as Record<string, unknown>;
  const userId = String(body.userId || "");
  const year = Number(body.year ?? currentLeaveYear());
  if (!leaveYears().includes(year)) return NextResponse.json({ error: "Pick a year." }, { status: 400 });
  const values: Record<string, number> = {
    annual_used: Number(body.annualLeaveUsed),
    sick_used: Number(body.sickLeaveUsed),
    lieu_used: Number(body.lieuLeaveUsed),
    ticket_price: Number(body.ticketPrice),
    carry_over: Number(body.carryOver ?? 0),
  };

  if (!userId || Object.values(values).some((value) => !Number.isFinite(value) || value < 0)) {
    return NextResponse.json({ error: "All values must be valid non-negative numbers." }, { status: 400 });
  }
  if (values.carry_over > MAX_CARRY_OVER) {
    return NextResponse.json({ error: `Carry over is ${MAX_CARRY_OVER} days at most.` }, { status: 400 });
  }

  const { data: employee, error: employeeError } = await supabaseAdmin
    .from("users")
    .select("id")
    .eq("id", userId)
    .single();

  if (employeeError || !employee) {
    return NextResponse.json({ error: employeeError?.message || "Employee not found." }, { status: 404 });
  }

  {
    const maternityLeaveUsed = Number(body.maternityLeaveUsed);
    if (!Number.isFinite(maternityLeaveUsed) || maternityLeaveUsed < 0) {
      return NextResponse.json({ error: "Maternity leave used must be a valid non-negative number." }, { status: 400 });
    }
    values.maternity_used = maternityLeaveUsed;
  }

  // Ticket allowance only applies to Standard employees.
  const { data: excaliburMember } = await supabaseAdmin.from("excalibur_leave_members").select("user_id").eq("user_id", userId).maybeSingle();
  if (excaliburMember) values.ticket_price = 0;

  // From 2027 the used days come from approved requests, so only the other figures are saved.
  if (usedFromRequests(year)) {
    delete values.annual_used;
    delete values.sick_used;
    delete values.lieu_used;
    delete values.maternity_used;
    delete values.carry_over; // worked out from last year
  }
  const { error } = await supabaseAdmin
    .from("leave_year_balances")
    .upsert({ user_id: userId, year, ...values, updated_at: new Date().toISOString() }, { onConflict: "user_id,year" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
