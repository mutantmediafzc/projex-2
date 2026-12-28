import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { AccountCompanyForPDF } from "@/app/accounts/[id]/SOAPDF";
import PublicStatement, { type StatementInvoice, type StatementPayment } from "./PublicStatement";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mutant Media",
  robots: { index: false, follow: false },
};

/** Client-facing statement of account, opened from the link shared from Accounts. */
export default async function PublicStatementPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{32}$/.test(token)) notFound();

  const { data: company } = await supabaseAdmin
    .from("companies")
    .select("id, name, legal_name, website, street_address, postal_code, trn, town, country")
    .eq("statement_token", token)
    .maybeSingle();
  if (!company) notFound();

  const { data: projects } = await supabaseAdmin.from("projects").select("id, name").eq("company_id", company.id);
  const names = new Map((projects ?? []).map((project) => [project.id as string, project.name as string]));
  const ids = [...names.keys()];

  const [{ data: invoiceRows }, { data: deletions }] = ids.length
    ? await Promise.all([
        supabaseAdmin
          .from("invoices")
          .select("id, project_id, invoice_number, issue_date, due_date, total, currency")
          .eq("invoice_type", "invoice")
          .in("project_id", ids)
          .not("status", "in", "(cancelled,draft)")
          .order("issue_date"),
        supabaseAdmin.from("invoice_deletions").select("invoice_id"),
      ])
    : [{ data: [] }, { data: [] }];
  const deleted = new Set((deletions ?? []).map((row) => row.invoice_id as string));
  const invoices: StatementInvoice[] = (invoiceRows ?? [])
    .filter((row) => !deleted.has(row.id as string))
    .map((row) => ({
      id: row.id as string,
      invoice_number: row.invoice_number as string,
      project_name: names.get(row.project_id as string) ?? "",
      issue_date: row.issue_date as string,
      due_date: (row.due_date as string | null) ?? null,
      total: Number(row.total) || 0,
      currency: (row.currency as string) || "AED",
    }));

  const { data: paymentRows } = invoices.length
    ? await supabaseAdmin.from("invoice_payments").select("invoice_id, amount, payment_date").in("invoice_id", invoices.map((invoice) => invoice.id))
    : { data: [] };
  const payments: StatementPayment[] = (paymentRows ?? []).map((row) => ({
    invoice_id: row.invoice_id as string,
    amount: Number(row.amount) || 0,
    payment_date: (row.payment_date as string | null) ?? null,
  }));

  return <PublicStatement company={company as AccountCompanyForPDF} invoices={invoices} payments={payments} />;
}
