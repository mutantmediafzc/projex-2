import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { EXPENSE_SELECT, expenseCaller, notifyExpenseSubmitted } from "@/lib/expensesServer";
import { isExpenseStatus, readExpenseBody } from "./shared";

/** GET: your own expense requests, or everyone's with ?scope=all (people who manage expenses). */
export async function GET(request: NextRequest) {
  const caller = await expenseCaller(request);
  if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const all = request.nextUrl.searchParams.get("scope") === "all";
  if (all && !caller.isManager) return NextResponse.json({ error: "You can only see your own requests." }, { status: 403 });

  const rows = [];
  for (let from = 0; ; from += 1000) {
    let query = supabaseAdmin.from("financial_expenses").select(EXPENSE_SELECT).order("expense_date", { ascending: false }).order("created_at", { ascending: false }).range(from, from + 999);
    if (!all) query = query.eq("requested_by", caller.id);
    const { data, error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return NextResponse.json({ expenses: rows, isManager: caller.isManager, userId: caller.id });
}

/** POST: a new expense. Staff requests start as Requested; people who manage expenses can set any status. Accounts are notified of requests. */
export async function POST(request: NextRequest) {
  const caller = await expenseCaller(request);
  if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const parsed = readExpenseBody(body);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const status = caller.isManager && isExpenseStatus(body.status) ? body.status : "requested";

  const { data, error } = await supabaseAdmin
    .from("financial_expenses")
    .insert({
      ...parsed.row,
      status,
      requested_by: caller.id,
      created_by: caller.id,
      ...(status !== "requested" ? { decided_by: caller.id, decided_at: new Date().toISOString() } : {}),
    })
    .select(EXPENSE_SELECT)
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (status === "requested") await notifyExpenseSubmitted(data, caller);
  return NextResponse.json({ expense: data }, { status: 201 });
}
