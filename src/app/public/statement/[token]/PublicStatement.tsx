"use client";

import { useState } from "react";
import type { AccountCompanyForPDF } from "@/app/accounts/[id]/SOAPDF";
import { formatMoney } from "@/lib/money";
import { dubaiDate } from "@/lib/dubaiDate";

export type StatementInvoice = { id: string; invoice_number: string; project_name: string; issue_date: string; due_date: string | null; total: number; currency: string };
export type StatementPayment = { invoice_id: string; amount: number; payment_date: string | null };

function date(value: string | null | undefined) {
  if (!value) return "–";
  const parsed = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? "–" : parsed.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** The page a client sees from a shared statement link. Read-only, with a PDF download. */
export default function PublicStatement({ company, invoices, payments }: { company: AccountCompanyForPDF; invoices: StatementInvoice[]; payments: StatementPayment[] }) {
  const [downloading, setDownloading] = useState(false);
  const name = company.legal_name || company.name;
  const currency = invoices[0]?.currency ?? "AED";
  const today = dubaiDate();
  const paidBy: Record<string, number> = {};
  const paidOn: Record<string, string> = {};
  payments.forEach((payment) => {
    paidBy[payment.invoice_id] = (paidBy[payment.invoice_id] ?? 0) + payment.amount;
    const day = payment.payment_date?.slice(0, 10);
    if (day && (!paidOn[payment.invoice_id] || day > paidOn[payment.invoice_id])) paidOn[payment.invoice_id] = day;
  });
  const rows = invoices.map((invoice) => {
    const paid = Math.min(invoice.total, paidBy[invoice.id] ?? 0);
    const balance = Math.max(0, invoice.total - paid);
    const notDue = balance > 0 && !!invoice.due_date && invoice.due_date.slice(0, 10) > today;
    return { invoice, paid, balance, notDue, overdue: balance > 0 && !notDue && !!invoice.due_date };
  });
  const invoiced = rows.reduce((sum, row) => sum + row.invoice.total, 0);
  const paid = rows.reduce((sum, row) => sum + row.paid, 0);
  const notDue = rows.reduce((sum, row) => sum + (row.notDue ? row.balance : 0), 0);
  const balanceDue = rows.reduce((sum, row) => sum + (row.notDue ? 0 : row.balance), 0);

  async function downloadPdf() {
    setDownloading(true);
    try {
      const [{ pdf }, { SOADocument }] = await Promise.all([import("@react-pdf/renderer"), import("@/app/accounts/[id]/SOAPDF")]);
      const blob = await pdf(
        <SOADocument
          clientName={name}
          company={company}
          invoices={invoices}
          payments={payments}
          accountBalance={notDue + balanceDue}
          generatedAt={new Date()}
          period="All dates"
        />,
      ).toBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Statement of Account - ${name}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <main className="min-h-screen bg-brand-cream px-4 py-8 text-slate-800 sm:py-12 print:bg-white print:p-0">
      <div className="mx-auto max-w-4xl">
        <div className="mb-4 flex flex-wrap items-center justify-end gap-2 print:hidden">
          <button type="button" onClick={() => window.print()} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50">
            Print
          </button>
          <button type="button" onClick={() => void downloadPdf()} disabled={downloading} className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {downloading ? "Preparing PDF..." : "Download PDF"}
          </button>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10 print:border-0 print:shadow-none">
          <div className="flex flex-wrap items-start justify-between gap-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logos/mutant-logo.png" alt="Mutant Media" className="h-10 w-auto" />
            <div className="text-right">
              <h1 className="text-2xl font-bold tracking-tight text-brand-olive">Statement of account</h1>
              <p className="mt-1 text-sm text-slate-500">As of {date(today)}</p>
            </div>
          </div>

          <div className="mt-8">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Bill to</p>
            <p className="mt-1 font-semibold text-slate-900">{name}</p>
            {company.trn && <p className="text-sm text-slate-600">TRN: {company.trn}</p>}
          </div>

          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Invoiced", formatMoney(invoiced, currency), "text-slate-900"],
              ["Paid", formatMoney(paid, currency), "text-slate-900"],
              ["Not due", formatMoney(notDue, currency), "text-slate-900"],
              ["Balance due", formatMoney(balanceDue, currency), balanceDue > 0 ? "text-rose-700" : "text-slate-900"],
            ].map(([label, value, tone]) => (
              <div key={label} className="rounded-xl border border-slate-200 p-4">
                <p className="text-xs font-medium text-slate-500">{label}</p>
                <p className={`mt-1 text-lg font-bold ${tone}`}>{value}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-sm [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2">Invoice</th>
                  <th className="px-3 py-2">Description</th>
                  <th className="px-3 py-2">Invoice date</th>
                  <th className="px-3 py-2">Due date</th>
                  <th className="px-3 py-2">Paid on</th>
                  <th className="px-3 py-2 text-right">Total</th>
                  <th className="px-3 py-2 text-right">Paid</th>
                  <th className="px-3 py-2 text-right">Balance</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-6 text-center text-slate-500">No invoices.</td>
                  </tr>
                ) : (
                  rows.map(({ invoice, paid: paidAmount, balance, overdue }) => (
                    <tr key={invoice.id} className="border-b border-slate-100 last:border-b-0">
                      <td className="px-3 py-2 font-medium text-slate-900">{invoice.invoice_number}</td>
                      <td className="px-3 py-2 text-slate-600">{invoice.project_name}</td>
                      <td className="px-3 py-2 text-slate-600">{date(invoice.issue_date)}</td>
                      <td className={`px-3 py-2 ${overdue ? "font-semibold text-rose-700" : "text-slate-600"}`}>{date(invoice.due_date)}</td>
                      <td className="px-3 py-2 text-slate-600">{date(paidOn[invoice.id])}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-900">{formatMoney(invoice.total, invoice.currency)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-600">{formatMoney(paidAmount, invoice.currency)}</td>
                      <td className={`px-3 py-2 text-right font-semibold tabular-nums ${balance > 0 ? "text-slate-900" : "text-brand-olive"}`}>{balance > 0 ? formatMoney(balance, invoice.currency) : "Paid"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <p className="mt-6 text-xs text-slate-500">
            Please include the invoice number as a reference when making your payment. For any questions about this statement, contact finance@mutant.ae.
          </p>
        </div>
      </div>
    </main>
  );
}
