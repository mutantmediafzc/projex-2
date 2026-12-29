import type { SupabaseClient } from "@supabase/supabase-js";
import { dubaiDate } from "@/lib/dubaiDate";

/** Holiday Tracker balances per calendar year (leave_year_balances). A leave counts in the year it starts. */
export type YearBalance = {
  user_id: string;
  year: number;
  annual_used: number;
  sick_used: number;
  lieu_used: number;
  lieu_total: number;
  maternity_used: number;
  ticket_price: number;
  ticket_price_claimed: number;
  carry_over: number;
};

export const MAX_CARRY_OVER = 5;
export const FIRST_LEAVE_YEAR = 2026;

export const currentLeaveYear = () => Number(dubaiDate().slice(0, 4));
export const leaveYearOf = (date: string) => Number(date.slice(0, 4));

/** The years HR can work in: from 2026 to next year. */
export function leaveYears() {
  const out: number[] = [];
  for (let y = FIRST_LEAVE_YEAR; y <= currentLeaveYear() + 1; y++) out.push(y);
  return out;
}

export const emptyYearBalance = (userId: string, year: number): YearBalance => ({
  user_id: userId,
  year,
  annual_used: 0,
  sick_used: 0,
  lieu_used: 0,
  lieu_total: 0,
  maternity_used: 0,
  ticket_price: 0,
  ticket_price_claimed: 0,
  carry_over: 0,
});

const normalise = (row: Record<string, unknown>): YearBalance => ({
  user_id: row.user_id as string,
  year: Number(row.year),
  annual_used: Number(row.annual_used) || 0,
  sick_used: Number(row.sick_used) || 0,
  lieu_used: Number(row.lieu_used) || 0,
  lieu_total: Number(row.lieu_total) || 0,
  maternity_used: Number(row.maternity_used) || 0,
  ticket_price: Number(row.ticket_price) || 0,
  ticket_price_claimed: Number(row.ticket_price_claimed) || 0,
  carry_over: Number(row.carry_over) || 0,
});

export async function yearBalance(admin: SupabaseClient, userId: string, year: number): Promise<YearBalance> {
  const { data } = await admin.from("leave_year_balances").select("*").eq("user_id", userId).eq("year", year).maybeSingle();
  return data ? normalise(data as Record<string, unknown>) : emptyYearBalance(userId, year);
}

export async function yearBalances(admin: SupabaseClient, year: number): Promise<Map<string, YearBalance>> {
  const { data, error } = await admin.from("leave_year_balances").select("*").eq("year", year);
  if (error) throw new Error(error.message);
  return new Map((data ?? []).map((row) => [row.user_id as string, normalise(row as Record<string, unknown>)]));
}

export type LeavePolicy = {
  standard_annual_total: number;
  standard_sick_total: number;
  excalibur_annual_total: number;
  excalibur_sick_total: number;
};

/** The allowances for a year: its own row in leave_policy_years, else the latest earlier year, else the old default. */
export async function policyFor(admin: SupabaseClient, year: number): Promise<LeavePolicy & Record<string, unknown>> {
  const { data } = await admin.from("leave_policy_years").select("*").lte("year", year).order("year", { ascending: false }).limit(1).maybeSingle();
  if (data) return data as LeavePolicy & Record<string, unknown>;
  const { data: fallback } = await admin.from("leave_policy_settings").select("*").eq("id", "default").maybeSingle();
  return (fallback ?? { standard_annual_total: 30, standard_sick_total: 90, excalibur_annual_total: 25, excalibur_sick_total: 0 }) as LeavePolicy & Record<string, unknown>;
}
