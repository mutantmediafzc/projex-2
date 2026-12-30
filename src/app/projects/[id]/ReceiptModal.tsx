"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import type { Invoice, InvoiceSettings } from "./InvoiceManagement";
import type { Payment } from "./PaymentModal";

const ReceiptPDFViewer = dynamic(() => import("./ReceiptPDF").then(m => m.ReceiptPDFViewer), {
  ssr: false,
  loading: () => <div className="flex items-center justify-center py-20"><div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-olive-tint border-t-brand-olive" /></div>,
});

type Props = {
  invoice: Invoice;
  payment: Payment;
  allPayments: Payment[];
  settings?: InvoiceSettings | null;
  onClose: () => void;
  /** Shown to Super Admins: removes this payment. Resolves to an error message, or null when done. */
  onRemove?: () => Promise<string | null>;
};

export default function ReceiptModal({ invoice, payment, allPayments, settings, onClose, onRemove }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const amount = Number(payment.amount || 0).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center px-4 py-6">
      <button type="button" className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="relative z-10 w-full max-w-4xl h-[90vh] flex flex-col rounded-2xl bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 shrink-0">
          <div>
            <h3 className="text-xl font-semibold text-slate-900">Payment receipt</h3>
            <p className="text-xs text-slate-500">{invoice.invoice_number} · {invoice.client_name}</p>
          </div>
          <div className="flex items-center gap-2">
            {onRemove && !confirming && (
              <button type="button" onClick={() => { setRemoveError(null); setConfirming(true); }} className="rounded-full border border-rose-200 bg-white px-3 py-1.5 text-sm font-semibold text-rose-600 hover:bg-rose-50">
                Remove payment
              </button>
            )}
            <button type="button" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-white/60">×</button>
          </div>
        </div>
        {onRemove && confirming && (
          <div className="flex flex-wrap items-center gap-3 border-b border-rose-100 bg-rose-50 px-6 py-3">
            <p className="flex-1 text-sm text-rose-800">
              Remove the payment of <span className="font-semibold">⃃ {amount}</span>{payment.payment_date ? ` from ${payment.payment_date}` : ""}? The invoice will no longer count it as paid.
              {removeError && <span className="mt-1 block font-semibold">{removeError}</span>}
            </p>
            <button type="button" disabled={removing} onClick={() => setConfirming(false)} className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50">Keep it</button>
            <button
              type="button"
              disabled={removing}
              onClick={async () => {
                setRemoving(true);
                const message = await onRemove();
                setRemoving(false);
                if (message) setRemoveError(message);
              }}
              className="rounded-full bg-rose-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {removing ? "Removing…" : "Remove"}
            </button>
          </div>
        )}
        <div className="flex-1 overflow-hidden min-h-0">
          <ReceiptPDFViewer invoice={invoice} payment={payment} allPayments={allPayments} settings={settings} />
        </div>
      </div>
    </div>
  );
}
