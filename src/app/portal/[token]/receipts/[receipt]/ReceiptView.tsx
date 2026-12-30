"use client";

import Link from "next/link";
import { useState } from "react";
import type { Invoice, InvoiceSettings } from "@/app/projects/[id]/InvoiceManagement";
import type { Payment } from "@/app/projects/[id]/PaymentModal";
import { formatMoney } from "@/lib/money";
import Odometer from "../../Odometer";

const date = (v: string | null | undefined) => {
  if (!v) return null;
  const d = new Date(v.length === 10 ? `${v}T00:00:00` : v);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};

function Kicker({ children, dark = false }: { children: React.ReactNode; dark?: boolean }) {
  return <p className={`text-[11px] font-semibold uppercase tracking-[0.16em] ${dark ? "text-white/60" : "text-[#8F8D87]"}`}>{children}</p>;
}

/** The portal's receipt page: what was paid, when and how, in the portal's design; Download PDF gives the usual receipt. */
export default function ReceiptView({ portalToken, invoiceToken, invoice, settings, payment, allPayments }: { portalToken: string; invoiceToken: string; invoice: Invoice; settings: InvoiceSettings | null; payment: Payment; allPayments: Payment[] }) {
  const [downloading, setDownloading] = useState(false);
  const currency = invoice.currency || "AED";
  const money = (n: number) => formatMoney(n, currency);
  const number = payment.receipt_number || `REC-${invoice.invoice_number}`;
  const paidToDate = allPayments.reduce((s, p) => s + p.amount, 0);
  const balance = Math.max(0, invoice.total - paidToDate);

  async function downloadPdf() {
    setDownloading(true);
    try {
      const [{ pdf }, { ReceiptDocument }] = await Promise.all([import("@react-pdf/renderer"), import("@/app/projects/[id]/ReceiptPDF")]);
      const blob = await pdf(<ReceiptDocument invoice={invoice} payment={payment} allPayments={allPayments} settings={settings} />).toBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${number}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  }

  const rows: [string, string][] = [
    ["Receipt number", number],
    ["Payment date", date(payment.payment_date) ?? "–"],
    ["Payment method", payment.payment_method || "–"],
    ...(payment.reference ? ([["Reference", payment.reference]] as [string, string][]) : []),
    ["Received from", invoice.client_name || "–"],
  ];

  return (
    <div className="w-full space-y-4 px-4 pb-4 md:space-y-5 md:px-6 md:pt-6 lg:px-8">
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/portal/${portalToken}/receipts`} className="flex h-10 items-center gap-2 rounded-full border border-[#ECEAE4] bg-white pl-3 pr-4 text-sm font-medium hover:bg-[#F7F6F3]">
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m15 5-7 7 7 7" />
          </svg>
          All receipts
        </Link>
        <div className="flex-1" />
        <button type="button" onClick={() => void downloadPdf()} disabled={downloading} className="flex h-10 items-center gap-2 rounded-full bg-[#111111] px-5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60">
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" />
          </svg>
          {downloading ? "Preparing PDF…" : "Download PDF"}
        </button>
      </div>

      <div className="flex flex-col gap-1 md:flex-row md:items-end md:justify-between">
        <div>
          <Kicker>Receipt</Kicker>
          <h1 className="mt-1 flex flex-wrap items-center gap-3 text-[32px] font-semibold leading-tight tracking-[-0.04em] md:text-[40px]">
            {number}
            <span className="rounded-full bg-[#EEF7D8] px-3 py-1 text-[13px] font-semibold tracking-normal text-[#3B6212]">Paid</span>
          </h1>
        </div>
        <p className="text-[14px] text-[#6B6A65]">Received {date(payment.payment_date) ?? "–"}</p>
      </div>

      <div className="grid gap-4 md:grid-cols-[1.4fr_1fr] md:gap-5">
        <section className="min-w-0 rounded-[24px] bg-[#141413] p-4 text-white md:p-6">
          <Kicker dark>Amount received</Kicker>
          <p className="mt-3 text-[44px] font-semibold leading-none tracking-[-0.045em] md:text-[56px]">
            <Odometer value={money(payment.amount)} />
          </p>
          <p className="mt-3 text-[14px] text-white/70">Thank you for your payment.</p>
        </section>
        <div className="grid grid-cols-2 gap-4">
          {[
            { label: "Invoice total", value: money(invoice.total) },
            { label: "Paid to date", value: money(paidToDate) },
            { label: "Balance", value: money(balance) },
            { label: "Invoice", value: invoice.invoice_number },
          ].map((s) => (
            <div key={s.label} className="flex flex-col justify-between rounded-[22px] border border-[#ECEAE4] bg-white px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">{s.label}</p>
              <p className="mt-2 break-words text-[20px] font-semibold tracking-[-0.03em]">{s.value}</p>
            </div>
          ))}
        </div>
      </div>

      <section className="min-w-0 rounded-[24px] border border-[#ECEAE4] bg-white p-4 md:p-6">
        <Kicker>Payment details</Kicker>
        <dl className="mt-3 divide-y divide-[#F1F0EC]">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-4 py-3">
              <dt className="text-[14px] text-[#6B6A65]">{k}</dt>
              <dd className="text-right text-[15px] font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
        {invoiceToken && (
          <Link href={`/portal/${portalToken}/invoices/${invoiceToken}`} className="mt-3 inline-block text-[13px] font-medium text-[#3B6212]">
            View invoice {invoice.invoice_number}
          </Link>
        )}
      </section>
    </div>
  );
}
