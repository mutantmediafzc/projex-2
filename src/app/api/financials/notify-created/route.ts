import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { INVOICE_SELECT, notifyCreated, type InvoiceRow } from "@/lib/invoiceNotifications";

/** POST { invoiceId }: a quote or invoice was just created. Sends "New quotation" or "Invoice created" once. */
export async function POST(request: NextRequest) {
  const authorization = request.headers.get("authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : null;
  if (!token) return NextResponse.json({ error: "You must be signed in." }, { status: 401 });
  const { data: auth } = await supabaseAdmin.auth.getUser(token);
  if (!auth.user) return NextResponse.json({ error: "You must be signed in." }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  if (typeof body.invoiceId !== "string") return NextResponse.json({ error: "Missing invoice." }, { status: 400 });

  // Claim the record first so a double call cannot notify twice.
  const { data: claimed } = await supabaseAdmin
    .from("invoices")
    .update({ created_notified_at: new Date().toISOString() })
    .eq("id", body.invoiceId)
    .is("created_notified_at", null)
    .select(INVOICE_SELECT)
    .maybeSingle();
  if (!claimed) return NextResponse.json({ notified: 0 });

  const notified = await notifyCreated(claimed as InvoiceRow, auth.user.id);
  return NextResponse.json({ notified });
}
