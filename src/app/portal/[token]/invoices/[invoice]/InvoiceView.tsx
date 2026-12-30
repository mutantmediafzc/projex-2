"use client";

import { richToPlain } from "@/lib/richText";

import Link from "next/link";
import { useState } from "react";
import type { Invoice, InvoiceSettings } from "@/app/projects/[id]/InvoiceManagement";
import { formatMoney } from "@/lib/money";
import { MUTANT_BANK } from "@/lib/mutantBank";
import Odometer from "../../Odometer";
import { usePortal } from "../../portalData";
import { invoicePill, invoiceStage } from "@/lib/invoiceStage";

const date = (v: string | null | undefined) => {
  if (!v) return null;
  const d = new Date(v.length === 10 ? `${v}T00:00:00` : v);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};

/** An item's description as a title and its points: the first line, then every "•" or "-" point after it. */
function splitItem(text: string) {
  const [first, ...rest] = (text || "").split("\n");
  const firstParts = first.split("•").map((s) => s.trim()).filter(Boolean);
  const title = firstParts.shift() ?? "";
  const points = [...firstParts, ...rest.flatMap((l) => l.split("•"))].map((s) => s.replace(/^[-–\s]+/, "").trim()).filter(Boolean);
  return { title, points };
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`min-w-0 rounded-[24px] border border-[#ECEAE4] p-4 md:p-6 ${/\bbg-/.test(className) ? "" : "bg-white"} ${className}`}>{children}</section>;
}
function Kicker({ children, dark = false }: { children: React.ReactNode; dark?: boolean }) {
  return <p className={`text-[11px] font-semibold uppercase tracking-[0.16em] ${dark ? "text-white/60" : "text-[#8F8D87]"}`}>{children}</p>;
}

/** The portal's invoice and quote page: the same content as the shared invoice, in the portal's design. */
export default function InvoiceView({ portalToken, invoice, settings, paid }: { portalToken: string; invoice: Invoice; settings: InvoiceSettings | null; paid: number }) {
  const [downloading, setDownloading] = useState(false);
  const { data: portal } = usePortal();
  const receipts = (portal?.receipts ?? []).filter((r) => r.invoiceNumber === invoice.invoice_number);
  const isQuote = invoice.invoice_type === "quote";
  const noun = isQuote ? "Quote" : "Invoice";
  const currency = invoice.currency || "AED";
  const money = (n: number) => formatMoney(n, currency);
  const items = invoice.items ?? [];
  const balance = Math.max(0, invoice.total - paid);
  const perItemVat = items.some((i) => i.tax_rate != null);
  const company = {
    name: invoice.company_name || settings?.company_name || "Mutant Media",
    address: invoice.company_address || settings?.company_address,
    phone: invoice.company_phone || settings?.company_phone,
    email: invoice.company_email || settings?.company_email,
  };
  const isPaid = !isQuote && (invoice.status === "paid" || (invoice.total > 0 && balance <= 0.01));
  const status = (() => {
    if (invoice.status === "cancelled") return { label: "Cancelled", cls: "bg-[#F1F0EC] text-[#55544F]" };
    if (isQuote) return invoice.status === "accepted" ? { label: "Accepted", cls: "bg-[#EEF7D8] text-[#3B6212]" } : { label: "Quote", cls: "bg-[#F1F0EC] text-[#55544F]" };
    if (isPaid) return { label: "Paid", cls: "bg-[#EEF7D8] text-[#3B6212]" };
    const { stage, days } = invoiceStage(invoice);
    const pill = invoicePill(stage, days);
    if (pill && stage !== "upcoming") return { label: pill.label, cls: pill.tone };
    if (paid > 0) return { label: "Part paid", cls: "bg-[#FDF0E3] text-[#B4600F]" };
    return pill ? { label: pill.label, cls: pill.tone } : { label: "Upcoming", cls: "bg-[#F1F0EC] text-[#55544F]" };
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
    <div className="w-full space-y-4 px-4 pb-4 md:space-y-5 md:px-6 md:pt-6 lg:px-8">
      {/* Back to the list, the number and its status, and the PDF */}
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/portal/${portalToken}/invoices${isQuote ? "?tab=quote" : ""}`} className="flex h-10 items-center gap-2 rounded-full border border-[#ECEAE4] bg-white pl-3 pr-4 text-sm font-medium hover:bg-[#F7F6F3]">
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m15 5-7 7 7 7" />
          </svg>
          All {isQuote ? "quotes" : "invoices"}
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
          <Kicker>{noun}</Kicker>
          <h1 className="mt-1 flex flex-wrap items-center gap-3 text-[32px] font-semibold leading-tight tracking-[-0.04em] md:text-[40px]">
            {invoice.invoice_number}
            <span className={`rounded-full px-3 py-1 text-[13px] font-semibold tracking-normal ${status.cls}`}>{status.label}</span>
          </h1>
        </div>
        <p className="text-[14px] text-[#6B6A65]">Issued {date(invoice.issue_date) ?? "–"}</p>
      </div>

      {/* The figure that matters, then the dates */}
      <div className="grid gap-4 md:grid-cols-[1.4fr_1fr] md:gap-5">
        <Card className="bg-[#141413] text-white">
          <Kicker dark>{isQuote ? "Quote total" : isPaid ? "Paid in full" : "Amount due"}</Kicker>
          <p className="mt-3 text-[44px] font-semibold leading-none tracking-[-0.045em] md:text-[56px]">
            <Odometer value={money(isQuote || isPaid ? invoice.total : balance)} />
          </p>
          {!isQuote && !isPaid && invoice.due_date && <p className="mt-3 text-[14px] text-white/70">Due {date(invoice.due_date)}</p>}
          {isQuote && invoice.due_date && <p className="mt-3 text-[14px] text-white/70">Valid until {date(invoice.due_date)}</p>}
        </Card>
        <div className="grid grid-cols-2 gap-4">
          {[
            { label: "Total", value: money(invoice.total) },
            { label: isQuote ? "Valid until" : "Due date", value: date(invoice.due_date) ?? "–" },
            { label: "Paid", value: isQuote ? "–" : money(paid) },
            { label: "Issue date", value: date(invoice.issue_date) ?? "–" },
          ].map((s) => (
            <div key={s.label} className="flex flex-col justify-between rounded-[22px] border border-[#ECEAE4] bg-white px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">{s.label}</p>
              <p className="mt-2 text-[20px] font-semibold tracking-[-0.03em]">{s.value}</p>
            </div>
          ))}
        </div>
      </div>

      {receipts.length > 0 && (
        <Card>
          <Kicker>{receipts.length === 1 ? "Receipt" : "Receipts"}</Kicker>
          <div className="mt-2 divide-y divide-[#F1F0EC]">
            {receipts.map((r) => (
              <Link key={r.id} href={`/portal/${portalToken}/receipts/${r.id}`} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold">{r.number}</p>
                  <p className="text-[13px] text-[#8F8D87]">Paid {date(r.date) ?? ""}{r.method ? ` · ${r.method}` : ""}</p>
                </div>
                <p className="text-[17px] font-semibold tracking-[-0.02em]">{money(r.amount)}</p>
                <span className="text-[13px] font-medium text-[#3B6212]">View</span>
              </Link>
            ))}
          </div>
        </Card>
      )}

      {invoice.status === "cancelled" && <Card className="bg-[#F7F6F3] text-[14px] text-[#55544F]">This {noun.toLowerCase()} has been cancelled.</Card>}

      {/* Who it's from and who it's for */}
      <div className="grid gap-4 md:grid-cols-2 md:gap-5">
        <Card>
          <Kicker>From</Kicker>
          <p className="mt-2 text-[17px] font-semibold">{company.name}</p>
          <div className="mt-1 space-y-0.5 text-[14px] text-[#55544F]">
            {company.address && <p className="whitespace-pre-line">{company.address}</p>}
            {company.phone && <p>{company.phone}</p>}
            {company.email && <p>{company.email}</p>}
          </div>
        </Card>
        <Card>
          <Kicker>{isQuote ? "Prepared for" : "Bill to"}</Kicker>
          <p className="mt-2 text-[17px] font-semibold">{invoice.client_name}</p>
          <div className="mt-1 space-y-0.5 text-[14px] text-[#55544F]">
            {invoice.contact_name && <p>Attn: {invoice.contact_name}</p>}
            {invoice.client_address && <p className="whitespace-pre-line">{invoice.client_address}</p>}
            {invoice.client_email && <p>{invoice.client_email}</p>}
            {invoice.client_phone && <p>{invoice.client_phone}</p>}
            {invoice.client_trn && <p>TRN {invoice.client_trn}</p>}
          </div>
        </Card>
      </div>

      {/* What it's for */}
      <Card>
        <div className="mb-2 flex items-end justify-between">
          <div>
            <Kicker>Services</Kicker>
            <h2 className="mt-1 text-lg font-semibold tracking-[-0.02em] md:text-xl">What this {noun.toLowerCase()} covers</h2>
          </div>
          <span className="text-[13px] text-[#8F8D87]">
            {items.length} {items.length === 1 ? "item" : "items"}
          </span>
        </div>
        <ul className="divide-y divide-[#F1F0EC]">
          {items.map((item) => {
            const { title, points } = splitItem(richToPlain(item.description));
            return (
              <li key={item.id} className="flex flex-col gap-3 py-4 md:flex-row md:items-start md:justify-between md:gap-8">
                <div className="min-w-0">
                  <p className="text-[16px] font-semibold">{title}</p>
                  {points.length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {points.map((p) => (
                        <li key={p} className="flex gap-2 text-[14px] text-[#55544F]">
                          <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#8DB33A]" />
                          {p}
                        </li>
                      ))}
                    </ul>
                  )}
                  {item.tax_rate != null && <span className="mt-2 inline-block rounded-md bg-[#F4F3EF] px-2 py-0.5 text-[11px] font-medium text-[#6B6A65]">VAT {item.tax_rate}%</span>}
                </div>
                <div className="shrink-0 text-left md:text-right">
                  <p className="text-[18px] font-semibold tracking-[-0.02em]">{money(item.amount)}</p>
                  <p className="text-[12px] text-[#8F8D87]">
                    {item.quantity} × {money(item.unit_price)}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
        <dl className="ml-auto mt-2 w-full max-w-sm space-y-2 rounded-[18px] bg-[#F7F6F3] p-4 text-[14px]">
          <div className="flex justify-between">
            <dt className="text-[#6B6A65]">Subtotal</dt>
            <dd>{money(invoice.subtotal)}</dd>
          </div>
          {invoice.discount_amount > 0 && (
            <div className="flex justify-between">
              <dt className="text-[#6B6A65]">Discount</dt>
              <dd>-{money(invoice.discount_amount)}</dd>
            </div>
          )}
          {invoice.tax_amount > 0 && (
            <div className="flex justify-between">
              <dt className="text-[#6B6A65]">{perItemVat ? "VAT" : `VAT (${invoice.tax_rate}%)`}</dt>
              <dd>{money(invoice.tax_amount)}</dd>
            </div>
          )}
          <div className="flex justify-between border-t border-[#E4E2DC] pt-2 text-[16px] font-semibold">
            <dt>Total</dt>
            <dd>{money(invoice.total)}</dd>
          </div>
          {!isQuote && paid > 0 && (
            <>
              <div className="flex justify-between">
                <dt className="text-[#6B6A65]">Paid</dt>
                <dd className="text-[#8DB33A]">-{money(paid)}</dd>
              </div>
              <div className="flex justify-between font-semibold">
                <dt>Balance due</dt>
                <dd>{money(balance)}</dd>
              </div>
            </>
          )}
        </dl>
      </Card>

      {(invoice.payment_breakdowns?.length ?? 0) > 0 && (
        <Card>
          <Kicker>Payments</Kicker>
          <h2 className="mt-1 text-lg font-semibold tracking-[-0.02em] md:text-xl">Payment schedule{invoice.payment_breakdown_parent_invoice_number ? ` for ${invoice.payment_breakdown_parent_invoice_number}` : ""}</h2>
          <ul className="mt-3 divide-y divide-[#F1F0EC]">
            {invoice.payment_breakdowns!.map((part) => (
              <li key={part.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-[14px]">
                <span>
                  {part.description}
                  {part.due_date && <span className="text-[#8F8D87]"> · {date(part.due_date)}</span>}
                </span>
                <span className="flex items-center gap-2">
                  {part.status === "paid" && <span className="rounded-full bg-[#EEF7D8] px-2 py-0.5 text-[11px] font-semibold text-[#3B6212]">Paid</span>}
                  <b className="font-semibold">{money(part.amount)}</b>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2 md:gap-5">
        {!isQuote && balance > 0.01 && invoice.status !== "cancelled" && (
          <Card>
            <Kicker>How to pay</Kicker>
            <h2 className="mt-1 text-lg font-semibold tracking-[-0.02em] md:text-xl">Bank transfer</h2>
            <dl className="mt-3 space-y-2.5">
              {(
                [
                  ["Account name", MUTANT_BANK.accountName],
                  ["Bank", MUTANT_BANK.bank],
                  ["Account number", MUTANT_BANK.account],
                  ["IBAN", MUTANT_BANK.iban],
                  ["Swift code", MUTANT_BANK.swift],
                  ["Bank address", MUTANT_BANK.bankAddress],
                ] as const
              ).map(([k, v]) => (
                <CopyRow key={k} label={k} value={v} />
              ))}
              <CopyRow label="Payment reference" value={invoice.invoice_number} />
            </dl>
            <p className="mt-3 text-[13px] text-[#6B6A65]">Please use {invoice.invoice_number} as the payment reference. Bank transfer charges are paid by the client.</p>
          </Card>
        )}
        {invoice.notes && (
          <Card>
            <Kicker>Notes</Kicker>
            <p className="mt-2 whitespace-pre-line text-[14px] leading-relaxed text-[#3A3A36]">{invoice.notes}</p>
          </Card>
        )}
      </div>

      {company.email && (
        <p className="text-center text-[13px] text-[#8F8D87]">
          Questions about this {noun.toLowerCase()}? Email{" "}
          <a href={`mailto:${company.email}`} className="font-semibold text-[#111111] hover:underline">
            {company.email}
          </a>
        </p>
      )}
    </div>
  );
}

/** A bank detail with a copy button; the button shows a tick for a moment once copied. */
function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const t = document.createElement("textarea");
      t.value = value;
      document.body.appendChild(t);
      t.select();
      document.execCommand("copy");
      t.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }
  return (
    <div className="flex items-center gap-3 rounded-[16px] bg-[#F7F6F3] py-3 pl-4 pr-2">
      <div className="min-w-0 flex-1">
        <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">{label}</dt>
        <dd className="mt-0.5 break-words text-[15px] font-semibold tabular-nums">{value}</dd>
      </div>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={copied ? `${label} copied` : `Copy ${label}`}
        title={copied ? "Copied" : "Copy"}
        className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors ${copied ? "bg-[#D4F26A] text-[#111111]" : "bg-white text-[#3A3A36] hover:bg-[#ECEAE4]"}`}
      >
        {copied ? (
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m5 12 5 5 9-10" />
          </svg>
        ) : (
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="9" y="9" width="11" height="11" rx="2.5" />
            <path d="M5 15V6a2 2 0 0 1 2-2h9" />
          </svg>
        )}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
