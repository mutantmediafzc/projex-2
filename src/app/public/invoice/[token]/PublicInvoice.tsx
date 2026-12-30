"use client";

import RichDescription from "@/components/RichDescription";

import { useState } from "react";
import type { Invoice, InvoiceSettings } from "@/app/projects/[id]/InvoiceManagement";
import { formatMoney } from "@/lib/money";
import { MUTANT_BANK } from "@/lib/mutantBank";

const MUTANT_LOGO = "/logos/mutant-logo.png";

function money(amount: number, currency: string) {
  return formatMoney(amount, currency);
}

function date(value: string | null | undefined) {
  if (!value) return null;
  const parsed = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

/** The page a client sees from a shared quote or invoice link. Read-only, with a PDF download. */
export default function PublicInvoice({ invoice, settings, paid }: { invoice: Invoice; settings: InvoiceSettings | null; paid: number }) {
  const [downloading, setDownloading] = useState(false);
  const isQuote = invoice.invoice_type === "quote";
  const noun = isQuote ? "Quote" : "Invoice";
  const currency = invoice.currency || "AED";
  const items = invoice.items ?? [];
  const balance = Math.max(0, invoice.total - paid);
  const perItemVat = items.some((item) => item.tax_rate != null);
  const company = {
    name: invoice.company_name || settings?.company_name || "Mutant Media",
    logo: invoice.company_logo_url || settings?.company_logo_url || MUTANT_LOGO,
    address: invoice.company_address || settings?.company_address,
    phone: invoice.company_phone || settings?.company_phone,
    email: invoice.company_email || settings?.company_email,
  };
  // Mutant Media's bank details, the same as on the invoice PDF.
  const bank = { name: MUTANT_BANK.bank, account: MUTANT_BANK.account, iban: MUTANT_BANK.iban, swift: MUTANT_BANK.swift };

  const badge = (() => {
    if (invoice.status === "cancelled") return { label: "Cancelled", style: "bg-slate-200 text-slate-700" };
    if (isQuote) return invoice.status === "accepted" ? { label: "Accepted", style: "bg-brand-olive-tint text-brand-olive" } : null;
    if (invoice.status === "paid" || (invoice.total > 0 && balance <= 0.01)) return { label: "Paid", style: "bg-brand-olive-tint text-brand-olive" };
    if (invoice.status === "overdue") return { label: "Overdue", style: "bg-rose-100 text-rose-700" };
    if (paid > 0) return { label: "Part paid", style: "bg-amber-100 text-amber-800" };
    return null;
  })();

  async function downloadPdf() {
    setDownloading(true);
    try {
      const [{ pdf }, { default: InvoiceDocument }] = await Promise.all([import("@react-pdf/renderer"), import("@/app/projects/[id]/InvoicePDF")]);
      const blob = await pdf(<InvoiceDocument invoice={invoice} settings={settings} />).toBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${invoice.invoice_number}.pdf`;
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
      <div className="mx-auto max-w-3xl">
        <div className="mb-4 flex flex-wrap items-center justify-end gap-2 print:hidden">
          <button type="button" onClick={() => window.print()} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50">
            Print
          </button>
          <button type="button" onClick={() => void downloadPdf()} disabled={downloading} className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {downloading ? "Preparing PDF..." : "Download PDF"}
          </button>
        </div>

        {invoice.status === "cancelled" && (
          <div className="mb-4 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700 print:hidden">This {noun.toLowerCase()} has been cancelled.</div>
        )}

        <article className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-10 print:border-0 print:p-0">
          {/* Header */}
          <header className="flex flex-wrap items-start justify-between gap-6 border-b border-slate-200 pb-6">
            <div className="min-w-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={company.logo} alt={company.name} className="h-10 w-auto object-contain" />
              <div className="mt-3 space-y-0.5 text-xs text-slate-500">
                <p className="font-semibold text-slate-800">{company.name}</p>
                {company.address && <p className="whitespace-pre-line">{company.address}</p>}
                {company.phone && <p>{company.phone}</p>}
                {company.email && <p>{company.email}</p>}
              </div>
            </div>
            <div className="text-right">
              <h1 className="text-3xl font-semibold text-slate-900">{noun}</h1>
              <p className="mt-1 text-sm text-slate-500">{invoice.invoice_number}</p>
              {badge && <span className={`mt-2 inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.style}`}>{badge.label}</span>}
            </div>
          </header>

          {/* Who and when */}
          <section className="grid gap-6 border-b border-slate-200 py-6 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium text-slate-500">{isQuote ? "Prepared for" : "Bill to"}</p>
              <p className="mt-1 font-semibold text-slate-900">{invoice.client_name}</p>
              {invoice.contact_name && <p className="text-sm text-slate-700">Attn: {invoice.contact_name}</p>}
              <div className="mt-0.5 space-y-0.5 text-sm text-slate-600">
                {invoice.client_address && <p className="whitespace-pre-line">{invoice.client_address}</p>}
                {invoice.client_email && <p>{invoice.client_email}</p>}
                {invoice.client_phone && <p>{invoice.client_phone}</p>}
                {invoice.client_trn && <p>TRN {invoice.client_trn}</p>}
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:text-right">
              <div>
                <dt className="text-xs font-medium text-slate-500">Issue date</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{date(invoice.issue_date) ?? "—"}</dd>
              </div>
              {invoice.due_date && (
                <div>
                  <dt className="text-xs font-medium text-slate-500">{isQuote ? "Valid until" : "Due date"}</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">{date(invoice.due_date)}</dd>
                </div>
              )}
              {!isQuote && (
                <div className="col-span-2">
                  <dt className="text-xs font-medium text-slate-500">Amount due</dt>
                  <dd className="mt-0.5 text-xl font-semibold text-slate-900">{money(balance, currency)}</dd>
                </div>
              )}
            </dl>
          </section>

          {/* Items */}
          <section className="py-6">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                  <th className="pb-2 font-medium">Description</th>
                  <th className="hidden pb-2 text-right font-medium sm:table-cell">Qty</th>
                  <th className="hidden pb-2 text-right font-medium sm:table-cell">Price</th>
                  <th className="pb-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr key={item.id} className="align-top">
                    <td className="py-3 pr-4">
                      <RichDescription text={item.description} className="text-slate-800" />
                      <p className="mt-0.5 text-xs text-slate-500 sm:hidden">{item.quantity} × {money(item.unit_price, currency)}</p>
                      {item.tax_rate != null && <p className="mt-0.5 text-xs text-slate-500">VAT {item.tax_rate}%</p>}
                    </td>
                    <td className="hidden py-3 text-right text-slate-600 sm:table-cell">{item.quantity}</td>
                    <td className="hidden py-3 text-right text-slate-600 sm:table-cell">{money(item.unit_price, currency)}</td>
                    <td className="py-3 text-right font-medium text-slate-900">{money(item.amount, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <dl className="ml-auto mt-4 w-full max-w-xs space-y-1.5 text-sm">
              <div className="flex justify-between"><dt className="text-slate-500">Subtotal</dt><dd className="text-slate-900">{money(invoice.subtotal, currency)}</dd></div>
              {invoice.discount_amount > 0 && (
                <div className="flex justify-between"><dt className="text-slate-500">Discount</dt><dd className="text-slate-900">-{money(invoice.discount_amount, currency)}</dd></div>
              )}
              {invoice.tax_amount > 0 && (
                <div className="flex justify-between"><dt className="text-slate-500">{perItemVat ? "VAT" : `VAT (${invoice.tax_rate}%)`}</dt><dd className="text-slate-900">{money(invoice.tax_amount, currency)}</dd></div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold"><dt className="text-slate-900">Total</dt><dd className="text-slate-900">{money(invoice.total, currency)}</dd></div>
              {!isQuote && paid > 0 && (
                <>
                  <div className="flex justify-between"><dt className="text-slate-500">Paid</dt><dd className="text-brand-olive">-{money(paid, currency)}</dd></div>
                  <div className="flex justify-between font-semibold"><dt className="text-slate-900">Balance due</dt><dd className="text-slate-900">{money(balance, currency)}</dd></div>
                </>
              )}
            </dl>
          </section>

          {/* Payment schedule */}
          {(invoice.payment_breakdowns?.length ?? 0) > 0 && (
            <section className="border-t border-slate-200 py-6">
              <h2 className="text-sm font-semibold text-slate-900">
                Payment schedule{invoice.payment_breakdown_parent_invoice_number ? ` for ${invoice.payment_breakdown_parent_invoice_number}` : ""}
              </h2>
              <ul className="mt-3 divide-y divide-slate-100 text-sm">
                {invoice.payment_breakdowns!.map((part) => (
                  <li key={part.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="text-slate-700">{part.description}{part.due_date ? <span className="text-slate-500"> • {date(part.due_date)}</span> : null}</span>
                    <span className="flex items-center gap-2">
                      {part.status === "paid" && <span className="rounded-full bg-brand-olive-tint px-2 py-0.5 text-[11px] font-semibold text-brand-olive">Paid</span>}
                      <span className="font-medium text-slate-900">{money(part.amount, currency)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Notes */}
          {invoice.notes && (
            <section className="border-t border-slate-200 py-6">
              <h2 className="text-sm font-semibold text-slate-900">Notes</h2>
              <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{invoice.notes}</p>
            </section>
          )}

          {/* How to pay */}
          {!isQuote && balance > 0.01 && invoice.status !== "cancelled" && (bank.name || bank.iban || bank.account) && (
            <section className="border-t border-slate-200 pt-6">
              <h2 className="text-sm font-semibold text-slate-900">How to pay</h2>
              <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
                {bank.name && <div><dt className="text-xs text-slate-500">Bank</dt><dd className="mt-0.5 text-slate-900">{bank.name}</dd></div>}
                {bank.account && <div><dt className="text-xs text-slate-500">Account number</dt><dd className="mt-0.5 text-slate-900">{bank.account}</dd></div>}
                {bank.iban && <div><dt className="text-xs text-slate-500">IBAN</dt><dd className="mt-0.5 break-words text-slate-900">{bank.iban}</dd></div>}
                <div><dt className="text-xs text-slate-500">Swift code</dt><dd className="mt-0.5 text-slate-900">{bank.swift}</dd></div>
              </dl>
              <p className="mt-3 text-xs text-slate-500">Please use {invoice.invoice_number} as the payment reference.</p>
            </section>
          )}
        </article>

        {company.email && (
          <p className="mt-6 text-center text-xs text-slate-500 print:hidden">
            Questions about this {noun.toLowerCase()}? Email <a href={`mailto:${company.email}`} className="font-semibold text-brand-olive hover:underline">{company.email}</a>
          </p>
        )}
      </div>
    </main>
  );
}
