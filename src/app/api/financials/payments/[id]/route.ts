import { isSuperRole } from "@/lib/userRoleAccess";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { callerWithRole } from "@/lib/userRoleAccess";

/**
 * Removes a recorded payment (Super Admins only). A copy is kept in invoice_payment_removed_backup, and the
 * invoice goes back to Active, or Overdue if it's past due, once it's no longer fully paid.
 */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const caller = await callerWithRole(request);
  if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (!isSuperRole(caller.role)) return NextResponse.json({ error: "Only Super Admins can remove payments." }, { status: 403 });

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Invalid payment ID" }, { status: 400 });

  const { data: payment } = await supabaseAdmin.from("invoice_payments").select("*").eq("id", id).maybeSingle();
  if (!payment) return NextResponse.json({ error: "Payment not found" }, { status: 404 });

  const { error: backupError } = await supabaseAdmin.from("invoice_payment_removed_backup").insert({ ...payment, removed_at: new Date().toISOString() });
  if (backupError) return NextResponse.json({ error: "Couldn't keep a copy of the payment, so it wasn't removed." }, { status: 500 });
  const { error } = await supabaseAdmin.from("invoice_payments").delete().eq("id", id);
  if (error) return NextResponse.json({ error: "Couldn't remove the payment." }, { status: 500 });

  const [{ data: invoice }, { data: rest }] = await Promise.all([
    supabaseAdmin.from("invoices").select("id, status, total, due_date, issue_date").eq("id", payment.invoice_id).maybeSingle(),
    supabaseAdmin.from("invoice_payments").select("amount").eq("invoice_id", payment.invoice_id),
  ]);
  if (invoice && invoice.status !== "cancelled" && invoice.status !== "draft") {
    const paid = (rest ?? []).reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
    if (Number(invoice.total) - paid > 0.01) {
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      const due = String(invoice.due_date || invoice.issue_date || "").slice(0, 10);
      const status = due && due <= today ? "overdue" : "active";
      await supabaseAdmin.from("invoices").update({ status, paid_date: null, updated_at: new Date().toISOString() }).eq("id", invoice.id);
    }
  }
  return NextResponse.json({ success: true });
}
