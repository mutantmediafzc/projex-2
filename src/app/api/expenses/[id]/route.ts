import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { EXPENSE_SELECT, expenseCaller, notifyExpenseDecision } from "@/lib/expensesServer";
import { isExpenseStatus, readExpenseBody } from "../shared";

/**
 * PATCH: edit an expense. The person who asked can change their own request while it is still Requested.
 * People who manage expenses can edit any expense and change its status; the person who asked is told when it
 * becomes Approved, Rejected or Paid.
 */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const caller = await expenseCaller(request);
  if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const { id } = await context.params;
  const { data: current } = await supabaseAdmin.from("financial_expenses").select("id, status, requested_by").eq("id", id).maybeSingle();
  if (!current) return NextResponse.json({ error: "Expense not found." }, { status: 404 });

  const own = current.requested_by === caller.id;
  if (!caller.isManager && !(own && current.status === "requested")) {
    return NextResponse.json({ error: "You can only change your own requests while they are still Requested." }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.statusOnly !== true) {
    const parsed = readExpenseBody(body);
    if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
    Object.assign(update, parsed.row);
  }
  // Marking paid from the list can carry the receipt number.
  if (body.statusOnly === true && typeof body.receipt_number === "string" && body.receipt_number.trim()) update.receipt_number = body.receipt_number.trim().slice(0, 100);
  const statusChanged = caller.isManager && isExpenseStatus(body.status) && body.status !== current.status;
  if (statusChanged) Object.assign(update, { status: body.status, decided_by: caller.id, decided_at: new Date().toISOString() });

  const { data, error } = await supabaseAdmin.from("financial_expenses").update(update).eq("id", id).select(EXPENSE_SELECT).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (statusChanged && data.status !== "requested") {
    await notifyExpenseDecision(data, caller, typeof body.decisionNote === "string" ? body.decisionNote.trim().slice(0, 500) : null);
  }
  return NextResponse.json({ expense: data });
}
