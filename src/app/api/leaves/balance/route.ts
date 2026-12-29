import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { currentLeaveYear, leaveYears, policyFor, yearBalance } from "@/lib/leaveYearBalances";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

// GET - Fetch user's leave balance
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const { data, error } = await supabaseAdmin
      .from("users")
      .select("annual_leave_total, sick_leave_total, maternity_leave_eligible")
      .eq("id", userId)
      .single();

    if (error) {
      // If user doesn't exist in users table, return defaults
      if (error.code === "PGRST116") {
        return NextResponse.json({
          balance: {
            annualLeaveUsed: 0,
            annualLeaveTotal: 30,
            annualLeaveRemaining: 30,
            sickLeaveUsed: 0,
            sickLeaveTotal: 90,
            sickLeaveRemaining: 90,
            lieuLeaveUsed: 0,
            lieuLeaveTotal: 0,
            lieuLeaveRemaining: 0,
            maternityLeaveEligible: false,
            maternityLeaveUsed: 0,
            maternityLeaveTotal: 90,
            maternityLeaveRemaining: 0,
            ticketPrice: 0,
            ticketPriceClaimed: 0,
          },
        });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Balances are per calendar year: this year unless another is asked for.
    const asked = Number(searchParams.get("year"));
    const year = leaveYears().includes(asked) ? asked : currentLeaveYear();
    const yb = await yearBalance(supabaseAdmin, userId, year);
    const baseAnnualLeaveUsed = yb.annual_used;
    const sickLeaveUsed = yb.sick_used;
    let sickLeaveTotal = data.sick_leave_total || 90;
    const lieuLeaveUsed = yb.lieu_used;
    const lieuLeaveTotal = yb.lieu_total;
    let baseAnnualLeaveTotal = data.annual_leave_total || 30;

    const [{ data: excalibur }, { data: policy }] = await Promise.all([
      supabaseAdmin
      .from("excalibur_leave_members")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle(),
      policyFor(supabaseAdmin, year).then((data) => ({ data })),
    ]);

    if (policy) {
      baseAnnualLeaveTotal = excalibur ? policy.excalibur_annual_total : policy.standard_annual_total;
      sickLeaveTotal = excalibur ? policy.excalibur_sick_total : policy.standard_sick_total;
    }

    // Lieu leave has its own balance, separate from annual leave.
    const annualLeaveUsed = baseAnnualLeaveUsed;
    const annualLeaveTotal = baseAnnualLeaveTotal + yb.carry_over;

    return NextResponse.json({
      year,
      balance: {
        annualLeaveUsed,
        annualLeaveTotal,
        annualLeaveRemaining: Math.max(0, annualLeaveTotal - annualLeaveUsed),
        sickLeaveUsed,
        sickLeaveTotal,
        sickLeaveRemaining: sickLeaveTotal - sickLeaveUsed,
        lieuLeaveUsed,
        lieuLeaveTotal,
        lieuLeaveRemaining: lieuLeaveTotal - lieuLeaveUsed,
        maternityLeaveEligible: data.maternity_leave_eligible || false,
        maternityLeaveUsed: yb.maternity_used,
        maternityLeaveTotal: 90,
        maternityLeaveRemaining: data.maternity_leave_eligible ? Math.max(0, 90 - yb.maternity_used) : 0,
        ticketAllowanceApplies: !excalibur,
        ticketPrice: excalibur ? 0 : yb.ticket_price,
        ticketPriceClaimed: yb.ticket_price_claimed,
        carryOver: yb.carry_over,
      },
    });
  } catch {
    return NextResponse.json({ error: "Failed to fetch leave balance" }, { status: 500 });
  }
}
