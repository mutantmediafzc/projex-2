import type { SupabaseClient } from "@supabase/supabase-js";
import { dubaiDate } from "@/lib/dubaiDate";
import { countWorkingDays } from "@/lib/leaveDays";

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
/** From this year, used days come only from approved leave requests (2026 also holds days taken before Cream). */
export const REQUESTS_ONLY_FROM = 2027;
export const usedFromRequests = (year: number) => year >= REQUESTS_ONLY_FROM;
/** Carry over starts in 2028: 2026 leave wasn't fully filed, so 2027 carries nothing over. */
export const CARRY_OVER_FROM = 2028;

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

type UsedDays = { annual_used: number; sick_used: number; lieu_used: number; maternity_used: number };
const USED_KEY: Record<string, keyof UsedDays> = { annual: "annual_used", sick: "sick_used", lieu: "lieu_used", maternity: "maternity_used" };

/**
 * Days used in a year, counted from approved leave requests: Saturdays, Sundays and public holidays never count,
 * and a leave over New Year splits by year (later years get their working days, the first year the rest).
 */
export async function usedByRequests(admin: SupabaseClient, year: number, userId?: string): Promise<Map<string, UsedDays>> {
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  let query = admin.from("leaves").select("user_id, leave_type, start_date, end_date, days_count").eq("status", "approved").lte("start_date", yearEnd).gte("end_date", yearStart);
  if (userId) query = query.eq("user_id", userId);
  const [{ data: leaves, error }, { data: holidays }] = await Promise.all([
    query,
    admin.from("public_holidays").select("holiday_date").gte("holiday_date", `${year - 1}-01-01`).lte("holiday_date", `${year + 5}-12-31`),
  ]);
  if (error) throw new Error(error.message);
  const holidayDates = (holidays ?? []).map((h) => String(h.holiday_date).slice(0, 10));
  const out = new Map<string, UsedDays>();
  for (const leave of leaves ?? []) {
    const key = USED_KEY[leave.leave_type as string];
    if (!key) continue;
    const start = String(leave.start_date).slice(0, 10);
    const end = String(leave.end_date).slice(0, 10);
    const days = Number(leave.days_count) || 0;
    let part: number;
    if (leaveYearOf(start) === year && leaveYearOf(end) === year) part = days;
    else if (leaveYearOf(start) === year) part = Math.max(0, days - countWorkingDays(`${year + 1}-01-01`, end, holidayDates));
    else part = countWorkingDays(start > yearStart ? start : yearStart, end < yearEnd ? end : yearEnd, holidayDates);
    const row = out.get(leave.user_id as string) ?? { annual_used: 0, sick_used: 0, lieu_used: 0, maternity_used: 0 };
    row[key] += part;
    out.set(leave.user_id as string, row);
  }
  return out;
}

export async function yearBalance(admin: SupabaseClient, userId: string, year: number): Promise<YearBalance> {
  const { data } = await admin.from("leave_year_balances").select("*").eq("user_id", userId).eq("year", year).maybeSingle();
  const balance = data ? normalise(data as Record<string, unknown>) : emptyYearBalance(userId, year);
  if (!usedFromRequests(year)) return balance;
  const [used, carry] = await Promise.all([usedByRequests(admin, year, userId), carryOvers(admin, year)]);
  return { ...balance, annual_used: 0, sick_used: 0, lieu_used: 0, maternity_used: 0, ...used.get(userId), carry_over: carry.get(userId) ?? 0 };
}

/** Annual days carried into a year: what was left of last year's annual leave, at most 5. */
export async function carryOvers(admin: SupabaseClient, year: number): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (year < CARRY_OVER_FROM || year - 1 < FIRST_LEAVE_YEAR) return out;
  const [previous, policy, { data: members }] = await Promise.all([
    yearBalances(admin, year - 1),
    policyFor(admin, year - 1),
    admin.from("users").select("id").eq("office", "remote"),
  ]);
  const excalibur = new Set((members ?? []).map((m) => m.id as string));
  for (const [userId, b] of previous) {
    const allowance = Number(excalibur.has(userId) ? policy.excalibur_annual_total : policy.standard_annual_total) + b.carry_over;
    out.set(userId, Math.min(MAX_CARRY_OVER, Math.max(0, allowance - b.annual_used)));
  }
  return out;
}

export async function yearBalances(admin: SupabaseClient, year: number): Promise<Map<string, YearBalance>> {
  const { data, error } = await admin.from("leave_year_balances").select("*").eq("year", year);
  if (error) throw new Error(error.message);
  const map = new Map((data ?? []).map((row) => [row.user_id as string, normalise(row as Record<string, unknown>)]));
  if (!usedFromRequests(year)) return map;
  const [used, carry] = await Promise.all([usedByRequests(admin, year), carryOvers(admin, year)]);
  for (const [userId, b] of map) map.set(userId, { ...b, annual_used: 0, sick_used: 0, lieu_used: 0, maternity_used: 0, carry_over: 0 });
  for (const [userId, u] of used) map.set(userId, { ...(map.get(userId) ?? emptyYearBalance(userId, year)), ...u });
  for (const [userId, c] of carry) map.set(userId, { ...(map.get(userId) ?? emptyYearBalance(userId, year)), carry_over: c });
  return map;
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

/** Remote staff (users.office = 'remote') get the Remote allowance; everyone else is Main Office. */
export async function isRemoteStaff(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await admin.from("users").select("office").eq("id", userId).maybeSingle();
  return data?.office === "remote";
}
