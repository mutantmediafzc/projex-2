"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import StatementOfAccountModal from "@/components/StatementOfAccountModal";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import { documentNumber } from "@/lib/invoiceNumber";
import { notifyInvoiceCreated } from "@/lib/invoiceNotifyClient";
import { canDeleteInvoice } from "@/lib/invoiceDeleteAccess";
import RequireAdmin from "@/components/RequireAdmin";
import FilterPopover from "@/components/FilterPopover";
import InvoiceCreateModal from "@/app/projects/[id]/InvoiceCreateModal";
import InvoicePdfModal from "@/app/projects/[id]/InvoicePdfModal";
import InvoiceSettingsModal from "@/app/projects/[id]/InvoiceSettingsModal";
import InvoiceEditModal from "@/app/projects/[id]/InvoiceEditModal";
import PaymentModal, { type Payment } from "@/app/projects/[id]/PaymentModal";
import { Spark } from "@/app/portal/[token]/seo/SeoReport";
import ReceiptModal from "@/app/projects/[id]/ReceiptModal";
import { serviceLabel } from "@/lib/invoiceServices";
import { EXPENSE_STATUSES, EXPENSE_TYPES, type ExpenseStatus } from "@/lib/expenses";
import type { InvoiceType, InvoiceSettings, InvoiceItem, InvoicePaymentBreakdown, Invoice as MgmtInvoice } from "@/app/projects/[id]/InvoiceManagement";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import { formatMoney as sharedFormatMoney } from "@/lib/money";
import ActionLabel, { PHONE_ICON_BUTTON } from "@/components/ActionLabel";

type Invoice = {
  id: string;
  project_id: string | null;
  invoice_number: string;
  invoice_type: "quote" | "invoice";
  status: string;
  client_name: string;
  client_email: string | null;
  contact_name?: string | null;
  source_quote_id?: string | null;
  client_phone: string | null;
  client_address: string | null;
  client_trn?: string | null;
  issue_date: string;
  due_date: string | null;
  paid_date: string | null;
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  discount_amount: number;
  total: number;
  currency: string;
  notes: string | null;
  company_name: string | null;
  company_logo_url: string | null;
  company_address: string | null;
  company_phone: string | null;
  company_email: string | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_iban: string | null;
  created_at: string;
  items?: InvoiceItem[];
  payment_breakdowns?: InvoicePaymentBreakdown[];
  payment_breakdown_parent_invoice_number?: string;
  is_payment_breakdown_invoice?: boolean;
  /** Private link token for the client page /public/invoice/<token>, created when the record is saved. */
  share_token?: string | null;
  project?: { id: string; name: string; company_id: string; company?: { trn: string | null } | null } | null;
};

type Project = {
  id: string;
  company_id: string;
  name: string;
  value: number | null;
  status: string | null;
  company?: { id: string; name: string } | null;
};

type Company = {
  id: string;
  name: string;
  legal_name?: string | null;
  trn: string | null;
};

type FinancialExpenseStatus = ExpenseStatus;

type FinancialExpense = {
  id: string;
  title: string;
  type: string;
  other_type: string | null;
  price: number;
  includes_vat: boolean;
  vat_amount: number;
  total: number;
  expense_date: string;
  status: FinancialExpenseStatus;
  created_at: string;
};

type FinancialRecord =
  | { kind: "invoice"; data: Invoice }
  | { kind: "expense"; data: FinancialExpense };

type ImportStats = {
  invoices: { total: number; created: number; skipped: number; failed: number; unmatchedProjects: number };
  items: { total: number; created: number; skipped: number; failed: number };
  payments: { total: number; created: number; skipped: number; failed: number };
  reviewRows: Array<{ section: string; rowId: string; reference: string; reason: string }>;
  unmatchedProjectRows: Array<{ invoiceNumber: string; clientName: string; total: number; issueDate: string; search: string; reason: string }>;
  warnings: string[];
  errors: string[];
};

const expenseTypes = EXPENSE_TYPES;

const expenseStatuses: FinancialExpenseStatus[] = EXPENSE_STATUSES.map((status) => status.key);
const invoiceStatusOptions = [
  { value: "draft", label: "Draft" },
  { value: "active", label: "Active" },
  { value: "sent", label: "Sent" },
  { value: "paid", label: "Paid" },
  { value: "partially_paid", label: "Partially paid" },
  { value: "overdue", label: "Overdue" },
  { value: "accepted", label: "Accepted" },
  { value: "rejected", label: "Rejected" },
  { value: "cancelled", label: "Cancelled" },
];
// Statuses each record type can have, so filters only offer ones that apply.
const quoteStatusOptions = [
  { value: "draft", label: "Draft" },
  { value: "sent", label: "Sent" },
  { value: "accepted", label: "Accepted" },
  { value: "rejected", label: "Rejected" },
  { value: "cancelled", label: "Cancelled" },
];
const invoiceOnlyStatusOptions = [
  { value: "draft", label: "Draft" },
  { value: "active", label: "Active" },
  { value: "sent", label: "Sent" },
  { value: "partially_paid", label: "Partially paid" },
  { value: "paid", label: "Paid" },
  { value: "overdue", label: "Overdue" },
  { value: "cancelled", label: "Cancelled" },
];
const expenseStatusOptions = EXPENSE_STATUSES.map((status) => ({ value: status.key, label: status.label }));
const RECORDS_PER_PAGE = 25;
const PAYMENT_QUERY_BATCH_SIZE = 200;

function formatMoney(amount: number, currency = "AED"): string {
  return sharedFormatMoney(amount, currency);
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

const statusColors: Record<string, string> = {
  draft: "bg-slate-100 text-slate-700",
  active: "bg-brand-olive-tint text-brand-olive",
  sent: "bg-blue-100 text-blue-700",
  paid: "bg-emerald-100 text-emerald-700",
  unpaid: "bg-amber-100 text-amber-700",
  overdue: "bg-red-100 text-red-700",
  cancelled: "bg-slate-100 text-slate-500",
  accepted: "bg-emerald-100 text-emerald-700",
  rejected: "bg-red-100 text-red-700",
  partially_paid: "bg-blue-100 text-blue-700",
  pending: "bg-amber-100 text-amber-700",
  requested: "bg-blue-100 text-blue-700",
};

function InvoiceImportModal({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const [itemFile, setItemFile] = useState<File | null>(null);
  const [paymentFile, setPaymentFile] = useState<File | null>(null);
  const [projectFile, setProjectFile] = useState<File | null>(null);
  const [stats, setStats] = useState<ImportStats | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSubmit = Boolean(invoiceFile && itemFile && paymentFile) && !running;
  const statRows = stats ? [
    ["Invoices", stats.invoices.total, stats.invoices.created, stats.invoices.skipped, stats.invoices.failed],
    ["Items", stats.items.total, stats.items.created, stats.items.skipped, stats.items.failed],
    ["Payments", stats.payments.total, stats.payments.created, stats.payments.skipped, stats.payments.failed],
  ] : [];

  async function runImport(mode: "dry-run" | "import") {
    if (!invoiceFile || !itemFile || !paymentFile) return;
    setRunning(true);
    setError(null);
    if (mode === "import") setStats(null);
    try {
      const { data: sessionData } = await supabaseClient.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("You need to be signed in to import invoices.");

      const body = new FormData();
      body.append("mode", mode);
      body.append("invoices", invoiceFile);
      body.append("items", itemFile);
      body.append("payments", paymentFile);
      if (projectFile) body.append("projects", projectFile);

      const response = await fetch("/api/financials/import-invoices", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body,
      });
      const result = (await response.json()) as { error?: string; stats?: ImportStats };
      if (!response.ok) throw new Error(result.error || "Invoice import failed.");
      setStats(result.stats || null);
      if (mode === "import") onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invoice import failed.");
    } finally {
      setRunning(false);
    }
  }

  const fileFields: Array<[string, File | null, (file: File | null) => void]> = [
    ["Invoices CSV", invoiceFile, setInvoiceFile],
    ["Invoice Items CSV", itemFile, setItemFile],
    ["Payments CSV", paymentFile, setPaymentFile],
    ["Wix Projects CSV (Optional)", projectFile, setProjectFile],
  ];

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center px-4 py-6">
      <button type="button" className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="relative z-10 max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between rounded-t-2xl bg-white px-6 pb-2 pt-6">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">Import invoices</h3>
            <p className="text-xs text-slate-500">Upload invoices, invoice items, payments, and optionally Wix projects for better matching.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600">x</button>
        </div>
        <div className="space-y-4 p-6">
          <div className="grid gap-4 md:grid-cols-2">
            {fileFields.map(([label, file, setter]) => (
              <label key={label} className="block rounded-xl border border-slate-200 bg-slate-50 p-4">
                <span className="text-[12px] font-bold uppercase tracking-wide text-slate-500">{label}</span>
                <input type="file" accept=".csv,text/csv" onChange={(event) => setter(event.target.files?.[0] || null)} className="mt-2 block w-full text-sm text-slate-700 file:mr-4 file:rounded-lg file:border-0 file:bg-violet-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-violet-700" />
                {file && <span className="mt-2 block text-xs text-slate-500">{file.name}</span>}
              </label>
            ))}
          </div>
          {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</div>}
          {stats && (
            <div className="rounded-xl border border-slate-200">
              <div className="border-b border-slate-100 bg-slate-50 px-4 py-3">
                <p className="text-sm font-semibold text-slate-900">Dry run summary</p>
                <p className="mt-1 text-xs text-slate-500">No data has been saved yet. These counts show what will happen when you click Import.</p>
              </div>
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">CSV section</th><th>Total rows</th><th>Will create</th><th>Already exists</th><th>Needs review</th></tr></thead>
                <tbody>{statRows.map(([label, total, created, skipped, failed]) => <tr key={label as string} className="border-t border-slate-100"><td className="px-4 py-3 font-semibold text-slate-900">{label}</td><td>{total}</td><td>{created}</td><td>{skipped}</td><td>{failed}</td></tr>)}</tbody>
              </table>
            </div>
          )}
          {stats && stats.reviewRows.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/40">
              <div className="border-b border-amber-100 px-4 py-3"><p className="text-[12px] font-bold uppercase tracking-wide text-amber-800">Needs review rows</p><p className="mt-1 text-xs text-amber-700">These rows will be skipped by Import until the source CSV issue is fixed.</p></div>
              <div className="max-h-64 overflow-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="sticky top-0 bg-amber-50 text-xs uppercase tracking-wide text-amber-800"><tr><th className="px-4 py-3">Section</th><th>Row ID</th><th>Reference</th><th>Reason</th></tr></thead><tbody className="bg-white">{stats.reviewRows.map((row, index) => <tr key={`${row.section}-${row.rowId}-${index}`} className="border-t border-amber-100"><td className="px-4 py-3 font-semibold text-slate-900">{row.section}</td><td className="font-mono text-xs text-slate-600">{row.rowId}</td><td className="font-mono text-xs text-slate-600">{row.reference}</td><td className="text-slate-700">{row.reason}</td></tr>)}</tbody></table></div>
            </div>
          )}
          {stats && stats.unmatchedProjectRows.length > 0 && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/40">
              <div className="border-b border-blue-100 px-4 py-3"><p className="text-[12px] font-bold uppercase tracking-wide text-blue-800">Invoices without project match</p><p className="mt-1 text-xs text-blue-700">These invoices will be skipped until their project match issue is resolved.</p></div>
              <div className="max-h-72 overflow-auto"><table className="w-full min-w-[1100px] text-left text-sm"><thead className="sticky top-0 bg-blue-50 text-xs uppercase tracking-wide text-blue-800"><tr><th className="px-4 py-3">Invoice</th><th>Client</th><th>Date</th><th>Total</th><th>Reason</th><th>CSV search text</th></tr></thead><tbody className="bg-white">{stats.unmatchedProjectRows.map((row, index) => <tr key={`${row.invoiceNumber}-${index}`} className="border-t border-blue-100"><td className="px-4 py-3 font-semibold text-slate-900">{row.invoiceNumber}</td><td className="text-slate-700">{row.clientName}</td><td className="text-slate-600">{formatDate(row.issueDate)}</td><td className="font-semibold text-slate-900">{formatMoney(row.total)}</td><td className="max-w-xs text-xs text-slate-700">{row.reason}</td><td className="max-w-md truncate text-xs text-slate-500" title={row.search}>{row.search || "No search text"}</td></tr>)}</tbody></table></div>
              {stats.invoices.unmatchedProjects > stats.unmatchedProjectRows.length && <div className="border-t border-blue-100 px-4 py-3 text-xs text-blue-700">Showing first {stats.unmatchedProjectRows.length} of {stats.invoices.unmatchedProjects} unmatched invoices.</div>}
            </div>
          )}
        </div>
        <div className="flex items-center justify-end gap-3 border-t border-slate-100 px-6 py-4">
          <button type="button" onClick={onClose} className="rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50">Close</button>
          <button type="button" disabled={!canSubmit} onClick={() => void runImport("dry-run")} className="rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50">{running ? "Checking..." : "Dry Run"}</button>
          <button type="button" disabled={!canSubmit || !stats} onClick={() => void runImport("import")} className="rounded-full bg-brand-brown px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">{running ? "Importing..." : "Import"}</button>
        </div>
      </div>
    </div>
  );
}

function ExpenseCreateModal({
  expense,
  onClose,
  onCreated,
}: {
  expense?: FinancialExpense | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  const today = new Date().toISOString().split("T")[0];
  const [title, setTitle] = useState(expense?.title ?? "");
  const [type, setType] = useState<(typeof expenseTypes)[number]>((expense?.type as (typeof expenseTypes)[number]) ?? "Visa Expenses");
  const [otherType, setOtherType] = useState(expense?.other_type ?? "");
  const [price, setPrice] = useState(expense ? String(Number(expense.price) || "") : "");
  const [includesVat, setIncludesVat] = useState(expense?.includes_vat ?? false);
  const [date, setDate] = useState(expense?.expense_date?.slice(0, 10) ?? today);
  const [status, setStatus] = useState<FinancialExpenseStatus>(expense?.status ?? "approved");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isEditing = Boolean(expense);

  const numericPrice = Number(price) || 0;
  const vatAmount = includesVat ? numericPrice * 0.05 : 0;
  const total = numericPrice + vatAmount;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError("Title is required.");
      return;
    }
    if (!price || numericPrice <= 0) {
      setError("Price must be greater than zero.");
      return;
    }
    if (type === "Others" && !otherType.trim()) {
      setError("Please specify the expense type.");
      return;
    }

    setSaving(true);
    const payload = {
      title: title.trim(),
      type,
      other_type: type === "Others" ? otherType.trim() : null,
      price: numericPrice,
      includes_vat: includesVat,
      vat_amount: vatAmount,
      total,
      expense_date: date,
      status,
    };

    const { data: authData } = await supabaseClient.auth.getUser();
    const { error: saveError } = isEditing && expense
      ? await supabaseClient.from("financial_expenses").update(payload).eq("id", expense.id)
      : await supabaseClient.from("financial_expenses").insert({
          ...payload,
          created_by: authData.user?.id ?? null,
        });
    setSaving(false);

    if (saveError) {
      setError(saveError.message);
      return;
    }

    onCreated();
  }

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center px-4 py-6">
      <button type="button" className="absolute inset-0 bg-black/30" onClick={onClose} />
      <form onSubmit={handleSubmit} className="relative z-10 w-full max-w-lg rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between rounded-t-2xl bg-white px-6 pb-2 pt-6">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">{isEditing ? "Edit expense" : "New expense"}</h3>
            <p className="text-xs text-slate-500">{isEditing ? "Update this company expense." : "Log a company expense."}</p>
          </div>
          <button type="button" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-white/60" aria-label="Close"><svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M18 6 6 18M6 6l12 12" /></svg></button>
        </div>

        <div className="space-y-4 p-6">
          {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600">Title</label>
            <input value={title} onChange={e => setTitle(e.target.value)} className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600">Type</label>
              <select value={type} onChange={e => setType(e.target.value as (typeof expenseTypes)[number])} className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none">
                {expenseTypes.map(option => <option key={option} value={option}>{option}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600">Status</label>
              <select value={status} onChange={e => setStatus(e.target.value as FinancialExpenseStatus)} className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none">
                {expenseStatuses.map(option => <option key={option} value={option}>{option.charAt(0).toUpperCase() + option.slice(1)}</option>)}
              </select>
            </div>
          </div>

          {type === "Others" && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600">What type?</label>
              <input value={otherType} onChange={e => setOtherType(e.target.value)} className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600">Price</label>
              <input type="number" min="0" step="0.01" value={price} onChange={e => setPrice(e.target.value)} className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600">Date</label>
              <input type="date" value={date} onChange={e => setDate(e.target.value)} className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
            </div>
          </div>

          <label className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-[13px] font-semibold text-slate-700">
            <input type="checkbox" checked={includesVat} onChange={e => setIncludesVat(e.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-brand-olive" />
            Include VAT 5%
          </label>

          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between text-[12px] text-slate-500"><span>VAT</span><span>{formatMoney(vatAmount)}</span></div>
            <div className="mt-1 flex items-center justify-between text-sm font-bold text-slate-900"><span>Total</span><span>{formatMoney(total)}</span></div>
          </div>
        </div>

        <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4">
          <button type="button" onClick={onClose} className="rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50">Cancel</button>
          <button type="submit" disabled={saving} className="rounded-full bg-brand-brown px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {saving ? "Saving..." : isEditing ? "Save changes" : "Add expense"}
          </button>
        </div>
      </form>
    </div>
  );
}

// ── Searchable dropdown ──────────────────────────────────────────────────────
/** Share a quote or invoice with the client: its private page link, by copy, email or WhatsApp. */
function ShareMenu({ invoice }: { invoice: Invoice }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handler(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  if (!invoice.share_token) return null;
  const url = `${window.location.origin}/public/invoice/${invoice.share_token}`;
  const noun = invoice.invoice_type === "quote" ? "quote" : "invoice";
  const sender = invoice.company_name || "Mutant Media";
  const greeting = invoice.contact_name?.trim().split(/\s+/)[0] || invoice.client_name;
  const message = `Hi ${greeting}, here is your ${noun} ${invoice.invoice_number} from ${sender}: ${url}`;
  const phone = (invoice.client_phone || "").replace(/[^0-9]/g, "");
  const item = "block w-full px-3 py-2 text-left text-sm text-slate-800 hover:bg-brand-olive-tint";

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt("Copy this link", url);
    }
    setCopied(true);
    setTimeout(() => { setCopied(false); setOpen(false); }, 1200);
  }

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((value) => !value)} title="Share" aria-label="Share" className="cream-compact h-8 rounded-full border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 max-sm:flex max-sm:w-8 max-sm:items-center max-sm:justify-center max-sm:px-0">
        <svg className="h-3.5 w-3.5 sm:hidden" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 15V3" /><path d="m7 8 5-5 5 5" /><path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" /></svg>
        <span className="hidden sm:inline">Share</span>
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
          <button type="button" onClick={() => void copy()} className={item}>{copied ? "Link copied" : "Copy link"}</button>
          <a href={url} target="_blank" rel="noreferrer" className={item} onClick={() => setOpen(false)}>Open external {noun}</a>
          <a
            href={`mailto:${invoice.client_email ?? ""}?subject=${encodeURIComponent(`${sender}: ${noun === "quote" ? "Quote" : "Invoice"} ${invoice.invoice_number}`)}&body=${encodeURIComponent(message)}`}
            className={item}
            onClick={() => setOpen(false)}
          >
            Send by email
          </a>
          <a href={`https://wa.me/${phone}?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" className={item} onClick={() => setOpen(false)}>
            Send on WhatsApp
          </a>
        </div>
      )}
    </div>
  );
}

/** Today's date in Dubai, as YYYY-MM-DD. */
function dubaiToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** An unpaid invoice whose due date (or issue date when there is none) is today or earlier. */
function isPaymentDue(invoice: Invoice, paid: number) {
  if (invoice.invoice_type !== "invoice") return false;
  if (["paid", "cancelled", "draft"].includes(invoice.status)) return false;
  if (invoice.total - paid <= 0.01) return false;
  const due = (invoice.due_date || invoice.issue_date || "").slice(0, 10);
  return Boolean(due) && due <= dubaiToday();
}

/**
 * Invoices are Active until their due date, then Overdue automatically (Unpaid is no longer used).
 * Moving the due date later puts an Overdue invoice back to Active, and payments covering the total make it Paid.
 * The daily 08:00 job saves the same rule.
 */
function effectiveStatus(invoice: Invoice, paid: number) {
  if (invoice.invoice_type !== "invoice") return invoice.status;
  const status = invoice.status === "unpaid" ? "active" : invoice.status;
  const open = ["active", "sent", "partially_paid", "overdue"].includes(status);
  if (open && paid > 0 && invoice.total - paid <= 0.01) return "paid";
  const due = isPaymentDue({ ...invoice, status }, paid);
  if (due && ["active", "sent", "partially_paid"].includes(status)) return "overdue";
  if (!due && status === "overdue") return paid > 0.01 ? "partially_paid" : "active";
  return status;
}

function StatusBadge({ status }: { status: string }) {
  const label = status.replace(/_/g, " ");
  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusColors[status] || "bg-slate-100 text-slate-600"}`}>
      {label.charAt(0).toUpperCase() + label.slice(1)}
    </span>
  );
}

function SearchableDropdown({
  value, onChange, options, placeholder, label,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { id: string; label: string; sub?: string }[];
  placeholder: string;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const filtered = options.filter(o => o.label.toLowerCase().includes(query.toLowerCase()) || o.sub?.toLowerCase().includes(query.toLowerCase()));
  const selected = options.find(o => o.id === value);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => { setOpen(!open); setQuery(""); }}
        className={`flex h-9 min-w-[155px] items-center gap-2 rounded-full border px-3 text-sm transition-colors ${
          value !== "all" ? "border-brand-olive bg-brand-olive-tint text-brand-olive" : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
        }`}
      >
        <span className="flex-1 truncate text-left">{selected ? selected.label : label}</span>
        <svg className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="absolute left-0 top-full z-[9999] mt-1 w-64 rounded-xl border border-slate-200 bg-white shadow-lg">
          <div className="p-2 border-b border-slate-100">
            <div className="relative">
              <svg className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
              <input
                autoFocus
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder={`Search ${placeholder}...`}
                className="h-8 w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
              />
            </div>
          </div>
          <div className="max-h-52 overflow-y-auto p-1">
            <button
              type="button"
              onClick={() => { onChange("all"); setOpen(false); }}
              className={`w-full rounded-lg px-3 py-2 text-left text-[12px] transition-colors ${value === "all" ? "bg-indigo-50 text-indigo-700 font-semibold" : "text-slate-600 hover:bg-slate-50"}`}
            >
              All {placeholder}
            </button>
            {filtered.map(o => (
              <button
                key={o.id}
                type="button"
                onClick={() => { onChange(o.id); setOpen(false); setQuery(""); }}
                className={`w-full rounded-lg px-3 py-2 text-left transition-colors ${value === o.id ? "bg-indigo-50 text-indigo-700" : "text-slate-700 hover:bg-slate-50"}`}
              >
                <p className="text-[12px] font-medium truncate">{o.label}</p>
                {o.sub && <p className="text-[10px] text-slate-400 truncate">{o.sub}</p>}
              </button>
            ))}
            {filtered.length === 0 && <p className="px-3 py-3 text-[12px] text-slate-400 text-center">No results</p>}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Project Picker Modal (wraps InvoiceCreateModal) ────────────────────────
function ProjectPickerModal({
  projects,
  type,
  settings,
  onClose,
  onCreated,
}: {
  projects: Project[];
  type: InvoiceType;
  settings: InvoiceSettings | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [step, setStep] = useState<"pick" | "create">("pick");
  const [query, setQuery] = useState("");
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);

  const filtered = projects.filter(p =>
    p.name.toLowerCase().includes(query.toLowerCase()) ||
    (typeof p.company === "object" && p.company !== null && !Array.isArray(p.company) && (p.company as { name: string }).name?.toLowerCase().includes(query.toLowerCase()))
  );

  if (step === "create" && selectedProject) {
    const companyName = (typeof selectedProject.company === "object" && selectedProject.company !== null && !Array.isArray(selectedProject.company))
      ? (selectedProject.company as { name: string }).name
      : undefined;
    return (
      <InvoiceCreateModal
        projectId={selectedProject.id}
        projectName={selectedProject.name}
        clientName={companyName}
        type={type}
        settings={settings}
        onClose={onClose}
        onCreated={onCreated}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center px-4 py-6">
      <button type="button" className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between rounded-t-2xl bg-white px-6 pb-2 pt-6">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">
              New {type === "quote" ? "quote" : "invoice"}
            </h3>
            <p className="text-xs text-slate-500">Choose the project it belongs to.</p>
          </div>
          <button type="button" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-white/60" aria-label="Close"><svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M18 6 6 18M6 6l12 12" /></svg></button>
        </div>
        <div className="p-4 space-y-3">
          <div className="relative">
            <svg className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
            <input
              autoFocus
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search projects..."
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none pl-10 pr-4"
            />
          </div>
          <div className="max-h-80 overflow-y-auto space-y-1">
            {filtered.length === 0 ? (
              <p className="py-8 text-center text-[13px] text-slate-400">No projects found</p>
            ) : filtered.map(p => {
              const co = (typeof p.company === "object" && p.company !== null && !Array.isArray(p.company))
                ? (p.company as { name: string }).name
                : null;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => { setSelectedProject(p); setStep("create"); }}
                  className="flex w-full items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-left transition-colors hover:border-brand-olive hover:bg-brand-olive-tint/40"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-100 to-violet-100 text-indigo-600 text-[11px] font-bold">
                    {p.name[0]}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-semibold text-slate-900 truncate">{p.name}</p>
                    {co && <p className="text-[11px] text-slate-400 truncate">{co}</p>}
                  </div>
                  <svg className="h-4 w-4 text-slate-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 18l6-6-6-6"/></svg>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export type FinancialsViewMode = "all" | "quote" | "invoice" | "expense";

const VIEW_COPY: Record<FinancialsViewMode, { title: string; subtitle: string }> = {
  all: { title: "Reports", subtitle: "Quotes, invoices, payments and expenses in one place" },
  quote: { title: "Quotations", subtitle: "Create, send and track quotations" },
  invoice: { title: "Invoices", subtitle: "Create invoices, record payments and follow up on overdue amounts" },
  expense: { title: "Expenses", subtitle: "Log and track company expenses" },
};

export default function FinancialsView({ view = "all" }: { view?: FinancialsViewMode }) {
  const isReportView = view === "all";
  const { role, hasExpenseAccess, isSuperAdmin, loading: roleLoading } = useUserRole();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [expenses, setExpenses] = useState<FinancialExpense[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<InvoiceSettings | null>(null);

  // Modals
  const [createType, setCreateType] = useState<InvoiceType>("invoice");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showPdfModal, setShowPdfModal] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Invoice | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);
  const [deleteAllowed, setDeleteAllowed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [duplicateTarget, setDuplicateTarget] = useState<Invoice | null>(null);
  const [duplicating, setDuplicating] = useState(false);
  const [duplicateError, setDuplicateError] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<Invoice | null>(null);
  const [expenseEditTarget, setExpenseEditTarget] = useState<FinancialExpense | null>(null);

  // Links from notifications: ?quote= or ?invoice= opens that record; ?createInvoice= asks to turn a quotation into an invoice.
  // Read when the data has loaded: on an in-app link the address bar is only updated after the first render.
  const [linkParams, setLinkParams] = useState<URLSearchParams | null>(null);
  const [convertId, setConvertId] = useState<string | null>(null);
  const [converting, setConverting] = useState(false);
  const openedFromLink = useRef(false);

  // Payments & Receipts
  const [paymentsMap, setPaymentsMap] = useState<Record<string, Payment[]>>({});
  const [servicesMap, setServicesMap] = useState<Record<string, string[]>>({});
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentInvoice, setPaymentInvoice] = useState<Invoice | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);
  const [receiptInvoice, setReceiptInvoice] = useState<Invoice | null>(null);

  // Filters
  const [dateFromFilter, setDateFromFilter] = useState("");
  const [showStatement, setShowStatement] = useState(false);
  const [dateToFilter, setDateToFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState<FinancialsViewMode>(view);
  // Empty = all statuses; otherwise any of the ticked ones.
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [companyFilter, setCompanyFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [projectFilter, setProjectFilter] = useState<string>("all");
  const [currentPage, setCurrentPage] = useState(1);

  async function loadAll() {
    try {
      setLoading(true);
      setError(null);
      const [invoicesRes, expensesRes, projectsRes, companiesRes] = await Promise.all([
        supabaseClient.from("invoices").select("*, project:projects(id, name, company_id, company:companies(trn))").order("created_at", { ascending: false }),
        hasExpenseAccess
          ? supabaseClient.from("financial_expenses").select("*").order("expense_date", { ascending: false }).order("created_at", { ascending: false })
          : Promise.resolve({ data: [], error: null }),
        supabaseClient.from("projects").select("id, company_id, name, value, status, company:companies(id, name)").eq("is_archived", false),
        supabaseClient.from("companies").select("id, name, legal_name, trn").order("name"),
      ]);
      if (invoicesRes.error) { setError(invoicesRes.error.message); setLoading(false); return; }
      const invoiceList = (invoicesRes.data as unknown as Invoice[]) || [];
      setExpenses((expensesRes.data as unknown as FinancialExpense[]) || []);
      setProjects((projectsRes.data as unknown as Project[]) || []);
      setCompanies((companiesRes.data as Company[]) || []);

      // Load payments for all invoices
      if (invoiceList.length > 0) {
        const invoiceIds = invoiceList.map(i => i.id);
        const paymentBatches = [];
        for (let index = 0; index < invoiceIds.length; index += PAYMENT_QUERY_BATCH_SIZE) {
          paymentBatches.push(invoiceIds.slice(index, index + PAYMENT_QUERY_BATCH_SIZE));
        }
        // Services picked on each invoice's lines, in line order, each named once.
        const serviceResults = await Promise.all(
          paymentBatches.map((batch) =>
            supabaseClient.from("invoice_items").select("invoice_id, service, sort_order").in("invoice_id", batch).not("service", "is", null).order("sort_order"),
          ),
        );
        const services: Record<string, string[]> = {};
        for (const row of serviceResults.flatMap((result) => result.data || []) as { invoice_id: string; service: string }[]) {
          const list = (services[row.invoice_id] ??= []);
          if (!list.includes(row.service)) list.push(row.service);
        }
        setServicesMap(services);
        const paymentResults = await Promise.all(
          paymentBatches.map((batch) =>
            supabaseClient
              .from("invoice_payments")
              .select("*")
              .in("invoice_id", batch)
              .order("payment_date", { ascending: true })
          )
        );
        const paymentError = paymentResults.find((result) => result.error)?.error;
        if (paymentError) throw paymentError;
        const pData = paymentResults.flatMap((result) => result.data || []);
        const map: Record<string, Payment[]> = {};
        for (const p of pData as Payment[]) {
          if (!map[p.invoice_id]) map[p.invoice_id] = [];
          map[p.invoice_id].push(p);
        }
        setPaymentsMap(map);
        setInvoices(invoiceList.map((inv) => ({ ...inv, status: effectiveStatus(inv, (map[inv.id] || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0)) })));
      } else {
        setInvoices(invoiceList);
      }

      setLoading(false);

      const params = new URLSearchParams(window.location.search);
      const linkedId = params.get("quote") || params.get("invoice");
      const editId = params.get("edit");
      const firstLoad = !openedFromLink.current;
      if (firstLoad) {
        openedFromLink.current = true;
        setLinkParams(params);
        if (params.get("createInvoice")) setConvertId(params.get("createInvoice"));
      }
      if ((linkedId || editId) && firstLoad) {
        // ?edit= opens the record in Edit (e.g. from the Revenue Tracker); ?invoice= / ?quote= open its preview.
        const record = invoiceList.find((inv) => inv.id === (editId || linkedId));
        if (record && editId) setEditTarget(record);
        else if (record) void handleViewPdf(record, (companiesRes.data as Company[]) || []);
      }
    } catch {
      setError("Failed to load financial data.");
      setLoading(false);
    }
  }

  async function loadSettings() {
    const { data: authData } = await supabaseClient.auth.getUser();
    setDeleteAllowed(canDeleteInvoice(authData.user));
    if (!authData?.user) return;
    const { data } = await supabaseClient.from("invoice_settings").select("*").eq("user_id", authData.user.id).single();
    if (data) setSettings(data as InvoiceSettings);
  }

  useEffect(() => {
    if (roleLoading || role !== "admin") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAll();
    void loadSettings();
  }, [role, roleLoading]);

  async function handleViewPdf(inv: Invoice, companyList: Company[] = companies) {
    const [{ data }, { data: breakdowns }, { data: sourceBreakdown }] = await Promise.all([
      supabaseClient.from("invoice_items").select("*").eq("invoice_id", inv.id).order("sort_order"),
      supabaseClient.from("invoice_payment_breakdowns").select("id, description, amount, due_date, status, sort_order").eq("invoice_id", inv.id).order("sort_order"),
      supabaseClient.from("invoice_payment_breakdowns").select("invoice_id").eq("generated_invoice_id", inv.id).maybeSingle(),
    ]);
    let pdfBreakdowns = (breakdowns as InvoicePaymentBreakdown[]) || [];
    let parentInvoiceNumber: string | undefined;
    if (sourceBreakdown?.invoice_id) {
      const [{ data: parentInvoice }, { data: parentBreakdowns }] = await Promise.all([
        supabaseClient.from("invoices").select("invoice_number").eq("id", sourceBreakdown.invoice_id).single(),
        supabaseClient.from("invoice_payment_breakdowns").select("id, description, amount, due_date, status, sort_order").eq("invoice_id", sourceBreakdown.invoice_id).order("sort_order"),
      ]);
      parentInvoiceNumber = parentInvoice?.invoice_number;
      pdfBreakdowns = (parentBreakdowns as InvoicePaymentBreakdown[]) || [];
    }
    // Invoices carry the legal name; older ones the company name.
    const sameName = (value: string | null | undefined) => Boolean(value) && (value as string).localeCompare(inv.client_name, undefined, { sensitivity: "accent" }) === 0;
    const billedCompany = companyList.find((company) => sameName(company.legal_name) || sameName(company.name));
    setSelectedInvoice({ ...inv, client_trn: billedCompany?.trn ?? inv.project?.company?.trn ?? null, items: (data as InvoiceItem[]) || [], payment_breakdowns: pdfBreakdowns, payment_breakdown_parent_invoice_number: parentInvoiceNumber, is_payment_breakdown_invoice: Boolean(sourceBreakdown) });
    setShowPdfModal(true);
  }

  async function handleUpdateStatus(inv: Invoice, newStatus: string) {
    const updates: Record<string, unknown> = { status: newStatus, updated_at: new Date().toISOString() };
    if (newStatus === "paid") updates.paid_date = new Date().toISOString().split("T")[0];
    await supabaseClient.from("invoices").update(updates).eq("id", inv.id);
    void loadAll();
  }

  async function handleCreateInvoiceFromQuote(quote: Invoice): Promise<Invoice | null> {
    const { data: authData } = await supabaseClient.auth.getUser();
    if (!authData?.user) return null;
    const { data: items } = await supabaseClient.from("invoice_items").select("*").eq("invoice_id", quote.id).order("sort_order");
    const invoiceNumber = await documentNumber(settings?.invoice_prefix || "INV");
    const { data: invoice, error } = await supabaseClient.from("invoices").insert({
      project_id: quote.project_id,
      invoice_number: invoiceNumber,
      invoice_type: "invoice",
      status: "active",
      client_name: quote.client_name,
      contact_name: quote.contact_name ?? null,
      client_email: quote.client_email,
      client_phone: quote.client_phone,
      client_address: quote.client_address,
      issue_date: new Date().toISOString().split("T")[0],
      subtotal: quote.subtotal,
      tax_rate: quote.tax_rate,
      tax_amount: quote.tax_amount,
      discount_amount: quote.discount_amount,
      total: quote.total,
      currency: quote.currency,
      notes: quote.notes,
      company_name: quote.company_name,
      company_logo_url: quote.company_logo_url,
      company_address: quote.company_address,
      company_phone: quote.company_phone,
      company_email: quote.company_email,
      bank_name: quote.bank_name,
      bank_account_number: quote.bank_account_number,
      bank_iban: quote.bank_iban,
      created_by: authData.user.id,
      source_quote_id: quote.id,
    }).select().single();
    if (error || !invoice) return null;
    void notifyInvoiceCreated(invoice.id);
    if (items && items.length > 0) {
      await supabaseClient.from("invoice_items").insert(
        (items as InvoiceItem[]).map(item => ({
          invoice_id: invoice.id, description: item.description,
          quantity: item.quantity, unit_price: item.unit_price,
          amount: item.amount, sort_order: item.sort_order,
          tax_rate: item.tax_rate ?? null, service: item.service ?? null,
        }))
      );
    }
    await supabaseClient.from("invoices").update({ status: "accepted", updated_at: new Date().toISOString() }).eq("id", quote.id);
    void loadAll();
    return invoice as Invoice;
  }

  /** Copies a quote or invoice: same client, items, amounts and payment schedule, dated today. Payments are not copied. */
  async function duplicateRecord(source: Invoice) {
    setDuplicating(true);
    setDuplicateError(null);
    try {
      const { data: authData } = await supabaseClient.auth.getUser();
      if (!authData?.user) throw new Error("Please sign in again.");
      const [{ data: full, error: readError }, { data: items }, { data: schedule }] = await Promise.all([
        supabaseClient.from("invoices").select("*").eq("id", source.id).single(),
        supabaseClient.from("invoice_items").select("*").eq("invoice_id", source.id).order("sort_order"),
        supabaseClient.from("invoice_payment_breakdowns").select("description, amount, due_date, sort_order").eq("invoice_id", source.id).order("sort_order"),
      ]);
      if (readError || !full) throw new Error("Couldn't read the original.");
      const today = new Date().toISOString().slice(0, 10);
      const dayMs = 86_400_000;
      const shiftBy = Math.round((Date.parse(today) - Date.parse(String(full.issue_date).slice(0, 10))) / dayMs) || 0;
      const shift = (date: string | null) => (date ? new Date(Date.parse(date.slice(0, 10)) + shiftBy * dayMs).toISOString().slice(0, 10) : null);
      const prefix = full.invoice_type === "quote" ? (settings?.quote_prefix || "QUO") : (settings?.invoice_prefix || "INV");
      // Everything that identifies the original, its payment state or its public link starts fresh on the copy.
      const fresh = ["id", "invoice_number", "status", "paid_date", "created_at", "updated_at", "import_source", "import_external_id", "share_token", "source_quote_id", "created_notified_at", "created_by"];
      const copyable = Object.fromEntries(Object.entries(full as Record<string, unknown>).filter(([key]) => !fresh.includes(key)));
      const { data: copy, error: insertError } = await supabaseClient.from("invoices").insert({
        ...copyable,
        invoice_number: await documentNumber(prefix, today),
        status: full.invoice_type === "invoice" ? "active" : "draft",
        issue_date: today,
        due_date: shift(full.due_date as string | null),
        created_by: authData.user.id,
      }).select("*, project:projects(id, name, company_id, company:companies(trn))").single();
      if (insertError || !copy) throw new Error(insertError?.message || "Couldn't create the copy.");
      if (items?.length) {
        const { error: itemsError } = await supabaseClient.from("invoice_items").insert(
          (items as InvoiceItem[]).map((item) => ({
            invoice_id: copy.id, description: item.description, quantity: item.quantity, unit_price: item.unit_price,
            amount: item.amount, sort_order: item.sort_order, tax_rate: item.tax_rate ?? null, service: item.service ?? null,
          })),
        );
        if (itemsError) throw new Error(itemsError.message);
      }
      if (schedule?.length) {
        await supabaseClient.from("invoice_payment_breakdowns").insert(
          schedule.map((row) => ({ invoice_id: copy.id, description: row.description, amount: row.amount, due_date: shift(row.due_date), status: "pending", sort_order: row.sort_order })),
        );
      }
      void notifyInvoiceCreated(copy.id);
      setDuplicateTarget(null);
      await loadAll();
      setEditTarget(copy as Invoice);
    } catch (error) {
      setDuplicateError(error instanceof Error ? error.message : "Couldn't duplicate it.");
    } finally {
      setDuplicating(false);
    }
  }

  const convertTarget = !loading && convertId ? invoices.find((inv) => inv.id === convertId && inv.invoice_type === "quote") ?? null : null;
  const convertExisting = convertTarget ? invoices.find((inv) => inv.source_quote_id === convertTarget.id) ?? null : null;

  function closeConvert() {
    setConvertId(null);
    window.history.replaceState(null, "", window.location.pathname);
  }

  async function confirmConvert() {
    if (!convertTarget) return;
    setConverting(true);
    const invoice = await handleCreateInvoiceFromQuote(convertTarget);
    setConverting(false);
    closeConvert();
    if (invoice) setEditTarget(invoice);
  }

  // Filtered
  const searchTerms = useMemo(() => search.toLowerCase().replace(/,/g, "").split(/\s+/).filter(Boolean), [search]);

  /** The company an invoice belongs to: its project's company, or (with no project) the company whose name or legal name it's billed to. */
  const companyOfInvoice = useMemo(() => {
    const projectCompany = new Map(projects.map((p) => [p.id, p.company_id]));
    const byName = new Map<string, Company>();
    const key = (value: string | null | undefined) => (value || "").trim().toLowerCase().replace(/\s+/g, " ");
    companies.forEach((c) => {
      if (c.legal_name) byName.set(key(c.legal_name), c);
      byName.set(key(c.name), c);
    });
    const byId = new Map(companies.map((c) => [c.id, c]));
    return (inv: Invoice): Company | undefined => {
      const fromProject = inv.project_id ? projectCompany.get(inv.project_id) : undefined;
      return (fromProject ? byId.get(fromProject) : undefined) ?? byName.get(key(inv.client_name));
    };
  }, [projects, companies]);

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (searchTerms.length) {
        const company = companyOfInvoice(inv);
        const haystack = [inv.client_name, inv.invoice_number, (inv as { legacy_invoice_number?: string | null }).legacy_invoice_number, inv.contact_name, inv.project?.name, company?.name, company?.legal_name, ...(servicesMap[inv.id] ?? []).map(serviceLabel), String(inv.total), inv.total?.toFixed(2)]
          .filter(Boolean).join(" ").toLowerCase();
        if (!searchTerms.every((t) => haystack.includes(t))) return false;
      }
      if (typeFilter !== "all" && inv.invoice_type !== typeFilter) return false;
      if (statusFilter.length > 0 && !statusFilter.includes(inv.status)) return false;
      if (projectFilter !== "all" && inv.project_id !== projectFilter) return false;
      if (companyFilter !== "all") {
        if (companyOfInvoice(inv)?.id !== companyFilter) return false;
      }
      if (dateFromFilter || dateToFilter) {
        // Invoices are filtered by due date (falls back to the invoice date when no due date is set).
        const ymd = (inv.due_date || inv.issue_date)?.slice(0, 10);
        if (dateFromFilter && ymd && ymd < dateFromFilter) return false;
        if (dateToFilter && ymd && ymd > dateToFilter) return false;
      }
      return true;
    });
  }, [invoices, typeFilter, statusFilter, projectFilter, companyFilter, dateFromFilter, dateToFilter, companyOfInvoice, searchTerms, servicesMap]);

  const filteredExpenses = useMemo(() => {
    return expenses.filter((expense) => {
      if (searchTerms.length) {
        const haystack = [expense.title, expense.type, expense.other_type, String(expense.total), expense.total?.toFixed(2)].filter(Boolean).join(" ").toLowerCase();
        if (!searchTerms.every((t) => haystack.includes(t))) return false;
      }
      if (typeFilter !== "all" && typeFilter !== "expense") return false;
      if (statusFilter.length > 0 && !statusFilter.includes(expense.status)) return false;
      if (companyFilter !== "all" || projectFilter !== "all") return false;
      if (dateFromFilter || dateToFilter) {
        const ymd = expense.expense_date?.slice(0, 10);
        if (dateFromFilter && ymd && ymd < dateFromFilter) return false;
        if (dateToFilter && ymd && ymd > dateToFilter) return false;
      }
      return true;
    });
  }, [expenses, typeFilter, statusFilter, companyFilter, projectFilter, dateFromFilter, dateToFilter, searchTerms]);

  const filteredRecords = useMemo<FinancialRecord[]>(() => {
    return [
      ...filteredInvoices.map((inv) => ({ kind: "invoice" as const, data: inv })),
      ...filteredExpenses.map((expense) => ({ kind: "expense" as const, data: expense })),
    ].sort((a, b) => {
      const aDate = a.kind === "invoice" ? a.data.issue_date : a.data.expense_date;
      const bDate = b.kind === "invoice" ? b.data.issue_date : b.data.expense_date;
      return new Date(bDate).getTime() - new Date(aDate).getTime();
    });
  }, [filteredInvoices, filteredExpenses]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / RECORDS_PER_PAGE));
  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * RECORDS_PER_PAGE;
    return filteredRecords.slice(start, start + RECORDS_PER_PAGE);
  }, [filteredRecords, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [dateFromFilter, dateToFilter, typeFilter, statusFilter, companyFilter, projectFilter, search]);

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  // The figure boxes count this year's quotes and invoices, plus last year's that are still open (unpaid invoices,
  // draft or sent quotes). A Due date filter replaces this with the chosen range.
  const statsYear = new Date().getFullYear();
  const statsInvoices = useMemo(() => {
    if (dateFromFilter || dateToFilter) return filteredInvoices;
    return filteredInvoices.filter((inv) => {
      const year = Number((inv.issue_date ?? "").slice(0, 4));
      if (year === statsYear) return true;
      if (year !== statsYear - 1) return false;
      return inv.invoice_type === "quote" ? inv.status === "draft" || inv.status === "sent" : inv.status !== "paid" && inv.status !== "cancelled";
    });
  }, [filteredInvoices, dateFromFilter, dateToFilter, statsYear]);
  const statsScope = dateFromFilter || dateToFilter ? "" : ` · ${statsYear} + open ${statsYear - 1}`;

  const summary = useMemo(() => {
    let totalQuoted = 0, totalInvoiced = 0, totalOverdue = 0, totalExpenses = 0;
    let totalPaid = 0, paymentCount = 0;
    for (const inv of statsInvoices) {
      if (inv.invoice_type === "quote" && inv.status !== "cancelled") totalQuoted += inv.total;
      if (inv.invoice_type === "invoice" && inv.status !== "cancelled") {
        totalInvoiced += inv.total;
        const invoicePayments = paymentsMap[inv.id] || [];
        const recorded = invoicePayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
        // Marked Paid counts as collected in full, even where older payments were never recorded in Cream.
        const paidOnInvoice = inv.status === "paid" ? Math.max(recorded, inv.total) : recorded;
        totalPaid += paidOnInvoice;
        paymentCount += invoicePayments.length;
        if (inv.status === "overdue") totalOverdue += Math.max(0, inv.total - paidOnInvoice);
      }
    }
    for (const expense of filteredExpenses) {
      if (expense.status !== "rejected") totalExpenses += Number(expense.total) || 0;
    }
    return { totalQuoted, totalInvoiced, totalPaid, totalOverdue, totalExpenses, paymentCount };
  }, [statsInvoices, filteredExpenses, paymentsMap]);

  const quoteStats = useMemo(() => {
    const quotes = statsInvoices.filter((inv) => inv.invoice_type === "quote" && inv.status !== "cancelled");
    const accepted = quotes.filter((inv) => inv.status === "accepted");
    const sent = quotes.filter((inv) => inv.status === "sent");
    const oldest = sent.reduce<string | null>((min, inv) => (inv.issue_date && (!min || inv.issue_date < min) ? inv.issue_date : min), null);
    return {
      count: quotes.length,
      acceptedCount: accepted.length,
      acceptedTotal: accepted.reduce((sum, inv) => sum + inv.total, 0),
      sentCount: sent.length,
      sentTotal: sent.reduce((sum, inv) => sum + inv.total, 0),
      oldestDays: oldest ? daysSince(oldest) : null,
    };
  }, [statsInvoices]);

  const expenseStats = useMemo(() => {
    const monthKey = new Date().toISOString().slice(0, 7);
    const live = filteredExpenses.filter((expense) => expense.status !== "rejected");
    const pending = live.filter((expense) => expense.status === "requested");
    return {
      thisMonth: live.filter((expense) => expense.expense_date?.slice(0, 7) === monthKey).reduce((sum, expense) => sum + (Number(expense.total) || 0), 0),
      pendingCount: pending.length,
      pendingTotal: pending.reduce((sum, expense) => sum + (Number(expense.total) || 0), 0),
    };
  }, [filteredExpenses]);

  // Twelve months ending this month, for the boxes' trend lines and their change against last month.
  const trend = useMemo(() => {
    const months = lastMonths(12);
    const at = (iso: string | null | undefined) => (iso ? months.indexOf(iso.slice(0, 7)) : -1);
    const zero = () => months.map(() => 0);
    const quoted = zero(), accepted = zero(), quoteCount = zero(), acceptedCount = zero(), invoiced = zero(), collected = zero(), spent = zero();
    for (const inv of filteredInvoices) {
      if (inv.status === "cancelled") continue;
      const i = at(inv.issue_date);
      if (inv.invoice_type === "quote" && i >= 0) {
        quoted[i] += inv.total;
        quoteCount[i] += 1;
        if (inv.status === "accepted") {
          accepted[i] += inv.total;
          acceptedCount[i] += 1;
        }
      }
      if (inv.invoice_type === "invoice") {
        if (i >= 0) invoiced[i] += inv.total;
        const list = paymentsMap[inv.id] || [];
        let recorded = 0;
        for (const p of list) {
          recorded += Number(p.amount || 0);
          const j = at(p.payment_date);
          if (j >= 0) collected[j] += Number(p.amount || 0);
        }
        // Marked Paid without every payment recorded: the rest counts on the paid date.
        if (inv.status === "paid" && recorded < inv.total) {
          const j = at(inv.paid_date ?? inv.issue_date);
          if (j >= 0) collected[j] += inv.total - recorded;
        }
      }
    }
    for (const e of filteredExpenses) {
      if (e.status === "rejected") continue;
      const i = at(e.expense_date);
      if (i >= 0) spent[i] += Number(e.total) || 0;
    }
    const winRate = quoteCount.map((n, i) => (n ? (acceptedCount[i] / n) * 100 : null));
    return { quoted, accepted, winRate, invoiced, collected, spent };
  }, [filteredInvoices, filteredExpenses, paymentsMap]);
  const lastTwo = (series: (number | null)[]) => ({ now: series[series.length - 1], was: series[series.length - 2] });
  const oldestOverdueDays = statsInvoices
    .filter((inv) => inv.invoice_type === "invoice" && inv.status === "overdue" && inv.due_date)
    .reduce<number | null>((max, inv) => Math.max(max ?? 0, daysSince(inv.due_date!)), null);

  const invoiceCount = statsInvoices.filter((inv) => inv.invoice_type === "invoice" && inv.status !== "cancelled").length;
  const overdueCount = statsInvoices.filter((inv) => inv.invoice_type === "invoice" && inv.status === "overdue").length;
  const outstanding = Math.max(0, summary.totalInvoiced - summary.totalPaid);
  const collectionRate = summary.totalInvoiced > 0 ? Math.round((summary.totalPaid / summary.totalInvoiced) * 100) : 0;

  function clearFilters() {
    setDateFromFilter(""); setDateToFilter(""); setTypeFilter(view); setStatusFilter([]); setCompanyFilter("all"); setProjectFilter("all"); setSearch("");
  }

  async function exportFilteredRecords() {
    if (filteredRecords.length === 0) return;

    const XLSX = await import("xlsx");
    const rows = filteredRecords.map((record) => {
      if (record.kind === "expense") {
        const expense = record.data;
        return {
          "Record Type": "Expense",
          Reference: expense.title,
          Date: expense.expense_date,
          Status: expense.status,
          Company: "",
          Project: "",
          "Expense Type": expense.type === "Others" && expense.other_type ? expense.other_type : expense.type,
          Currency: "AED",
          Subtotal: Number(expense.price) || 0,
          VAT: Number(expense.vat_amount) || 0,
          Discount: 0,
          Total: Number(expense.total) || 0,
        };
      }

      const invoice = record.data;
      const project = projects.find((item) => item.id === invoice.project_id);
      const company = companyOfInvoice(invoice);
      return {
        "Record Type": invoice.invoice_type === "quote" ? "Quote" : "Invoice",
        Reference: invoice.invoice_number,
        Date: invoice.issue_date,
        Status: invoice.status,
        Company: company?.name ?? invoice.client_name ?? "",
        Project: project?.name ?? "",
        "Expense Type": "",
        Currency: invoice.currency || "AED",
        Subtotal: Number(invoice.subtotal) || 0,
        VAT: Number(invoice.tax_amount) || 0,
        Discount: Number(invoice.discount_amount) || 0,
        Total: Number(invoice.total) || 0,
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    worksheet["!cols"] = [
      { wch: 14 }, { wch: 22 }, { wch: 12 }, { wch: 13 }, { wch: 28 }, { wch: 32 },
      { wch: 22 }, { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 },
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Financials");
    const today = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(workbook, `financials-export-${today}.xlsx`);
  }

  const hasActiveFilters = search.trim() || dateFromFilter || dateToFilter || typeFilter !== view || statusFilter.length > 0 || companyFilter !== "all" || projectFilter !== "all";

  const companyOptions = companies.map(c => ({ id: c.id, label: c.name }));
  const statusOptionsFor = (type: FinancialsViewMode) =>
    type === "expense" ? expenseStatusOptions : type === "quote" ? quoteStatusOptions : type === "invoice" ? invoiceOnlyStatusOptions : invoiceStatusOptions;
  const statusOptions = statusOptionsFor(typeFilter);
  function handleTypeFilterChange(nextType: typeof typeFilter) {
    const nextStatusOptions = statusOptionsFor(nextType);
    // Keep only the ticked statuses that exist for the new type.
    setStatusFilter((current) => current.filter((value) => nextStatusOptions.some((option) => option.value === value)));
    setTypeFilter(nextType);
  }
  const projectOptions = projects
    .filter(p => companyFilter === "all" || p.company_id === companyFilter)
    .map(p => {
      const co = (typeof p.company === "object" && p.company !== null && !Array.isArray(p.company))
        ? (p.company as { name: string }).name : undefined;
      return { id: p.id, label: p.name, sub: co };
    });

  if (view === "expense" && !roleLoading && !hasExpenseAccess) {
    return (
      <RequireAdmin allowExpenseRole>
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Expenses need the expense access permission. Ask an admin to enable it in User Management.
        </div>
      </RequireAdmin>
    );
  }

  const isExpenseView = view === "expense";
  const winRate = quoteStats.count ? (quoteStats.acceptedCount / quoteStats.count) * 100 : null;
  const statCards: StatCard[] =
    view === "quote"
      ? [
          { label: "Quoted", ink: "blue", value: formatMoney(summary.totalQuoted), sub: `${quoteStats.count} quotes${statsScope}`, spark: trend.quoted, ...lastTwo(trend.quoted) },
          { label: "Accepted", ink: "green", value: formatMoney(quoteStats.acceptedTotal), sub: `${quoteStats.acceptedCount} accepted`, spark: trend.accepted, ...lastTwo(trend.accepted) },
          { label: "Win rate", ink: "purple", value: winRate == null ? "–" : `${winRate.toFixed(1)}%`, sub: `${quoteStats.acceptedCount} of ${quoteStats.count} accepted`, spark: trend.winRate, points: true, ...lastTwo(trend.winRate) },
          { label: "Awaiting reply", ink: "teal", value: formatMoney(quoteStats.sentTotal), sub: quoteStats.sentCount ? `${quoteStats.sentCount} sent${quoteStats.oldestDays != null ? ` · oldest ${quoteStats.oldestDays} days` : ""}` : "None sent and waiting" },
        ]
      : view === "invoice"
        ? [
            { label: "Invoiced", ink: "blue", value: formatMoney(summary.totalInvoiced), sub: `${invoiceCount} invoices${statsScope}`, spark: trend.invoiced, ...lastTwo(trend.invoiced) },
            { label: "Collected", ink: "green", value: formatMoney(summary.totalPaid), sub: `${collectionRate}% collected`, spark: trend.collected, ...lastTwo(trend.collected) },
            { label: "Outstanding", ink: "purple", value: formatMoney(outstanding), sub: `${formatMoney(summary.totalOverdue)} of it overdue` },
            { label: "Overdue", ink: "rose", value: formatMoney(summary.totalOverdue), sub: overdueCount ? `${overdueCount} invoices${oldestOverdueDays != null ? ` · oldest ${oldestOverdueDays} days` : ""}` : "Nothing overdue", warn: summary.totalOverdue > 0 },
          ]
        : view === "expense"
          ? [
              { label: "Total spent", ink: "blue", value: formatMoney(summary.totalExpenses), sub: `${filteredExpenses.length} expenses`, spark: trend.spent, ...lastTwo(trend.spent) },
              { label: "This month", ink: "green", value: formatMoney(expenseStats.thisMonth), sub: new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric" }), ...lastTwo(trend.spent), lowerIsBetter: true },
              { label: "Waiting for payment", ink: "teal", value: formatMoney(expenseStats.pendingTotal), sub: `${expenseStats.pendingCount} pending or requested` },
            ]
          : [
              { label: "Quoted", ink: "blue", value: formatMoney(summary.totalQuoted), sub: `${quoteStats.count} quotes`, spark: trend.quoted, ...lastTwo(trend.quoted) },
              { label: "Invoiced", ink: "purple", value: formatMoney(summary.totalInvoiced), sub: `${invoiceCount} invoices`, spark: trend.invoiced, ...lastTwo(trend.invoiced) },
              { label: "Collected", ink: "green", value: formatMoney(summary.totalPaid), sub: `${collectionRate}% collected`, spark: trend.collected, ...lastTwo(trend.collected) },
              { label: "Outstanding", ink: "teal", value: formatMoney(outstanding), sub: `${formatMoney(summary.totalOverdue)} overdue`, warn: summary.totalOverdue > 0 },
              ...(hasExpenseAccess ? [{ label: "Expenses", ink: "rose" as const, value: formatMoney(summary.totalExpenses), sub: `${filteredExpenses.length} expenses`, spark: trend.spent, ...lastTwo(trend.spent), lowerIsBetter: true }] : []),
            ];

  // cream-compact: keeps the 32px height on phones (the 44px tap rule made the text pills taller than the icon buttons).
  const PILL = "cream-compact h-8 rounded-full px-3 text-xs font-semibold transition-colors";
  const PILL_PRIMARY = `${PILL} bg-brand-olive text-white hover:opacity-90`;
  const PILL_OUTLINE = `${PILL} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`;
  const PILL_DANGER = `${PILL} border border-rose-200 bg-white text-rose-600 hover:bg-rose-50`;
  const ICON_BUTTON = "flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-600 hover:bg-slate-50";
  const FILTER_FIELD = "h-9 rounded-full border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-brand-olive focus:outline-none";
  const recordNoun = view === "quote" ? "quotes" : view === "invoice" ? "invoices" : view === "expense" ? "expenses" : "records";

  return (
    <RequireAdmin allowExpenseRole>
    <div className="space-y-4">

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 max-sm:flex-nowrap max-sm:items-center">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-slate-900">{VIEW_COPY[view].title}</h1>
          <p className="mt-1 text-sm text-slate-500">{VIEW_COPY[view].subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isReportView && (
            <button type="button" onClick={() => setShowImportModal(true)} aria-label="Import" title="Import" className={`${PHONE_ICON_BUTTON} rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50`}>
              <ActionLabel icon="upload" label="Import" />
            </button>
          )}
          {(view === "quote" || view === "invoice") && (
            <button type="button" onClick={() => setShowSettingsModal(true)} aria-label="Settings" title="Settings" className={`${PHONE_ICON_BUTTON} rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50`}>
              <ActionLabel icon="gear" label="Settings" />
            </button>
          )}
          {hasExpenseAccess && isExpenseView && (
            <button type="button" onClick={() => setShowExpenseModal(true)} aria-label="New expense" title="New expense" className={`${PHONE_ICON_BUTTON} rounded-full bg-brand-brown px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90`}>
              <ActionLabel icon="plus" label="+ New expense" />
            </button>
          )}
          {view === "quote" && (
            <button type="button" onClick={() => { setCreateType("quote"); setShowCreateModal(true); }} aria-label="New quote" title="New quote" className={`${PHONE_ICON_BUTTON} rounded-full bg-brand-brown px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90`}>
              <ActionLabel icon="plus" label="+ New quote" />
            </button>
          )}
          {view === "invoice" && (
            <button type="button" onClick={() => setShowStatement(true)} aria-label="Statement of account" title="Statement of account" className={`${PHONE_ICON_BUTTON} rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50`}>
              <ActionLabel icon="doc" label="Statement of account" />
            </button>
          )}
          {view === "invoice" && (
            <button type="button" onClick={() => { setCreateType("invoice"); setShowCreateModal(true); }} aria-label="New invoice" title="New invoice" className={`${PHONE_ICON_BUTTON} rounded-full bg-brand-brown px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90`}>
              <ActionLabel icon="plus" label="+ New invoice" />
            </button>
          )}
        </div>
      </div>

      {showStatement && <StatementOfAccountModal companyId={companyFilter !== "all" ? companyFilter : null} companies={companyOptions} onClose={() => setShowStatement(false)} />}

      {/* Summary: only the figures for this page */}
      <div className={`grid grid-cols-2 gap-3 ${statCards.length >= 5 ? "lg:grid-cols-5" : statCards.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
        {statCards.map((card, i) => (
          <StatTile key={card.label} card={card} index={i} />
        ))}
      </div>

      {/* Filters */}
      <div className="space-y-3">
      <div className="relative w-full sm:max-w-md">
          <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-4.35-4.35M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z" />
          </svg>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isExpenseView ? "Search expenses by title or type" : "Search by client, number, project or amount"}
            aria-label="Search"
            className={`${FILTER_FIELD} w-full pl-9`}
          />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {isReportView && (
          <div className="flex flex-wrap gap-1.5">
            {(["all", "quote", "invoice", ...(hasExpenseAccess ? ["expense" as const] : [])] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => handleTypeFilterChange(t)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${typeFilter === t ? "border-brand-olive bg-brand-olive text-white" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"}`}
              >
                {t === "all" ? "All" : t === "quote" ? "Quotes" : t === "invoice" ? "Invoices" : "Expenses"}
              </button>
            ))}
          </div>
        )}
        <FilterPopover
          label="All statuses"
          noun="status"
          pill
          options={statusOptions.map((option) => ({
            value: option.value,
            label: option.label,
            count: isExpenseView || typeFilter === "expense"
              ? expenses.filter((expense) => expense.status === option.value).length
              : invoices.filter((inv) => inv.status === option.value && (typeFilter === "all" || inv.invoice_type === typeFilter)).length,
          }))}
          selected={statusFilter}
          onChange={setStatusFilter}
        />
        {!isExpenseView && typeFilter !== "expense" && (
          <>
            <SearchableDropdown value={companyFilter} onChange={(v) => { setCompanyFilter(v); setProjectFilter("all"); }} options={companyOptions} placeholder="companies" label="All companies" />
            <SearchableDropdown value={projectFilter} onChange={setProjectFilter} options={projectOptions} placeholder="projects" label="All projects" />
          </>
        )}
        <div className="flex items-center gap-2 max-sm:w-full">
          {!isExpenseView && typeFilter !== "expense" && <span className="text-xs font-semibold text-slate-500">Due</span>}
          <input type="date" value={dateFromFilter} onChange={(e) => setDateFromFilter(e.target.value)} aria-label={!isExpenseView && typeFilter !== "expense" ? "Due from" : "From date"} className={`${FILTER_FIELD} max-sm:flex-1`} />
          <span className="text-xs text-slate-500">to</span>
          <input type="date" value={dateToFilter} onChange={(e) => setDateToFilter(e.target.value)} aria-label={!isExpenseView && typeFilter !== "expense" ? "Due to" : "To date"} className={`${FILTER_FIELD} max-sm:flex-1`} />
        </div>
        {hasActiveFilters && (
          <button type="button" onClick={clearFilters} className="rounded-full px-2 py-1 text-xs font-semibold text-brand-olive hover:underline">
            Clear filters
          </button>
        )}
        <div className="ml-auto flex items-center gap-3">
          <span className="text-xs text-slate-500">{filteredRecords.length} {recordNoun}</span>
          <button
            type="button"
            onClick={() => void exportFilteredRecords()}
            disabled={filteredRecords.length === 0}
            aria-label="Export to Excel"
            title="Export to Excel"
            className={`rounded-full border border-slate-300 bg-white px-4 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 ${PHONE_ICON_BUTTON}`}
          >
            <ActionLabel icon="excel" label="Export to Excel" />
          </button>
        </div>
      </div>
      </div>

      {/* Records */}
      {loading ? (
        <div className="flex h-40 items-center justify-center rounded-2xl border border-slate-200 bg-white text-sm text-slate-500">Loading...</div>
      ) : error ? (
        <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>
      ) : filteredRecords.length === 0 ? (
        <div className="flex h-40 flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white text-center">
          <p className="text-sm font-semibold text-slate-800">No {recordNoun} found</p>
          <p className="mt-1 text-xs text-slate-500">{hasActiveFilters ? "Try clearing the filters." : "Nothing here yet."}</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="divide-y divide-slate-100">
            {paginatedRecords.map((record) => {
              if (record.kind === "expense") {
                const expense = record.data;
                const displayType = expense.type === "Others" && expense.other_type ? expense.other_type : expense.type;
                return (
                  <div key={`expense-${expense.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/60">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-olive-tint text-brand-olive">
                        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-slate-900">{expense.title}</p>
                          <StatusBadge status={expense.status} />
                          {isReportView && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">Expense</span>}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {displayType} • {formatDate(expense.expense_date)}
                          {expense.includes_vat ? ` • VAT ${formatMoney(Number(expense.vat_amount) || 0)}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 max-sm:w-full max-sm:pl-[52px]">
                      <p className="text-sm font-semibold text-slate-900">{formatMoney(Number(expense.total) || 0)}</p>
                      {hasExpenseAccess && (
                        <button type="button" onClick={() => setExpenseEditTarget(expense)} title="Edit" aria-label="Edit expense" className={ICON_BUTTON}>
                          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </button>
                      )}
                    </div>
                  </div>
                );
              }

              const inv = record.data;
              const invoicePayments = paymentsMap[inv.id] || [];
              const paidSoFar = invoicePayments.reduce((s, p) => s + p.amount, 0);
              const balance = inv.total - paidSoFar;
              return (
                <div key={inv.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/60 lg:flex-nowrap">
                  <div className="flex min-w-0 items-center gap-3 lg:flex-1">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-olive-tint text-brand-olive">
                      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900">{inv.client_name}</p>
                        <StatusBadge status={inv.status} />
                        {isPaymentDue(inv, paidSoFar) && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-rose-500" title="Payment due" aria-label="Payment due" />
                        )}
                        {isReportView && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium capitalize text-slate-600">{inv.invoice_type}</span>}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {inv.invoice_number} • {formatDate(inv.issue_date)}
                        {inv.project && (
                          <>
                            {" • "}
                            <Link href={`/projects/${inv.project.id}`} className="text-brand-olive hover:underline">{inv.project.name}</Link>
                          </>
                        )}
                      </p>
                      {(servicesMap[inv.id]?.length ?? 0) > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {servicesMap[inv.id].map((service) => (
                            <span key={service} className="rounded-full bg-brand-olive-tint px-2 py-0.5 text-[11px] font-medium text-brand-olive">{serviceLabel(service)}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  {/* Phones: the amount on its own line, the buttons on the line under it. */}
                  <div className="flex flex-wrap items-center justify-end gap-3 lg:shrink max-sm:w-full max-sm:flex-col max-sm:items-stretch max-sm:gap-2 max-sm:pl-[52px]">
                    <div className="text-right max-sm:text-left">
                      <p className="text-sm font-semibold text-slate-900">{formatMoney(inv.total, inv.currency)}</p>
                      {inv.invoice_type === "invoice" && invoicePayments.length > 0 && (
                        <p className="text-xs text-slate-500">
                          Paid {formatMoney(paidSoFar, inv.currency)}{balance > 0.01 ? ` • ${formatMoney(balance, inv.currency)} due` : ""}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 max-sm:justify-start">
                      <button type="button" onClick={() => handleViewPdf(inv)} title="View PDF" aria-label="View PDF" className={ICON_BUTTON}>
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                      </button>
                      {inv.status !== "cancelled" && <ShareMenu invoice={inv} />}
                      <button type="button" onClick={() => setEditTarget(inv)} title="Edit" aria-label="Edit" className={ICON_BUTTON}>
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                      </button>
                      <button type="button" onClick={() => { setDuplicateError(null); setDuplicateTarget(inv); }} title="Duplicate" aria-label="Duplicate" className={ICON_BUTTON}>
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>
                      </button>
                      {(inv.status === "draft" || inv.status === "active") && (
                        <button type="button" onClick={() => handleUpdateStatus(inv, "sent")} className={PILL_PRIMARY}>Mark sent</button>
                      )}
                      {inv.invoice_type === "quote" && inv.status === "sent" && (
                        <>
                          <button type="button" onClick={() => handleUpdateStatus(inv, "accepted")} className={PILL_PRIMARY}>Accepted</button>
                          <button type="button" onClick={() => handleUpdateStatus(inv, "rejected")} className={PILL_DANGER}>Rejected</button>
                        </>
                      )}
                      {inv.invoice_type === "quote" && inv.status === "accepted" && (
                        <button type="button" onClick={() => setConvertId(inv.id)} title="Create invoice" aria-label="Create invoice" className={`${PILL_PRIMARY} max-sm:flex max-sm:w-8 max-sm:items-center max-sm:justify-center max-sm:px-0`}>
                          <svg className="h-3.5 w-3.5 sm:hidden" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M12 11v6M9 14h6" /></svg>
                          <span className="hidden sm:inline">Create invoice</span>
                        </button>
                      )}
                      {inv.invoice_type === "invoice" && inv.status !== "paid" && inv.status !== "cancelled" && (
                        <button type="button" onClick={() => { setPaymentInvoice(inv); setShowPaymentModal(true); }} className={PILL_PRIMARY}>
                          {invoicePayments.length > 0 ? "+ Payment" : "Record payment"}
                        </button>
                      )}
                      {inv.invoice_type === "invoice" && invoicePayments.map((p, idx) => (
                        <button
                          key={p.id}
                          type="button"
                          title={`Receipt for payment ${idx + 1}`}
                          onClick={() => { setReceiptInvoice(inv); setReceiptPayment(p); setShowReceiptModal(true); }}
                          className={PILL_OUTLINE}
                        >
                          {invoicePayments.length > 1 ? `Receipt ${idx + 1}` : "Receipt"}
                        </button>
                      ))}
                      {inv.status !== "paid" && inv.status !== "cancelled" && inv.status !== "rejected" && (
                        <button type="button" onClick={() => setCancelTarget(inv)} title="Cancel" aria-label="Cancel" className={`${PILL_DANGER} max-sm:flex max-sm:w-8 max-sm:items-center max-sm:justify-center max-sm:px-0`}>
                          <svg className="h-3.5 w-3.5 sm:hidden" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="9" /><path d="m5.6 5.6 12.8 12.8" /></svg>
                          <span className="hidden sm:inline">Cancel</span>
                        </button>
                      )}
                      {(deleteAllowed || isSuperAdmin) && (
                        <button type="button" onClick={() => { setDeleteError(null); setDeleteTarget(inv); }} title="Delete" aria-label="Delete" className={`${ICON_BUTTON} hover:border-rose-300 hover:text-rose-600`}>
                          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m3 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6"/><path d="M10 11v6M14 11v6"/></svg>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
              <p className="text-xs text-slate-500">
                {(currentPage - 1) * RECORDS_PER_PAGE + 1} to {Math.min(currentPage * RECORDS_PER_PAGE, filteredRecords.length)} of {filteredRecords.length}
              </p>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setCurrentPage((page) => Math.max(1, page - 1))} disabled={currentPage === 1} className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">
                  Previous
                </button>
                <span className="text-xs text-slate-500">Page {currentPage} of {totalPages}</span>
                <button type="button" onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))} disabled={currentPage === totalPages} className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>

    {/* Modals */}
    {showCreateModal && (
      <ProjectPickerModal
        projects={projects}
        type={createType}
        settings={settings}
        onClose={() => setShowCreateModal(false)}
        onCreated={() => { void loadAll(); setShowCreateModal(false); }}
      />
    )}
    {hasExpenseAccess && showExpenseModal && (
      <ExpenseCreateModal
        onClose={() => setShowExpenseModal(false)}
        onCreated={() => { void loadAll(); setShowExpenseModal(false); }}
      />
    )}
    {showImportModal && (
      <InvoiceImportModal
        onClose={() => setShowImportModal(false)}
        onImported={() => { void loadAll(); setShowImportModal(false); }}
      />
    )}
    {hasExpenseAccess && expenseEditTarget && (
      <ExpenseCreateModal
        expense={expenseEditTarget}
        onClose={() => setExpenseEditTarget(null)}
        onCreated={() => { void loadAll(); setExpenseEditTarget(null); }}
      />
    )}
    {showSettingsModal && (
      <InvoiceSettingsModal
        settings={settings}
        onClose={() => setShowSettingsModal(false)}
        onSaved={() => { void loadSettings(); setShowSettingsModal(false); }}
      />
    )}
    {convertId && !loading && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="convert-quote-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
          {!convertTarget ? (
            <>
              <h3 id="convert-quote-title" className="text-xl font-semibold text-slate-900">Quotation not found</h3>
              <p className="mt-2 text-sm text-slate-600">This quotation may have been deleted.</p>
              <div className="mt-5 flex justify-end">
                <button type="button" onClick={closeConvert} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Close</button>
              </div>
            </>
          ) : convertExisting ? (
            <>
              <h3 id="convert-quote-title" className="text-xl font-semibold text-slate-900">Already invoiced</h3>
              <p className="mt-2 text-sm text-slate-600">{convertTarget.invoice_number} for {convertTarget.client_name} already has an invoice: {convertExisting.invoice_number}.</p>
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={closeConvert} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Close</button>
                <Link href="/financials/invoices" className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90">View invoices</Link>
              </div>
            </>
          ) : (
            <>
              <h3 id="convert-quote-title" className="text-xl font-semibold text-slate-900">Create invoice</h3>
              <p className="mt-2 text-sm text-slate-600">
                Create an invoice from {convertTarget.invoice_number} for {convertTarget.client_name} ({sharedFormatMoney(convertTarget.total, convertTarget.currency)})? It copies the items, and the quotation is marked accepted.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" disabled={converting} onClick={closeConvert} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Not now</button>
                <button type="button" disabled={converting} onClick={() => void confirmConvert()} className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
                  {converting ? "Creating..." : "Create invoice"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    )}

    {duplicateTarget && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="duplicate-invoice-title" className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
          <h3 id="duplicate-invoice-title" className="text-xl font-semibold text-slate-900">Duplicate this {duplicateTarget.invoice_type === "quote" ? "quote" : "invoice"}?</h3>
          <p className="mt-2 text-sm text-slate-600">
            {duplicateTarget.invoice_number} · {duplicateTarget.client_name}, {sharedFormatMoney(duplicateTarget.total, duplicateTarget.currency)}.<br />
            The copy gets a new number, the same items, amounts and payment schedule, and today&apos;s date. Payments are not copied. It opens for editing straight after.
          </p>
          {duplicateError && <p role="alert" className="mt-3 text-sm text-red-600">{duplicateError}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" disabled={duplicating} onClick={() => setDuplicateTarget(null)} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50">Cancel</button>
            <button type="button" disabled={duplicating} onClick={() => void duplicateRecord(duplicateTarget)} className="rounded-full bg-brand-olive px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
              {duplicating ? "Duplicating…" : "Duplicate"}
            </button>
          </div>
        </div>
      </div>
    )}
    {deleteTarget && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="delete-invoice-title" className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
          <h3 id="delete-invoice-title" className="text-xl font-semibold text-slate-900">Delete this {deleteTarget.invoice_type === "quote" ? "quote" : "invoice"}?</h3>
          <p className="mt-2 text-sm text-slate-600">
            {deleteTarget.invoice_number} · {deleteTarget.client_name}, {sharedFormatMoney(deleteTarget.total, deleteTarget.currency)}.<br />
            It will be removed from all lists, totals and the Revenue Tracker. Its records are kept in the database.
          </p>
          {deleteError && <p role="alert" className="mt-3 text-sm text-red-600">{deleteError}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" disabled={deleting} onClick={() => setDeleteTarget(null)} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50">Keep it</button>
            <button type="button" disabled={deleting} className="rounded-full bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50" onClick={async () => {
              setDeleting(true);
              setDeleteError(null);
              try {
                const { data } = await supabaseClient.auth.getSession();
                if (!data.session) throw new Error("Please sign in again.");
                const response = await fetch(`/api/financials/invoices/${deleteTarget.id}`, {
                  method: "DELETE",
                  headers: { Authorization: `Bearer ${data.session.access_token}` },
                });
                if (!response.ok) {
                  const result = await response.json();
                  throw new Error(result.error || "Unable to delete invoice.");
                }
                setDeleteTarget(null);
                await loadAll();
              } catch (error) {
                setDeleteError(error instanceof Error ? error.message : "Unable to delete invoice.");
              } finally {
                setDeleting(false);
              }
            }}>{deleting ? "Deleting…" : "Delete"}</button>
          </div>
        </div>
      </div>
    )}
    {cancelTarget && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-100">
            <svg className="h-6 w-6 text-red-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
          </div>
          <h3 className="mt-4 text-base font-bold text-slate-900">Cancel {cancelTarget.invoice_type === "quote" ? "Quote" : "Invoice"}?</h3>
          <p className="mt-1.5 text-sm text-slate-500">
            <span className="font-semibold text-slate-700">{cancelTarget.invoice_number}</span> will be marked as cancelled. This cannot be undone.
          </p>
          <div className="mt-5 flex gap-3">
            <button
              type="button"
              onClick={() => setCancelTarget(null)}
              className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50"
            >
              Keep
            </button>
            <button
              type="button"
              onClick={async () => {
                await handleUpdateStatus(cancelTarget, "cancelled");
                setCancelTarget(null);
              }}
              className="rounded-full bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              Yes, Cancel
            </button>
          </div>
        </div>
      </div>
    )}
    {showPdfModal && selectedInvoice && (
      <InvoicePdfModal
        invoice={selectedInvoice as Parameters<typeof InvoicePdfModal>[0]["invoice"]}
        onClose={() => setShowPdfModal(false)}
      />
    )}
    {editTarget && (
      <InvoiceEditModal
        invoice={editTarget}
        settings={settings}
        onClose={() => { setEditTarget(null); if (linkParams?.get("from") === "revenue") window.location.assign("/financials/revenue"); }}
        onSaved={() => { setEditTarget(null); if (linkParams?.get("from") === "revenue") window.location.assign("/financials/revenue"); else void loadAll(); }}
      />
    )}
    {showPaymentModal && paymentInvoice && (
      <PaymentModal
        invoice={paymentInvoice as unknown as MgmtInvoice}
        payments={paymentsMap[paymentInvoice.id] || []}
        onClose={() => { setShowPaymentModal(false); setPaymentInvoice(null); }}
        onSaved={() => { void loadAll(); }}
      />
    )}
    {showReceiptModal && receiptInvoice && receiptPayment && (
      <ReceiptModal
        invoice={receiptInvoice as unknown as MgmtInvoice}
        payment={receiptPayment}
        allPayments={paymentsMap[receiptInvoice.id] || []}
        settings={settings}
        onClose={() => { setShowReceiptModal(false); setReceiptInvoice(null); setReceiptPayment(null); }}
        onRemove={isSuperAdmin ? async () => {
          const { data } = await supabaseClient.auth.getSession();
          if (!data.session) return "Please sign in again.";
          const response = await fetch(`/api/financials/payments/${receiptPayment.id}`, { method: "DELETE", headers: { Authorization: `Bearer ${data.session.access_token}` } });
          if (!response.ok) return ((await response.json().catch(() => ({}))) as { error?: string }).error || "Couldn't remove the payment.";
          setShowReceiptModal(false); setReceiptInvoice(null); setReceiptPayment(null);
          await loadAll();
          return null;
        } : undefined}
      />
    )}
    </RequireAdmin>
  );
}

type StatCard = {
  label: string;
  ink: keyof typeof STAT_INK;
  value: string;
  sub: string;
  spark?: (number | null)[];
  now?: number | null;
  was?: number | null;
  points?: boolean;
  lowerIsBetter?: boolean;
  warn?: boolean;
};

const STAT_INK = { blue: "#2F4AA8", green: "var(--g-3b6212)", purple: "#6B3FB8", teal: "#1F6B6B", rose: "#B23A68" } as const;

const daysSince = (iso: string) => Math.max(0, Math.floor((Date.now() - Date.parse(`${iso.slice(0, 10)}T00:00:00`)) / 86_400_000));

function lastMonths(n: number) {
  const now = new Date();
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (n - 1 - i), 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
}

/** A figure box in the portal style: coloured kicker, the figure, its change against last month, a note and the last twelve months. */
function StatTile({ card, index }: { card: StatCard; index: number }) {
  const ink = STAT_INK[card.ink];
  let change: { text: string; good: boolean } | null = null;
  if (card.now != null && card.was != null) {
    if (card.points) {
      const d = card.now - card.was;
      change = { text: `${d >= 0 ? "+" : ""}${d.toFixed(1)}pt`, good: d >= 0 };
    } else if (card.was !== 0) {
      const d = ((card.now - card.was) / Math.abs(card.was)) * 100;
      change = { text: `${d >= 0 ? "+" : ""}${d.toFixed(1)}%`, good: card.lowerIsBetter ? d <= 0 : d >= 0 };
    }
  }
  return (
    <div className="portal-rise flex min-h-[132px] flex-col rounded-[24px] border border-[#ECEAE4] bg-white px-5 py-4" style={{ "--rise-delay": `${index * 70}ms` } as React.CSSProperties}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: ink }}>
        {card.label}
      </p>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
        <span className={`text-[22px] font-semibold leading-none tracking-[-0.035em] tabular-nums sm:text-[28px] ${card.warn ? "text-[#B3261E]" : "text-[#111111]"}`}>{card.value}</span>
        {change && <span className={`text-[12px] font-semibold ${change.good ? "text-[#3B7A1E]" : "text-[#B3261E]"}`} title="This month against last month">{change.text}</span>}
      </p>
      {/* Phones: the trend line sits above the note, so the note has the full width instead of "448 …". */}
      <div className="mt-auto flex items-end justify-between gap-3 pt-3 max-sm:flex-col-reverse max-sm:items-start max-sm:gap-2">
        <p className="min-w-0 truncate text-[12px] text-[#8F8D87] max-sm:whitespace-normal" title={card.sub}>{card.sub}</p>
        {card.spark && <Spark values={card.spark} ink={ink} />}
      </div>
    </div>
  );
}
