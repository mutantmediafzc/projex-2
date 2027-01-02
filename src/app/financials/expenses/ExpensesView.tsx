"use client";

import { useUrlParam } from "@/lib/useUrlParam";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import { formatMoney } from "@/lib/money";
import {
  COST_FOR,
  COUNTED_EXPENSE_STATUSES,
  EXPENSE_STATUSES,
  EXPENSE_STATUS_STYLE,
  EXPENSE_TYPES,
  costForLabel,
  expenseStatusLabel,
  type Expense,
  type ExpenseStatus,
} from "@/lib/expenses";
import ActionLabel, { PHONE_ICON_BUTTON } from "@/components/ActionLabel";

type Tab = "all" | "mine";

const TAB = "-mb-px border-b-2 px-3 py-2.5 text-sm font-medium transition-colors";
const TAB_ON = "border-brand-olive text-brand-olive";
const TAB_OFF = "border-transparent text-slate-500 hover:text-slate-800";
const LABEL = "mb-1.5 block text-xs font-medium text-slate-600";
const FIELD = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none";
const FILTER = "h-9 rounded-full border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-brand-olive focus:outline-none";
const PILL = "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50";

const money = (value: number) => formatMoney(value, "AED", "auto");
const dubaiToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const monthOf = (date: string) => date.slice(0, 7);
const monthLabel = (month: string) => new Date(`${month}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
const shiftMonth = (month: string, by: number) => {
  const [year, m] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, m - 1 + by, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
};
const typeName = (expense: Expense) => (expense.type === "Others" && expense.other_type ? expense.other_type : expense.type);

async function api(path: string, init?: RequestInit) {
  const { data } = await supabaseClient.auth.getSession();
  if (!data.session) throw new Error("Please sign in again.");
  const response = await fetch(path, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}`, ...(init?.headers ?? {}) } });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Something went wrong.");
  return result;
}

/** Upload a receipt (PDF or image) for an expense. Resolves to the updated expense. */
async function uploadReceipt(id: string, file: File) {
  const { data } = await supabaseClient.auth.getSession();
  if (!data.session) throw new Error("Please sign in again.");
  const form = new FormData();
  form.append("file", file);
  const response = await fetch(`/api/expenses/${id}/receipt`, { method: "POST", headers: { Authorization: `Bearer ${data.session.access_token}` }, body: form });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Couldn't upload the receipt.");
  return result.expense as Expense;
}

/** Open the receipt in a new tab (the link is opened first so the browser doesn't block it). */
async function openReceipt(id: string) {
  const tab = window.open("", "_blank");
  try {
    const result = await api(`/api/expenses/${id}/receipt`);
    if (tab) tab.location.href = result.url;
  } catch (openError) {
    tab?.close();
    window.alert(openError instanceof Error ? openError.message : "Couldn't open the receipt.");
  }
}

/** Receipt number and file, shown when an expense is Paid. Both optional. */
function ReceiptFields({ number, onNumber, file, onFile, current }: { number: string; onNumber: (value: string) => void; file: File | null; onFile: (file: File | null) => void; current?: Expense | null }) {
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div>
        <label className={LABEL} htmlFor="receipt-number">Receipt number <span className="font-normal text-slate-500">(optional)</span></label>
        <input id="receipt-number" value={number} onChange={(e) => onNumber(e.target.value)} className={FIELD} />
      </div>
      <div>
        <label className={LABEL} htmlFor="receipt-file">Receipt <span className="font-normal text-slate-500">(PDF or image, optional)</span></label>
        <input
          id="receipt-file"
          type="file"
          accept="application/pdf,image/*"
          onChange={(e) => onFile(e.target.files?.[0] ?? null)}
          className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-full file:border-0 file:bg-brand-olive-tint file:px-4 file:py-2 file:text-sm file:font-semibold file:text-brand-olive hover:file:opacity-90"
        />
        {current?.receipt_path && !file && (
          <p className="mt-1.5 text-xs text-slate-500">
            Current: {current.receipt_name ?? "receipt"} ·{" "}
            <button type="button" onClick={() => void openReceipt(current.id)} className="font-semibold text-brand-olive hover:underline">View</button>
            {" "}(a new file replaces it)
          </p>
        )}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: ExpenseStatus }) {
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${EXPENSE_STATUS_STYLE[status] ?? "bg-slate-100 text-slate-600"}`}>{expenseStatusLabel(status)}</span>;
}

function StatCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 whitespace-nowrap text-2xl font-semibold tabular-nums text-slate-900">{value}</p>
      <p className="mt-0.5 text-xs text-slate-500">{sub}</p>
    </div>
  );
}

/** Add or edit an expense. Staff fill in a request; people who manage expenses also set the status. */
function ExpenseModal({ expense, copyOf, isManager, onClose, onSaved }: { expense: Expense | null; copyOf?: Expense | null; isManager: boolean; onClose: () => void; onSaved: (saved: Expense) => void }) {
  // Duplicating fills the form from the original; it saves as a new expense dated today.
  const source = expense ?? copyOf ?? null;
  const [title, setTitle] = useState(source?.title ?? "");
  const [type, setType] = useState<string>(source?.type ?? "Office Equipment");
  const [otherType, setOtherType] = useState(source?.other_type ?? "");
  const [payee, setPayee] = useState(source?.payee ?? "");
  const [costFor, setCostFor] = useState(source?.cost_for ?? "office");
  const [price, setPrice] = useState(source ? String(Number(source.price) || "") : "");
  const [includesVat, setIncludesVat] = useState(source?.includes_vat ?? false);
  const [date, setDate] = useState(expense?.expense_date?.slice(0, 10) ?? dubaiToday());
  const [status, setStatus] = useState<ExpenseStatus>(expense?.status ?? (isManager ? "approved" : "requested"));
  const [notes, setNotes] = useState(expense?.notes ?? copyOf?.notes ?? "");
  const [receiptNumber, setReceiptNumber] = useState(expense?.receipt_number ?? "");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amount = Number(price) || 0;
  const vat = includesVat ? Math.round(amount * 0.05 * 100) / 100 : 0;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const paid = isManager && status === "paid";
      const body = JSON.stringify({ title, type, other_type: otherType, payee, cost_for: costFor, price: amount, includes_vat: includesVat, expense_date: date, notes, receipt_number: paid ? receiptNumber : expense?.receipt_number ?? "", ...(isManager ? { status } : {}) });
      const result = expense ? await api(`/api/expenses/${expense.id}`, { method: "PATCH", body }) : await api("/api/expenses", { method: "POST", body });
      let saved = result.expense as Expense;
      if (paid && receiptFile) saved = await uploadReceipt(saved.id, receiptFile);
      onSaved(saved);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center px-4 py-6">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/30" onClick={onClose} />
      <form onSubmit={submit} className="relative z-10 flex max-h-[calc(100vh-3rem)] w-full max-w-lg flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between rounded-t-2xl bg-white px-6 pb-2 pt-6">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">{expense ? "Edit expense" : copyOf ? "Duplicate expense" : isManager ? "New expense" : "New expense request"}</h3>
            <p className="text-xs text-slate-500">{isManager ? "Approved and Paid expenses count as Operation costs in the Revenue Tracker." : "Accounts are told when you submit it, and you're told once it's approved, rejected or paid."}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100">×</button>
        </div>
        <div className="space-y-4 overflow-y-auto p-6">
          {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          <div>
            <label className={LABEL} htmlFor="expense-title">Title</label>
            <input id="expense-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Office rent, Semrush, taxi to shoot" className={FIELD} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={LABEL} htmlFor="expense-type">Type</label>
              <select id="expense-type" value={type} onChange={(e) => setType(e.target.value)} className={FIELD}>
                {EXPENSE_TYPES.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </div>
            <div>
              <label className={LABEL} htmlFor="expense-payee">Payee</label>
              <input id="expense-payee" value={payee} onChange={(e) => setPayee(e.target.value)} placeholder="Who gets paid" className={FIELD} />
            </div>
          </div>
          {type === "Others" && (
            <div>
              <label className={LABEL} htmlFor="expense-other">What type?</label>
              <input id="expense-other" value={otherType} onChange={(e) => setOtherType(e.target.value)} className={FIELD} />
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={LABEL} htmlFor="expense-for">What is it for?</label>
              <select id="expense-for" value={costFor} onChange={(e) => setCostFor(e.target.value)} className={FIELD}>
                {COST_FOR.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
              </select>
            </div>
            {isManager ? (
              <div>
                <label className={LABEL} htmlFor="expense-status">Status</label>
                <select id="expense-status" value={status} onChange={(e) => setStatus(e.target.value as ExpenseStatus)} className={FIELD}>
                  {EXPENSE_STATUSES.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
                </select>
              </div>
            ) : (
              <div>
                <p className={LABEL}>Status</p>
                <div className="flex h-11 items-center"><StatusBadge status={expense?.status ?? "requested"} /></div>
              </div>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={LABEL} htmlFor="expense-amount">Amount</label>
              <input id="expense-amount" type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} className={FIELD} />
            </div>
            <div>
              <label className={LABEL} htmlFor="expense-date">Date</label>
              <input id="expense-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={FIELD} />
            </div>
          </div>
          <label className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-[13px] font-semibold text-slate-700">
            <input type="checkbox" checked={includesVat} onChange={(e) => setIncludesVat(e.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-brand-olive" />
            Add 5% VAT
          </label>
          <div>
            <label className={LABEL} htmlFor="expense-notes">Notes</label>
            <textarea id="expense-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Anything accounts should know: what it's for, receipt, payment details" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
          </div>
          {isManager && status === "paid" && (
            <ReceiptFields number={receiptNumber} onNumber={setReceiptNumber} file={receiptFile} onFile={setReceiptFile} current={expense} />
          )}
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between text-[12px] text-slate-500"><span>VAT</span><span>{money(vat)}</span></div>
            <div className="mt-1 flex items-center justify-between text-sm font-bold text-slate-900"><span>Total</span><span>{money(amount + vat)}</span></div>
          </div>
        </div>
        <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4">
          <button type="button" onClick={onClose} className="rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50">Cancel</button>
          <button type="submit" disabled={saving} className="rounded-full bg-brand-brown px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {saving ? "Saving…" : expense ? "Save changes" : isManager ? "Add expense" : "Submit request"}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Changing a request's status, with an optional note for the person who asked. */
function DecisionModal({ expense, status, onClose, onDone }: { expense: Expense; status: ExpenseStatus; onClose: () => void; onDone: (saved: Expense) => void }) {
  const [note, setNote] = useState("");
  const [receiptNumber, setReceiptNumber] = useState(expense.receipt_number ?? "");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const who = expense.requester?.full_name ?? "the person who asked";
  async function confirm() {
    setSaving(true);
    setError(null);
    try {
      const result = await api(`/api/expenses/${expense.id}`, { method: "PATCH", body: JSON.stringify({ statusOnly: true, status, decisionNote: note, ...(status === "paid" ? { receipt_number: receiptNumber } : {}) }) });
      let saved = result.expense as Expense;
      if (status === "paid" && receiptFile) saved = await uploadReceipt(saved.id, receiptFile);
      onDone(saved);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Couldn't update it.");
      setSaving(false);
    }
  }
  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div role="dialog" aria-modal="true" className="relative z-10 max-h-[calc(100vh-3rem)] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <h3 className="text-xl font-semibold text-slate-900">Mark as {expenseStatusLabel(status)}?</h3>
        <p className="mt-2 text-sm text-slate-600">{expense.title}, {money(Number(expense.total) || 0)}. {who === "the person who asked" ? "The person who asked" : who} will be notified.</p>
        <label className={`${LABEL} mt-4`} htmlFor="decision-note">Note {status === "rejected" ? "(why it was rejected)" : "(optional)"}</label>
        <textarea id="decision-note" value={note} onChange={(e) => setNote(e.target.value)} rows={3} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-olive focus:outline-none" />
        {status === "paid" && (
          <div className="mt-4">
            <ReceiptFields number={receiptNumber} onNumber={setReceiptNumber} file={receiptFile} onFile={setReceiptFile} current={expense} />
          </div>
        )}
        {error && <p role="alert" className="mt-2 text-sm text-rose-600">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" disabled={saving} onClick={onClose} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50">Cancel</button>
          <button type="button" disabled={saving} onClick={() => void confirm()} className={`rounded-full px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${status === "rejected" ? "bg-rose-600 hover:bg-rose-700" : "bg-brand-olive hover:opacity-90"}`}>
            {saving ? "Saving…" : `Mark ${expenseStatusLabel(status)}`}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ExpensesView() {
  const { hasExpenseAccess, isSuperAdmin, loading: roleLoading } = useUserRole();
  const canManage = hasExpenseAccess || isSuperAdmin;
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [isManager, setIsManager] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useUrlParam<Tab>("tab", "all", ["all", "mine"]);
  const [month, setMonth] = useState(() => monthOf(dubaiToday()));
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | ExpenseStatus>("all");
  const [editing, setEditing] = useState<Expense | "new" | null>(null);
  const [copying, setCopying] = useState<Expense | null>(null);
  const [deciding, setDeciding] = useState<{ expense: Expense; status: ExpenseStatus } | null>(null);
  const [deleting, setDeleting] = useState<Expense | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function deleteExpense() {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await api(`/api/expenses/${deleting.id}`, { method: "DELETE" });
      setExpenses((current) => current.filter((expense) => expense.id !== deleting.id));
      setDeleting(null);
    } catch (deleteFailure) {
      setDeleteError(deleteFailure instanceof Error ? deleteFailure.message : "Couldn't delete the expense.");
    } finally {
      setDeleteBusy(false);
    }
  }

  const load = useCallback(async (manage: boolean) => {
    try {
      const result = await api(`/api/expenses${manage ? "?scope=all" : ""}`);
      setExpenses(result.expenses as Expense[]);
      setIsManager(Boolean(result.isManager));
      setUserId(result.userId as string);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Couldn't load expenses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (roleLoading) return;
    // Links from notifications and the Revenue Tracker: ?month=2026-12, ?expense=<id>.
    const params = new URLSearchParams(window.location.search);
    const linkedMonth = params.get("month");
    void (async () => {
      if (linkedMonth && /^\d{4}-\d{2}$/.test(linkedMonth)) setMonth(linkedMonth);
      if (!canManage) setTab("mine");
      await load(canManage);
    })();
  }, [roleLoading, canManage, load]);

  // Open the expense a notification links to, on its month.
  useEffect(() => {
    if (loading) return;
    const id = new URLSearchParams(window.location.search).get("expense");
    if (!id) return;
    const found = expenses.find((expense) => expense.id === id);
    window.history.replaceState(null, "", window.location.pathname);
    if (!found) return;
    void Promise.resolve().then(() => {
      setMonth(monthOf(found.expense_date));
      if (isManager && found.requested_by !== userId) setTab("all");
      else setTab("mine");
      setEditing(found);
    });
  }, [loading, expenses, isManager, userId]);

  const visible = useMemo(() => {
    const terms = search.toLowerCase().replace(/,/g, "").split(/\s+/).filter(Boolean);
    return expenses
      .filter((expense) => (tab === "mine" ? expense.requested_by === userId : true))
      .filter((expense) => monthOf(expense.expense_date) === month)
      .filter((expense) => statusFilter === "all" || expense.status === statusFilter)
      .filter((expense) => {
        if (!terms.length) return true;
        const haystack = [expense.title, typeName(expense), expense.payee, expense.notes, expense.requester?.full_name, costForLabel(expense.cost_for), String(expense.total)].filter(Boolean).join(" ").toLowerCase();
        return terms.every((term) => haystack.includes(term));
      });
  }, [expenses, tab, userId, month, statusFilter, search]);

  const monthRows = useMemo(
    () => expenses.filter((expense) => monthOf(expense.expense_date) === month && (tab === "mine" ? expense.requested_by === userId : true)),
    [expenses, month, tab, userId],
  );
  const sum = (rows: Expense[]) => rows.reduce((total, expense) => total + (Number(expense.total) || 0), 0);
  const byStatus = (status: ExpenseStatus) => monthRows.filter((expense) => expense.status === status);
  const counted = monthRows.filter((expense) => COUNTED_EXPENSE_STATUSES.includes(expense.status));
  const byType = useMemo(() => {
    const totals = new Map<string, number>();
    counted.forEach((expense) => totals.set(expense.type, (totals.get(expense.type) ?? 0) + (Number(expense.total) || 0)));
    return [...totals.entries()].sort((a, b) => b[1] - a[1]);
  }, [counted]);
  const waitingAll = expenses.filter((expense) => expense.status === "requested").length;

  function replace(saved: Expense) {
    setExpenses((current) => {
      const exists = current.some((expense) => expense.id === saved.id);
      return exists ? current.map((expense) => (expense.id === saved.id ? saved : expense)) : [saved, ...current];
    });
    setMonth(monthOf(saved.expense_date));
  }

  async function exportMonth() {
    const XLSX = await import("xlsx");
    const sheet = XLSX.utils.json_to_sheet(visible.map((expense) => ({
      Date: expense.expense_date,
      Title: expense.title,
      Type: typeName(expense),
      Payee: expense.payee ?? "",
      "For": costForLabel(expense.cost_for),
      "Requested by": expense.requester?.full_name ?? "",
      Status: expenseStatusLabel(expense.status),
      Amount: Number(expense.price) || 0,
      VAT: Number(expense.vat_amount) || 0,
      Total: Number(expense.total) || 0,
      Notes: expense.notes ?? "",
    })));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Expenses");
    XLSX.writeFile(book, `expenses-${month}.xlsx`);
  }

  const showTabs = isManager;
  const canEdit = (expense: Expense) => isManager || (expense.requested_by === userId && expense.status === "requested");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-80">
          <h1 className="text-2xl font-semibold text-slate-900">Expenses</h1>
          <p className="mt-1 text-sm text-slate-500">{isManager ? "Company expenses and requests, month by month. Approved and Paid count as Operation costs in the Revenue Tracker." : "Your expense requests and where each one is."}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-full border border-slate-300 bg-white">
            <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month" className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-50">‹</button>
            <span className="min-w-[9.5rem] text-center text-sm font-semibold text-slate-900">{monthLabel(month)}</span>
            <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month" className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-50">›</button>
          </div>
          <button type="button" onClick={() => setEditing("new")} className="rounded-full bg-brand-brown px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90">
            {isManager ? "+ New expense" : "+ New request"}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {showTabs && (
          <button type="button" onClick={() => setTab("all")} className={`${TAB} ${tab === "all" ? TAB_ON : TAB_OFF}`}>
            All expenses{waitingAll > 0 && <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800">{waitingAll} to review</span>}
          </button>
        )}
        <button type="button" onClick={() => setTab("mine")} className={`${TAB} ${tab === "mine" ? TAB_ON : TAB_OFF}`}>My requests</button>
      </div>

      {loading ? (
        <div className="h-64 animate-pulse rounded-2xl bg-white" />
      ) : (
        <>
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {tab === "all" ? (
              <>
                <StatCard label={`Operation costs for ${monthLabel(month)}`} value={money(sum(counted))} sub={`${counted.length} approved or paid`} />
                <StatCard label="Paid" value={money(sum(byStatus("paid")))} sub={`${byStatus("paid").length} expenses`} />
                <StatCard label="Approved, not paid" value={money(sum(byStatus("approved")))} sub={`${byStatus("approved").length} to pay`} />
                <StatCard label="Waiting for approval" value={money(sum(byStatus("requested")))} sub={`${byStatus("requested").length} requested`} />
              </>
            ) : (
              <>
                <StatCard label="Requested" value={money(sum(byStatus("requested")))} sub={`${byStatus("requested").length} waiting`} />
                <StatCard label="Approved" value={money(sum(byStatus("approved")))} sub={`${byStatus("approved").length} to be paid`} />
                <StatCard label="Paid" value={money(sum(byStatus("paid")))} sub={`${byStatus("paid").length} paid`} />
                <StatCard label="Rejected" value={money(sum(byStatus("rejected")))} sub={`${byStatus("rejected").length} rejected`} />
              </>
            )}
          </div>

          {tab === "all" && byType.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-sm font-semibold text-slate-900">By type, {monthLabel(month)}</h2>
              <p className="text-xs text-slate-500">Approved and Paid</p>
              <div className="mt-3 grid gap-x-8 gap-y-2 sm:grid-cols-2">
                {byType.map(([type, amount]) => (
                  <div key={type} className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-slate-700">{type}</span>
                    <span className="tabular-nums text-slate-900">{money(amount)} <span className="text-xs text-slate-400">{Math.round((amount / (sum(counted) || 1)) * 100)}%</span></span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-80">
              <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-4.35-4.35M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z" />
              </svg>
              <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title, payee, type or notes" aria-label="Search expenses" className={`${FILTER} w-full pl-9`} />
            </div>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "all" | ExpenseStatus)} aria-label="Status" className={FILTER}>
              <option value="all">All statuses</option>
              {EXPENSE_STATUSES.map((status) => <option key={status.key} value={status.key}>{status.label}</option>)}
            </select>
            <div className="ml-auto flex items-center gap-3">
              <span className="text-xs text-slate-500">{visible.length} expenses · {money(sum(visible))}</span>
              {isManager && (
                <button type="button" onClick={() => void exportMonth()} disabled={!visible.length} aria-label="Export to Excel" title="Export to Excel" className={`rounded-full border border-slate-300 bg-white px-4 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 ${PHONE_ICON_BUTTON}`}>
                  <ActionLabel icon="excel" label="Export to Excel" />
                </button>
              )}
            </div>
          </div>

          {visible.length === 0 ? (
            <div className="flex h-40 flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white text-center">
              <p className="text-sm font-semibold text-slate-800">No expenses for {monthLabel(month)}</p>
              <p className="mt-1 text-xs text-slate-500">{tab === "mine" ? "Use New request to ask for one." : "Try another month or clear the search."}</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {visible.map((expense) => (
                <div key={expense.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 lg:flex-nowrap">
                  <div className="min-w-0 lg:flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm text-slate-900">{expense.title}</p>
                      <StatusBadge status={expense.status} />
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500" title={expense.notes ?? undefined}>
                      {typeName(expense)} · {costForLabel(expense.cost_for)}
                      {expense.payee && <> · {expense.payee}</>}
                      {expense.receipt_number && <> · Receipt {expense.receipt_number}</>}
                      {tab === "all" && expense.requester?.full_name && expense.requested_by !== userId && <> · Requested by {expense.requester.full_name}</>}
                    </p>
                  </div>
                  {/* Phones: the amount on its own line, the buttons under it. */}
                  <div className="flex flex-wrap items-center justify-end gap-2 max-sm:w-full max-sm:justify-start">
                    <span className="text-sm font-semibold tabular-nums text-slate-900 max-sm:w-full">{money(Number(expense.total) || 0)}</span>
                    {isManager && tab === "all" && expense.status === "requested" && (
                      <>
                        <button type="button" onClick={() => setDeciding({ expense, status: "approved" })} className={`${PILL} bg-brand-olive text-white hover:opacity-90`}>Approve</button>
                        <button type="button" onClick={() => setDeciding({ expense, status: "rejected" })} className={`${PILL} border border-rose-200 bg-white text-rose-600 hover:bg-rose-50`}>Reject</button>
                      </>
                    )}
                    {isManager && tab === "all" && expense.status === "approved" && (
                      <button type="button" onClick={() => setDeciding({ expense, status: "paid" })} className={`${PILL} bg-brand-olive text-white hover:opacity-90`}>Mark paid</button>
                    )}
                    {expense.receipt_path && (
                      <button type="button" onClick={() => void openReceipt(expense.id)} title="View receipt" aria-label={`View receipt for ${expense.title}`} className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-600 hover:bg-slate-50">
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" /></svg>
                      </button>
                    )}
                    {(isManager || expense.requested_by === userId) && (
                      <button type="button" onClick={() => setCopying(expense)} title="Duplicate" aria-label={`Duplicate ${expense.title}`} className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-600 hover:bg-slate-50">
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" /></svg>
                      </button>
                    )}
                    {canEdit(expense) && (
                      <button type="button" onClick={() => setEditing(expense)} title="Edit" aria-label={`Edit ${expense.title}`} className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-600 hover:bg-slate-50">
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                      </button>
                    )}
                    {isSuperAdmin && (
                      <button type="button" onClick={() => { setDeleteError(null); setDeleting(expense); }} title="Delete" aria-label={`Delete ${expense.title}`} className="flex h-8 w-8 items-center justify-center rounded-full border border-rose-200 bg-white text-rose-600 hover:bg-rose-50">
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></svg>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {deleting && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4">
          <button type="button" aria-label="Close" className="absolute inset-0 bg-black/30" onClick={() => !deleteBusy && setDeleting(null)} />
          <div role="alertdialog" aria-modal="true" className="relative z-10 w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-xl font-semibold text-slate-900">Delete this expense?</h3>
            <p className="mt-2 text-sm text-slate-600">
              {deleting.title}, {money(Number(deleting.total) || 0)}. This removes it from Expenses and the Revenue Tracker, with its receipt. It can&apos;t be undone.
            </p>
            {deleteError && <p role="alert" className="mt-2 text-sm text-rose-600">{deleteError}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={deleteBusy} onClick={() => setDeleting(null)} className="h-10 rounded-full px-4 text-sm font-semibold text-slate-600 hover:bg-slate-100">Cancel</button>
              <button type="button" disabled={deleteBusy} onClick={() => void deleteExpense()} className="h-10 rounded-full bg-rose-600 px-5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50">
                {deleteBusy ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <ExpenseModal
          expense={editing === "new" ? null : editing}
          isManager={isManager}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            replace(saved);
            setEditing(null);
          }}
        />
      )}
      {copying && (
        <ExpenseModal
          expense={null}
          copyOf={copying}
          isManager={isManager}
          onClose={() => setCopying(null)}
          onSaved={(saved) => {
            replace(saved);
            setCopying(null);
          }}
        />
      )}
      {deciding && (
        <DecisionModal
          expense={deciding.expense}
          status={deciding.status}
          onClose={() => setDeciding(null)}
          onDone={(saved) => {
            replace(saved);
            setDeciding(null);
          }}
        />
      )}
    </div>
  );
}
