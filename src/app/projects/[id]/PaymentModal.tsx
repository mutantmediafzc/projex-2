"use client";

import { useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import type { Invoice } from "./InvoiceManagement";

export type Payment = {
  id: string;
  invoice_id: string;
  receipt_number: string;
  amount: number;
  payment_date: string;
  payment_method: string;
  reference: string | null;
  notes: string | null;
  created_at: string;
};

type Props = {
  invoice: Invoice;
  payments: Payment[];
  onClose: () => void;
  onSaved: () => void;
};

function formatMoney(amount: number, currency = "AED"): string {
  return new Intl.NumberFormat("en-AE", { style: "currency", currency, minimumFractionDigits: 2 }).format(amount);
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function getReceiptBase(invoiceNumber: string): string {
  const normalized = invoiceNumber.trim();
  return /^INV-/i.test(normalized)
    ? normalized.replace(/^INV-/i, "REC-")
    : `REC-${normalized.replace(/^REC-/i, "")}`;
}

function getNextReceiptNumber(invoiceNumber: string, payments: Payment[]): string {
  const receiptBase = getReceiptBase(invoiceNumber);
  const receiptPrefix = `${receiptBase}-`.toLowerCase();
  const highestExistingSequence = payments.reduce((highest, payment) => {
    const existingReceipt = payment.receipt_number?.trim() ?? "";
    if (!existingReceipt.toLowerCase().startsWith(receiptPrefix)) return highest;

    const sequenceText = existingReceipt.slice(receiptPrefix.length);
    const sequence = /^\d+$/.test(sequenceText) ? Number(sequenceText) : 0;
    return Number.isFinite(sequence) ? Math.max(highest, sequence) : highest;
  }, 0);

  // Include legacy/randomly numbered payments in the count so the next receipt
  // remains the next payment number before older records are migrated.
  return `${receiptBase}-${Math.max(payments.length, highestExistingSequence) + 1}`;
}

export default function PaymentModal({ invoice, payments, onClose, onSaved }: Props) {
  const totalPaid = payments.reduce((s, p) => s + p.amount, 0);
  const balance = invoice.total - totalPaid;

  const [amount, setAmount] = useState<string>(balance > 0 ? balance.toFixed(2) : "");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [method, setMethod] = useState("Bank Transfer");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) { setError("Enter a valid amount."); return; }
    setSaving(true);
    setError(null);
    try {
      const receiptNumber = getNextReceiptNumber(invoice.invoice_number, payments);

      const { error: insErr } = await supabaseClient.from("invoice_payments").insert({
        invoice_id: invoice.id,
        receipt_number: receiptNumber,
        amount: amt,
        payment_date: date,
        payment_method: method,
        reference: reference.trim() || null,
        notes: notes.trim() || null,
      });
      if (insErr) throw insErr;

      const newTotalPaid = totalPaid + amt;
      const newStatus = newTotalPaid >= invoice.total - 0.01 ? "paid" : "partially_paid";
      const updates: Record<string, unknown> = { status: newStatus, updated_at: new Date().toISOString() };
      if (newStatus === "paid") updates.paid_date = date;
      await supabaseClient.from("invoices").update(updates).eq("id", invoice.id);

      onSaved();
      onClose();
    } catch (e: unknown) {
      console.error("Payment recording error:", e);
      const errorMsg = e instanceof Error ? e.message : "Failed to record payment.";
      setError(`Error: ${errorMsg}. Check console for details.`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center px-4 py-6">
      <button type="button" className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg rounded-2xl bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between rounded-t-2xl bg-brand-olive-tint px-6 py-5">
          <div>
            <h3 className="text-xl font-semibold text-slate-900">Record payment</h3>
            <p className="text-xs text-slate-500">{invoice.invoice_number} · {invoice.client_name}</p>
          </div>
          <button type="button" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-white/60">×</button>
        </div>

        <div className="p-6 space-y-5">
          {/* Balance summary */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-200 p-3 text-center">
              <p className="text-xs font-medium text-slate-500">Invoice total</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">{formatMoney(invoice.total, invoice.currency)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-3 text-center">
              <p className="text-xs font-medium text-slate-500">Paid</p>
              <p className="mt-1 text-sm font-semibold text-brand-olive">{formatMoney(totalPaid, invoice.currency)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-3 text-center">
              <p className="text-xs font-medium text-slate-500">Balance</p>
              <p className="mt-1 text-sm font-semibold text-amber-700">{formatMoney(balance, invoice.currency)}</p>
            </div>
          </div>

          {/* Past payments */}
          {payments.length > 0 && (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <p className="bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600">Payment history</p>
              <div className="divide-y divide-slate-100">
                {payments.map(p => (
                  <div key={p.id} className="flex items-center justify-between px-3 py-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-800">{formatMoney(p.amount, invoice.currency)}</p>
                      <p className="text-[10px] text-slate-400">{formatDate(p.payment_date)} · {p.payment_method}{p.reference ? ` · Ref: ${p.reference}` : ""}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {balance > 0.01 ? (
            <>
              {/* Amount */}
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-900">Payment amount ({invoice.currency})</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
                />
              </div>

              {/* Date */}
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-900">Payment date</label>
                <input
                  type="date"
                  value={date}
                  onChange={e => setDate(e.target.value)}
                  className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
                />
              </div>

              {/* Method */}
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-900">Payment method</label>
                <select
                  value={method}
                  onChange={e => setMethod(e.target.value)}
                  className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
                >
                  <option>Bank Transfer</option>
                  <option>Cash</option>
                  <option>Cheque</option>
                  <option>Credit Card</option>
                  <option>Online Payment</option>
                  <option>Other</option>
                </select>
              </div>

              {/* Reference */}
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-900">Reference / transaction ID <span className="font-normal text-slate-400">(optional)</span></label>
                <input
                  type="text"
                  value={reference}
                  onChange={e => setReference(e.target.value)}
                  placeholder="e.g. TXN-12345"
                  className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
                />
              </div>

              {/* Notes */}
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-900">Notes <span className="font-normal text-slate-400">(optional)</span></label>
                <textarea
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  rows={2}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none py-2 resize-none"
                />
              </div>

              {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
            </>
          ) : (
            <div className="rounded-xl bg-emerald-50 px-4 py-3 text-center">
              <p className="text-[13px] font-semibold text-emerald-700">Invoice fully paid ✓</p>
            </div>
          )}
        </div>

        {balance > 0.01 && (
          <div className="flex items-center justify-end gap-3 border-t border-slate-100 px-6 py-4">
            <button type="button" onClick={onClose} className="rounded-full border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50">Cancel</button>
            <button type="button" onClick={handleSubmit} disabled={saving} className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
              {saving ? "Saving…" : "Record payment"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
