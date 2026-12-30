import { notFound } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { findPortal, receiptNumber } from "@/lib/portal";
import { loadSharedInvoice } from "@/app/public/invoice/[token]/load";
import type { Payment } from "@/app/projects/[id]/PaymentModal";
import ReceiptView from "./ReceiptView";

export const dynamic = "force-dynamic";

/** One payment's receipt inside the portal; Download PDF gives the usual receipt document. */
export default async function PortalReceipt({ params }: { params: Promise<{ token: string; receipt: string }> }) {
  const { token, receipt } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(receipt)) notFound();
  const { company } = await findPortal(token);
  if (!company) notFound();

  const { data: payment } = await supabaseAdmin.from("invoice_payments").select("*").eq("id", receipt).maybeSingle();
  if (!payment) notFound();
  // Only receipts for this client's own invoices.
  const { data: inv } = await supabaseAdmin.from("invoices").select("share_token, status, project_id").eq("id", payment.invoice_id).maybeSingle();
  const { data: project } = inv?.project_id ? await supabaseAdmin.from("projects").select("company_id").eq("id", inv.project_id).maybeSingle() : { data: null };
  if (!inv?.share_token || project?.company_id !== company.id || inv.status === "draft" || inv.status === "cancelled") notFound();

  const found = await loadSharedInvoice(inv.share_token as string);
  if (!found) notFound();
  const { data: all } = await supabaseAdmin.from("invoice_payments").select("*").eq("invoice_id", payment.invoice_id).order("payment_date");
  const toPayment = (p: Record<string, unknown>) => ({ ...(p as unknown as Payment), amount: Number(p.amount) || 0, receipt_number: receiptNumber(p.receipt_number as string | null, found.invoice.invoice_number) });

  return <ReceiptView portalToken={token} invoiceToken={inv.share_token as string} invoice={found.invoice} settings={found.settings} payment={toPayment(payment)} allPayments={(all ?? []).map(toPayment)} />;
}
