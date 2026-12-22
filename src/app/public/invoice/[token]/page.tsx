import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { Invoice, InvoiceItem, InvoicePaymentBreakdown, InvoiceSettings } from "@/app/projects/[id]/InvoiceManagement";
import PublicInvoice from "./PublicInvoice";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mutant Media",
  robots: { index: false, follow: false },
};

/** Client-facing quote or invoice, opened from the link shared from Quotations / Invoices. */
export default async function PublicInvoicePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{32}$/.test(token)) notFound();

  const { data: invoice } = await supabaseAdmin.from("invoices").select("*").eq("share_token", token).maybeSingle();
  if (!invoice) notFound();

  const [{ data: deletion }, { data: items }, { data: breakdowns }, { data: payments }, { data: source }, { data: settings }] = await Promise.all([
    supabaseAdmin.from("invoice_deletions").select("invoice_id").eq("invoice_id", invoice.id).maybeSingle(),
    supabaseAdmin.from("invoice_items").select("*").eq("invoice_id", invoice.id).order("sort_order"),
    supabaseAdmin.from("invoice_payment_breakdowns").select("id, description, amount, due_date, status, sort_order").eq("invoice_id", invoice.id).order("sort_order"),
    supabaseAdmin.from("invoice_payments").select("amount").eq("invoice_id", invoice.id),
    supabaseAdmin.from("invoice_payment_breakdowns").select("invoice_id").eq("generated_invoice_id", invoice.id).maybeSingle(),
    invoice.created_by
      ? supabaseAdmin.from("invoice_settings").select("*").eq("user_id", invoice.created_by).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (deletion) notFound();

  // An instalment invoice shows the payment plan of the invoice it came from.
  let paymentBreakdowns = (breakdowns as InvoicePaymentBreakdown[] | null) ?? [];
  let parentNumber: string | undefined;
  if (source?.invoice_id) {
    const [{ data: parent }, { data: parentBreakdowns }] = await Promise.all([
      supabaseAdmin.from("invoices").select("invoice_number").eq("id", source.invoice_id).maybeSingle(),
      supabaseAdmin.from("invoice_payment_breakdowns").select("id, description, amount, due_date, status, sort_order").eq("invoice_id", source.invoice_id).order("sort_order"),
    ]);
    parentNumber = (parent?.invoice_number as string | undefined) ?? undefined;
    paymentBreakdowns = (parentBreakdowns as InvoicePaymentBreakdown[] | null) ?? [];
  }

  const paid = (payments ?? []).reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
  const full: Invoice = {
    ...(invoice as Invoice),
    items: (items as InvoiceItem[] | null) ?? [],
    payment_breakdowns: paymentBreakdowns,
    payment_breakdown_parent_invoice_number: parentNumber,
    is_payment_breakdown_invoice: Boolean(source),
  };

  return <PublicInvoice invoice={full} settings={(settings as InvoiceSettings | null) ?? null} paid={paid} />;
}
