"use client";

import { useUrlParam } from "@/lib/useUrlParam";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import { formatMoney } from "@/lib/money";
import { richToPlain } from "@/lib/richText";
import { INVOICE_SERVICES, serviceLabel, type RevenueTeam } from "@/lib/invoiceServices";
import { COUNTED_EXPENSE_STATUSES, EXPENSE_STATUS_STYLE, expenseStatusLabel } from "@/lib/expenses";
import InvoicePdfModal from "@/app/projects/[id]/InvoicePdfModal";
import LineChart from "@/app/portal/[token]/LineChart";
import { Spark } from "@/app/portal/[token]/seo/SeoReport";
import UserAvatar from "@/components/UserAvatar";
import InvoiceEditModal from "@/app/projects/[id]/InvoiceEditModal";
import type { Invoice as ManagedInvoice, InvoiceSettings } from "@/app/projects/[id]/InvoiceManagement";

/**
 * Finance > Revenue Tracker (replaces the Revenue Breakdown sheet). Owners only, as it holds salaries.
 * Revenue comes from Cream invoices, broken down by each line item's service; amounts include VAT (VAT is a cost) and an
 * invoice counts in the month of its invoice date. Costs (one list for the whole company) and the month's
 * target are entered here.
 */

type CostKind = "team_cost" | "external_cost";
/** An Approved or Paid expense, counted as an Operation cost in its month. */
type OperationCost = CostLine & { month: string; type: string; payee: string | null; status: string };
type CostLine = { key: string; kind: CostKind; label: string; amount: number; service: string | null; userId: string | null };
/** Staff from User Management: team costs are per person, grouped by their office. */
type Person = { id: string; name: string; avatar: string | null; office: "dubai" | "remote"; active: boolean };
type MonthRow = { id: string; month: string; target: number };
type StoredLine = { id: string; month_id: string; team: RevenueTeam | null; kind: CostKind; label: string; amount: number; sort_order: number; service: string | null; user_id: string | null };
type InvoiceRow = { id: string; invoice_number: string; client_name: string; issue_date: string | null; due_date: string | null; subtotal: number; total: number; discount_amount: number | null; tax_amount: number | null; status: string };
type ItemRow = { id: string; invoice_id: string; description: string | null; amount: number; service: string | null };
type RevenueItem = {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  client: string;
  month: string;
  description: string;
  service: string | null;
  amount: number;
  newBusiness: boolean;
  /** As on the Invoices tab: Active until due, then Overdue (with the red dot), Paid once payments cover it. */
  status: string;
  due: boolean;
  /** Set when this amount was moved here from an earlier month: unpaid and overdue, or paid late. */
  carriedFrom: string | null;
  /** The same amount without VAT: profit and margin use this, because the VAT is owed to the tax authority. */
  exVat: number;
  carriedKind: "unpaid" | "paid_late" | null;
};

/** What a cost is for: one of the services, or general office cost. */
const COST_FOR: { key: string; label: string }[] = [{ key: "office", label: "Office cost" }, ...INVOICE_SERVICES.map((service) => ({ key: service.key, label: service.label }))];
const costForLabel = (key: string | null) => COST_FOR.find((option) => option.key === key)?.label ?? "Not set";
/** Team cost lines are a Salary or a Commission; a person can have one of each. */
const PAY_TYPES = [
  { key: "salary", label: "Salary" },
  { key: "commission", label: "Commission" },
] as const;


const money = (value: number) => formatMoney(value, "AED", "auto");
const monthKey = (value: string) => `${value.slice(0, 7)}-01`;
const monthLabel = (month: string) => new Date(`${month.slice(0, 7)}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
const shiftMonth = (month: string, by: number) => {
  const [year, m] = month.slice(0, 7).split("-").map(Number);
  const date = new Date(Date.UTC(year, m - 1 + by, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`;
};
const currentMonth = () => `${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit" }).format(new Date())}-01`;
const clientKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");
let keySeed = 0;
const newKey = () => `l${Date.now().toString(36)}${(keySeed++).toString(36)}`;

/** Reads a whole table past Supabase's 1,000-row page size. */
async function readAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

/**
 * Months and team cost lines. Owners read the salary lines themselves; Admins and Super Admins get each month's
 * target and team costs as one total (revenue_month_totals), so the Overview adds up without showing salaries.
 */
async function readCosts(owner: boolean): Promise<[MonthRow[], StoredLine[]]> {
  if (owner) {
    return Promise.all([
      readAll<MonthRow>((from, to) => supabaseClient.from("revenue_months").select("id, month, target").order("month").range(from, to)),
      readAll<StoredLine>((from, to) => supabaseClient.from("revenue_lines").select("id, month_id, team, kind, label, amount, sort_order, service, user_id").order("sort_order").range(from, to)),
    ]);
  }
  const { data, error } = await supabaseClient.rpc("revenue_month_totals");
  if (error || !data) return [[], []];
  const rows = data as { month_id: string; month: string; target: number | null; team_cost: number | null }[];
  return [
    rows.map((row) => ({ id: row.month_id, month: row.month, target: row.target }) as MonthRow),
    rows
      .filter((row) => Number(row.team_cost) > 0)
      .map((row) => ({ id: `total-${row.month_id}`, month_id: row.month_id, team: null, kind: "team_cost", label: "Team costs", amount: Number(row.team_cost), sort_order: 0, service: null, user_id: null }) as unknown as StoredLine),
  ];
}

async function fetchAll(owner: boolean) {
  const [[months, lines], invoices, deletions, items, users, payments, expenses] = await Promise.all([
    readCosts(owner),
    readAll<InvoiceRow>((from, to) =>
      supabaseClient.from("invoices").select("id, invoice_number, client_name, issue_date, due_date, subtotal, total, discount_amount, tax_amount, status").eq("invoice_type", "invoice").not("status", "in", "(cancelled,draft)").order("issue_date").range(from, to),
    ),
    readAll<{ invoice_id: string }>((from, to) => supabaseClient.from("invoice_deletions").select("invoice_id").range(from, to)),
    readAll<ItemRow>((from, to) => supabaseClient.from("invoice_items").select("id, invoice_id, description, amount, service").order("id").range(from, to)),
    readAll<{ id: string; full_name: string | null; avatar_url: string | null; office: string | null; is_active: boolean | null }>((from, to) =>
      supabaseClient.from("users").select("id, full_name, avatar_url, office, is_active").order("full_name").range(from, to),
    ),
    readAll<{ invoice_id: string; amount: number; payment_date: string | null }>((from, to) =>
      supabaseClient.from("invoice_payments").select("invoice_id, amount, payment_date").order("id").range(from, to),
    ),
    // Operation costs are the Approved and Paid expenses (Finance > Expenses).
    readAll<{ id: string; title: string; type: string; other_type: string | null; payee: string | null; cost_for: string | null; total: number; expense_date: string; status: string }>((from, to) =>
      supabaseClient
        .from("financial_expenses")
        .select("id, title, type, other_type, payee, cost_for, total, expense_date, status")
        .in("status", COUNTED_EXPENSE_STATUSES)
        .order("expense_date")
        .range(from, to),
    ),
  ]);
  const paidSoFar = new Map<string, number>();
  payments.forEach((payment) => paidSoFar.set(payment.invoice_id, (paidSoFar.get(payment.invoice_id) ?? 0) + (Number(payment.amount) || 0)));
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const statusOf = (invoice: InvoiceRow) => {
    const paid = paidSoFar.get(invoice.id) ?? 0;
    const owed = (Number(invoice.total) || 0) - paid > 0.01;
    const base = invoice.status === "unpaid" ? "active" : invoice.status;
    if (!owed && paid > 0) return { status: "paid", due: false };
    const date = (invoice.due_date || invoice.issue_date || "").slice(0, 10);
    const due = owed && base !== "paid" && Boolean(date) && date <= today;
    if (due) return { status: "overdue", due: true };
    if (base === "overdue") return { status: paid > 0.01 ? "partially_paid" : "active", due: false };
    return { status: base, due: false };
  };

  const paymentsOf = new Map<string, { amount: number; date: string }[]>();
  payments.forEach((payment) => {
    const list = paymentsOf.get(payment.invoice_id) ?? [];
    list.push({ amount: Number(payment.amount) || 0, date: (payment.payment_date || "").slice(0, 10) });
    paymentsOf.set(payment.invoice_id, list);
  });
  const thisMonth = currentMonth();
  /** Share of an invoice's total that isn't VAT (0.952… at 5%, 1 when no VAT was charged). */
  const exVatRatio = (invoice: InvoiceRow) => {
    const total = Number(invoice.total) || 0;
    return total > 0 ? Math.max(0, total - (Number(invoice.tax_amount) || 0)) / total : 1;
  };

  /**
   * Which month each part of an invoice counts in. Paid by the end of the month after it's dated, it stays in
   * the month it's dated. Paid two or more months later, it counts in the month it was paid. Still unpaid two or
   * more months on (and overdue), the balance counts in the current month and moves on each month until it's paid.
   */
  const monthShares = (invoice: InvoiceRow, due: boolean) => {
    const home = monthKey(invoice.issue_date!);
    const lateFrom = shiftMonth(home, 2);
    const shares = new Map<string, { amount: number; kind: "unpaid" | "paid_late" | null }>();
    const add = (month: string, amount: number, kind: "unpaid" | "paid_late" | null) => {
      if (amount <= 0.004) return;
      const key = `${month}|${kind ?? ""}`;
      const existing = shares.get(key);
      shares.set(key, { amount: (existing?.amount ?? 0) + amount, kind });
    };
    let left = Number(invoice.total) || 0;
    [...(paymentsOf.get(invoice.id) ?? [])]
      .sort((a, b) => a.date.localeCompare(b.date))
      .forEach((payment) => {
        const amount = Math.min(payment.amount, left);
        left -= amount;
        const paidMonth = payment.date ? monthKey(payment.date) : home;
        if (paidMonth >= lateFrom) add(paidMonth, amount, "paid_late");
        else add(home, amount, null);
      });
    if (left > 0.01 && due && thisMonth >= lateFrom) add(thisMonth, left, "unpaid");
    else add(home, left, null);
    return [...shares.entries()].map(([key, value]) => ({ month: key.split("|")[0], ...value }));
  };

  // Revenue lines: each invoice item's share of the invoice total, so VAT and discounts are included.
  const deleted = new Set(deletions.map((row) => row.invoice_id));
  const live = invoices.filter((invoice) => invoice.issue_date && !deleted.has(invoice.id));
  const firstMonth = new Map<string, string>();
  live.forEach((invoice) => {
    const key = clientKey(invoice.client_name || "");
    const month = monthKey(invoice.issue_date!);
    if (!firstMonth.has(key) || month < firstMonth.get(key)!) firstMonth.set(key, month);
  });
  const byId = new Map(live.map((invoice) => [invoice.id, invoice]));
  const revenue: RevenueItem[] = [];
  const itemsTotal = new Map<string, number>();
  items.forEach((item) => itemsTotal.set(item.invoice_id, (itemsTotal.get(item.invoice_id) ?? 0) + (Number(item.amount) || 0)));
  items.forEach((item) => {
    const invoice = byId.get(item.invoice_id);
    const amount = Number(item.amount) || 0;
    if (!invoice || !amount) return;
    const linesTotal = itemsTotal.get(invoice.id) || 0;
    if (linesTotal <= 0) return;
    const home = monthKey(invoice.issue_date!);
    const status = statusOf(invoice);
    monthShares(invoice, status.due).forEach((share) => {
      revenue.push({
        id: share.kind ? `${item.id}:${share.kind}:${share.month}` : item.id,
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoice_number,
        client: invoice.client_name,
        month: share.month,
        description: richToPlain(item.description).split("\n")[0].trim(),
        service: item.service,
        amount: Math.round(share.amount * (amount / linesTotal) * 100) / 100,
        exVat: Math.round(share.amount * (amount / linesTotal) * exVatRatio(invoice) * 100) / 100,
        newBusiness: firstMonth.get(clientKey(invoice.client_name || "")) === share.month,
        ...status,
        carriedFrom: share.kind ? home : null,
        carriedKind: share.kind,
      });
    });
  });

  return {
    months: months.map((row) => ({ ...row, month: monthKey(row.month), target: Number(row.target) || 0 })),
    lines: lines.map((line) => ({ ...line, amount: Number(line.amount) || 0 })),
    revenue,
    operationCosts: expenses.map((expense) => ({
      key: `expense:${expense.id}`,
      kind: "external_cost" as const,
      label: expense.title,
      amount: Number(expense.total) || 0,
      service: expense.cost_for ?? "office",
      userId: null,
      month: monthKey(expense.expense_date),
      type: expense.type === "Others" && expense.other_type ? expense.other_type : expense.type,
      payee: expense.payee,
      status: expense.status,
    })),
    people: users
      .filter((user) => user.full_name)
      .map((user) => ({ id: user.id, name: user.full_name as string, avatar: user.avatar_url, office: user.office === "remote" ? "remote" : "dubai", active: user.is_active !== false }) as Person),
  };
}

/** Links an old sheet name ("Raven (70%)", "Roniel") to a staff profile when only one person fits. */
function matchPerson(label: string, people: Person[]): string | null {
  const name = label.replace(/\(.*?\)/g, "").trim().toLowerCase();
  if (!name) return null;
  const exact = people.find((person) => person.name.toLowerCase() === name);
  if (exact) return exact.id;
  const first = name.split(/\s+/)[0];
  const byFirst = people.filter((person) => person.name.toLowerCase().split(/\s+/)[0] === first);
  if (byFirst.length === 1) return byFirst[0].id;
  if (first.length >= 3) {
    const byStart = people.filter((person) => person.name.toLowerCase().startsWith(first.slice(0, 3)));
    if (byStart.length === 1) return byStart[0].id;
  }
  return null;
}

/**
 * Cost lines for one month. Months before January 2027 were split by team in the old sheet, so the same line
 * (e.g. "Office Rent") appears once per team: those are added together into one company-wide line.
 */
function monthCosts(stored: StoredLine[], monthId: string | null, people: Person[], freshKeys = false): CostLine[] {
  const merged = new Map<string, CostLine>();
  const nameOf = new Map(people.map((person) => [person.id, person.name]));
  stored
    .filter((line) => line.month_id === monthId)
    .sort((a, b) => a.sort_order - b.sort_order)
    .forEach((line) => {
      // Team costs are per person: shares like "Raven (70%)" and "Raven (30%)" become one line for Raven.
      const userId = line.kind === "team_cost" ? line.user_id ?? matchPerson(line.label, people) : null;
      const service = line.kind === "team_cost" ? (line.service === "commission" || /commission|\bcom\b/i.test(line.label) ? "commission" : "salary") : line.service ?? null;
      const key = userId
        ? `${line.kind}|user:${userId}|${service}`
        : `${line.kind}|${(line.kind === "team_cost" ? line.label.replace(/\(.*?\)/g, "") : line.label).trim().toLowerCase()}|${service ?? ""}`;
      const existing = merged.get(key);
      if (existing) existing.amount = Math.round((existing.amount + line.amount) * 100) / 100;
      else merged.set(key, { key: freshKeys ? newKey() : line.id, kind: line.kind, label: userId ? nameOf.get(userId) ?? line.label : line.label, amount: line.amount, service, userId });
    });
  return [...merged.values()];
}

/** Team cost lines only: Operation costs come from Expenses (Approved and Paid), not from saved lines. */
function teamCosts(stored: StoredLine[], monthId: string | null, people: Person[], freshKeys = false) {
  return monthCosts(stored.filter((line) => line.kind === "team_cost"), monthId, people, freshKeys);
}

/** The month's target is entered with VAT, the same basis as the invoiced revenue it is compared with. */
function summarise(costs: CostLine[], revenue: RevenueItem[], target: number) {
  const sumCost = (kind: CostKind) => costs.filter((line) => line.kind === kind).reduce((total, line) => total + (Number(line.amount) || 0), 0);
  const counted = revenue.filter((item) => item.service);
  const teamCost = sumCost("team_cost");
  const externalCost = sumCost("external_cost");
  const income = counted.reduce((total, item) => total + item.amount, 0);
  const incomeExVat = counted.reduce((total, item) => total + item.exVat, 0);
  const newBusiness = counted.filter((item) => item.newBusiness).reduce((total, item) => total + item.amount, 0);
  // Revenue by product/service (the Service picked on each invoice line), largest first.
  const byService = INVOICE_SERVICES.map((service) => {
    const rows = counted.filter((item) => item.service === service.key);
    const amount = rows.reduce((total, item) => total + item.amount, 0);
    return {
      key: service.key,
      label: service.label,
      amount,
      newBusiness: rows.filter((item) => item.newBusiness).reduce((total, item) => total + item.amount, 0),
      clients: new Set(rows.map((item) => item.client.trim().toLowerCase())).size,
      share: income > 0 ? amount / income : 0,
    };
  }).sort((a, b) => b.amount - a.amount);
  return {
    total: { teamCost, externalCost, cost: teamCost + externalCost, revenue: income - newBusiness, newBusiness, income, incomeExVat, vat: income - incomeExVat, profit: incomeExVat - (teamCost + externalCost), toGo: target - income },
    byService,
    unassigned: revenue.filter((item) => !item.service),
    // Costs by what they're for (Office cost, each service, or not set yet), largest first.
    costsByFor: [
      ...PAY_TYPES.map((pay) => ({
        key: pay.key as string | null,
        label: pay.key === "salary" ? "Salaries" : "Commissions",
        amount: costs.filter((line) => line.kind === "team_cost" && (line.service === "commission" ? "commission" : "salary") === pay.key).reduce((total, line) => total + (Number(line.amount) || 0), 0),
      })),
      ...[...COST_FOR.map((option) => option.key), null].map((key) => ({
        key,
        label: costForLabel(key),
        amount: costs.filter((line) => line.kind === "external_cost" && (line.service ?? null) === key).reduce((total, line) => total + (Number(line.amount) || 0), 0),
      })),
    ]
      .map((row) => ({ ...row, share: teamCost + externalCost > 0 ? row.amount / (teamCost + externalCost) : 0 }))
      .filter((row) => row.amount > 0)
      .sort((a, b) => b.amount - a.amount),
  };
}

const field = "h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none";

export default function RevenueTracker() {
  // Admins, Super Admins and Owners open it. Salaries (Team costs) and Operation costs are Owners only: the
  // database refuses the salary lines to anyone else, so others get monthly totals for the Overview.
  const { isOwner, role, loading: roleLoading, userId } = useUserRole();
  const canView = isOwner || role === "admin";
  const isSuperAdmin = canView;
  const [months, setMonths] = useState<MonthRow[]>([]);
  const [allLines, setAllLines] = useState<StoredLine[]>([]);
  const [revenue, setRevenue] = useState<RevenueItem[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  // View / Edit an invoice in place (same popups as the Invoices page).
  const [viewInvoice, setViewInvoice] = useState<ManagedInvoice | null>(null);
  const [editInvoice, setEditInvoice] = useState<ManagedInvoice | null>(null);
  const [invoiceSettings, setInvoiceSettings] = useState<InvoiceSettings | null>(null);
  const [openingInvoice, setOpeningInvoice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState(currentMonth);
  const [draft, setDraft] = useState<{ month: string; target: number; lines: CostLine[] } | null>(null);
  const [tab, setTab] = useUrlParam<"overview" | "revenue" | CostKind>("tab", "overview", ["overview", "revenue", "team_cost", "external_cost"] as ("overview" | "revenue" | CostKind)[]);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [revenueSearch, setRevenueSearch] = useState("");
  const [operationCosts, setOperationCosts] = useState<OperationCost[]>([]);

  function apply(result: Awaited<ReturnType<typeof fetchAll>>) {
    setOperationCosts(result.operationCosts);
    setMonths(result.months);
    setAllLines(result.lines);
    setRevenue(result.revenue);
    setPeople(result.people);
  }

  useEffect(() => {
    if (!isSuperAdmin) return;
    let alive = true;
    void (async () => {
      try {
        const result = await fetchAll(isOwner);
        if (!alive) return;
        setOperationCosts(result.operationCosts);
        setMonths(result.months);
        setAllLines(result.lines);
        setRevenue(result.revenue);
        setPeople(result.people);
      } catch (loadError) {
        if (alive) setError(loadError instanceof Error ? `Couldn't load: ${loadError.message}` : "Couldn't load.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [isSuperAdmin, isOwner]);

  const savedMonth = months.find((row) => row.month === month) ?? null;
  const savedLines = useMemo<CostLine[]>(() => (savedMonth ? teamCosts(allLines, savedMonth.id, people) : []), [allLines, savedMonth, people]);
  const monthOperationCosts = useMemo(() => operationCosts.filter((line) => line.month === month), [operationCosts, month]);
  const editing = draft && draft.month === month ? draft : null;
  const lines = editing ? editing.lines : savedLines;
  const target = editing ? editing.target : savedMonth?.target ?? 0;
  const dirty = Boolean(editing);
  const monthRevenue = useMemo(() => revenue.filter((item) => item.month === month), [revenue, month]);
  const summary = useMemo(() => summarise([...lines, ...monthOperationCosts], monthRevenue, target), [lines, monthOperationCosts, monthRevenue, target]);
  const previousMonth = useMemo(() => [...months].reverse().find((row) => row.month < month) ?? null, [months, month]);

  function startDraft(next: Partial<{ target: number; lines: CostLine[] }>) {
    setSavedAt(null);
    setDraft({ month, target: next.target ?? target, lines: next.lines ?? lines });
  }
  const updateLine = (key: string, change: Partial<CostLine>) => startDraft({ lines: lines.map((line) => (line.key === key ? { ...line, ...change } : line)) });
  const removeLine = (key: string) => startDraft({ lines: lines.filter((line) => line.key !== key) });
  function copyFrom(source: MonthRow) {
    startDraft({
      target: source.target,
      lines: teamCosts(allLines, source.id, people, true),
    });
  }
  function goTo(next: string) {
    if (dirty && !window.confirm("You have unsaved changes for this month. Discard them?")) return;
    setDraft(null);
    setSavedAt(null);
    setMonth(next);
  }

  async function save() {
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      const { data: monthRow, error: monthError } = await supabaseClient
        .from("revenue_months")
        .upsert({ month, target: editing.target || 0, updated_by: userId, updated_at: new Date().toISOString() }, { onConflict: "month" })
        .select("id")
        .single();
      if (monthError || !monthRow) throw monthError ?? new Error("Couldn't save the month.");
      const oldIds = allLines.filter((line) => line.month_id === monthRow.id && line.kind === "team_cost").map((line) => line.id);
      const rows = editing.lines
        .filter((line) => line.userId || line.label.trim() || Number(line.amount))
        .map((line, index) => ({
          month_id: monthRow.id,
          team: null,
          kind: line.kind,
          label: (line.userId ? people.find((person) => person.id === line.userId)?.name ?? line.label : line.label).trim(),
          user_id: line.kind === "team_cost" ? line.userId : null,
          amount: Number(line.amount) || 0,
          service: line.service || null,
          sort_order: index + 1,
        }));
      // Add the new lines first, then remove the old ones, so a failed save never leaves the month empty.
      if (rows.length) {
        const { error: insertError } = await supabaseClient.from("revenue_lines").insert(rows);
        if (insertError) throw insertError;
      }
      if (oldIds.length) {
        const { error: deleteError } = await supabaseClient.from("revenue_lines").delete().in("id", oldIds);
        if (deleteError) throw deleteError;
      }
      apply(await fetchAll(isOwner));
      setDraft(null);
      setSavedAt(new Date().toLocaleTimeString("en-GB", { hour: "2-digit", hour12: true, minute: "2-digit" }).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase()));
    } catch (saveError) {
      setError(saveError instanceof Error ? `Couldn't save: ${saveError.message}` : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  async function setService(item: RevenueItem, service: string) {
    if (!service) return;
    setError(null);
    const { error: updateError } = await supabaseClient.from("invoice_items").update({ service }).eq("id", item.id);
    if (updateError) {
      setError(`Couldn't set the service: ${updateError.message}`);
      return;
    }
    setRevenue((current) => current.map((row) => (row.id === item.id ? { ...row, service } : row)));
  }

  async function openInvoice(invoiceId: string, mode: "view" | "edit") {
    setOpeningInvoice(invoiceId);
    setError(null);
    try {
      const [{ data: invoice }, { data: items }, { data: breakdowns }, { data: source }, settingsRow] = await Promise.all([
        supabaseClient.from("invoices").select("*").eq("id", invoiceId).single(),
        supabaseClient.from("invoice_items").select("*").eq("invoice_id", invoiceId).order("sort_order"),
        supabaseClient.from("invoice_payment_breakdowns").select("id, description, amount, due_date, status, sort_order").eq("invoice_id", invoiceId).order("sort_order"),
        supabaseClient.from("invoice_payment_breakdowns").select("invoice_id").eq("generated_invoice_id", invoiceId).maybeSingle(),
        invoiceSettings
          ? Promise.resolve(invoiceSettings)
          : supabaseClient.auth.getUser().then(async ({ data }) =>
              data.user ? (((await supabaseClient.from("invoice_settings").select("*").eq("user_id", data.user.id).maybeSingle()).data as InvoiceSettings | null) ?? null) : null,
            ),
      ]);
      if (!invoice) throw new Error("Invoice not found.");
      setInvoiceSettings(settingsRow);
      if (mode === "edit") {
        setEditInvoice(invoice as ManagedInvoice);
        return;
      }
      // Instalment invoices show their parent's payment schedule, as on the Invoices page.
      let schedule = breakdowns ?? [];
      let parentNumber: string | undefined;
      if (source?.invoice_id) {
        const [{ data: parent }, { data: parentBreakdowns }] = await Promise.all([
          supabaseClient.from("invoices").select("invoice_number").eq("id", source.invoice_id).single(),
          supabaseClient.from("invoice_payment_breakdowns").select("id, description, amount, due_date, status, sort_order").eq("invoice_id", source.invoice_id).order("sort_order"),
        ]);
        parentNumber = parent?.invoice_number;
        schedule = parentBreakdowns ?? [];
      }
      setViewInvoice({ ...(invoice as ManagedInvoice), items: items ?? [], payment_breakdowns: schedule, payment_breakdown_parent_invoice_number: parentNumber, is_payment_breakdown_invoice: Boolean(source) } as ManagedInvoice);
    } catch (openError) {
      setError(openError instanceof Error ? `Couldn't open the invoice: ${openError.message}` : "Couldn't open the invoice.");
    } finally {
      setOpeningInvoice(null);
    }
  }

  // Everything per month, worked out once: revenue lines, operation costs and team cost lines grouped by month,
  // then each month's totals. Every box, chart and table reads these instead of filtering the full lists again.
  const byMonth = useMemo(() => {
    const revenueOf = new Map<string, RevenueItem[]>();
    for (const item of revenue) {
      const list = revenueOf.get(item.month);
      if (list) list.push(item);
      else revenueOf.set(item.month, [item]);
    }
    const opsOf = new Map<string, CostLine[]>();
    for (const line of operationCosts) {
      const list = opsOf.get(line.month);
      if (list) list.push(line);
      else opsOf.set(line.month, [line]);
    }
    const teamLines = allLines.filter((line) => line.kind === "team_cost");
    const teamOf = new Map<string, CostLine[]>();
    const rowOf = new Map(months.map((row) => [row.month, row]));
    for (const row of months) teamOf.set(row.month, monthCosts(teamLines, row.id, people));
    const totals = new Map<string, ReturnType<typeof summarise>["total"]>();
    const keys = new Set<string>([...rowOf.keys(), ...revenueOf.keys(), ...opsOf.keys()]);
    for (const key of keys) {
      totals.set(key, summarise([...(teamOf.get(key) ?? []), ...(opsOf.get(key) ?? [])], revenueOf.get(key) ?? [], rowOf.get(key)?.target ?? 0).total);
    }
    return { revenueOf, opsOf, teamOf, rowOf, totals };
  }, [revenue, operationCosts, allLines, months, people]);
  const emptyTotals = useMemo(() => summarise([], [], 0).total, []);
  const totalsFor = useMemo(() => (key: string) => byMonth.totals.get(key) ?? emptyTotals, [byMonth, emptyTotals]);

  const trend = useMemo(() => {
    const keys = new Set(months.map((row) => row.month));
    const earliest = months[0]?.month ?? shiftMonth(currentMonth(), -5);
    for (const key of byMonth.revenueOf.keys()) if (key >= earliest && key <= currentMonth()) keys.add(key);
    return [...keys].sort().reverse().map((key) => ({ month: key, target: byMonth.rowOf.get(key)?.target ?? 0, ...totalsFor(key) }));
  }, [months, byMonth, totalsFor]);
  const year = month.slice(0, 4);
  const yearView = useMemo(() => {
    const now = currentMonth();
    const keys = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}-01`);
    const totals = keys.map((key) => (key <= now ? totalsFor(key) : null));
    const add = (list: (ReturnType<typeof totalsFor> | null)[], pick: (t: ReturnType<typeof totalsFor>) => number) => list.reduce((sum, t) => sum + (t ? pick(t) : 0), 0);
    const lastYear = keys.map((key) => shiftMonth(key, -12)).map((key, i) => (totals[i] ? totalsFor(key) : null));
    const revenueYtd = add(totals, (t) => t.incomeExVat);
    const revenueLastYtd = add(lastYear, (t) => t.incomeExVat);
    const best = totals.reduce<{ i: number; v: number } | null>((top, t, i) => (t && (!top || t.incomeExVat > top.v) ? { i, v: t.incomeExVat } : top), null);
    return {
      keys,
      revenue: totals.map((t) => (t ? t.incomeExVat : null)),
      costs: totals.map((t) => (t ? t.cost : null)),
      revenueYtd,
      costYtd: add(totals, (t) => t.cost),
      profitYtd: add(totals, (t) => t.profit),
      change: revenueLastYtd > 0 ? ((revenueYtd - revenueLastYtd) / revenueLastYtd) * 100 : null,
      best: best && best.v > 0 ? { month: keys[best.i], amount: best.v } : null,
      byService: summarise([], keys.filter((key) => key <= now).flatMap((key) => byMonth.revenueOf.get(key) ?? []), 0),
      // Every cost line of the year so far, for "Costs by what they're for" across the year.
      costs12: summarise(
        keys.filter((key) => key <= now).flatMap((key) => [...(byMonth.teamOf.get(key) ?? []), ...(byMonth.opsOf.get(key) ?? [])]),
        [],
        0,
      ).costsByFor,
      profit: totals.map((t) => (t ? t.profit : null)),
      rows: keys.map((key, i) => ({ month: key, target: byMonth.rowOf.get(key)?.target ?? 0, t: totals[i] })),
    };
  }, [year, totalsFor, byMonth]);
  const last12 = useMemo(() => Array.from({ length: 12 }, (_, i) => totalsFor(shiftMonth(month, i - 11))), [month, totalsFor]);
  const [serviceScope, setServiceScope] = useState<"year" | "month">("year");
  const [costScope, setCostScope] = useState<"year" | "month">("year");
  const [pipelines, setPipelines] = useState<Record<string, Pipeline>>({});
  const pipeline = pipelines[month.slice(0, 7)] ?? null;
  useEffect(() => {
    if (!isSuperAdmin || pipelines[month.slice(0, 7)]) return;
    let alive = true;
    const key = month.slice(0, 7);
    void (async () => {
      const { data: session } = await supabaseClient.auth.getSession();
      const res = await fetch(`/api/financials/pipeline?month=${key}`, { headers: { Authorization: `Bearer ${session.session?.access_token ?? ""}` } });
      if (alive && res.ok) {
        const body = (await res.json()) as Pipeline;
        setPipelines((current) => ({ ...current, [key]: body }));
      }
    })();
    return () => {
      alive = false;
    };
    // The cache is read, not watched: a new month is what triggers a load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSuperAdmin, month]);

  if (roleLoading) return <div className="h-40 animate-pulse rounded-2xl bg-white" />;
  if (!isSuperAdmin) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
        <p className="font-semibold text-slate-900">Admins only</p>
        <p className="mt-1 text-sm text-slate-500">The Revenue Tracker is for Admins, Super Admins and Owners.</p>
      </div>
    );
  }

  // Team costs and Operation costs are Owners only, even from a link.
  const shownTab = !isOwner && (tab === "team_cost" || tab === "external_cost") ? "overview" : tab;
  const countedRevenue = monthRevenue.filter((item) => item.service).sort((a, b) => b.amount - a.amount);
  const revenueTerms = revenueSearch.toLowerCase().replace(/,/g, "").split(/\s+/).filter(Boolean);
  const shownRevenue = revenueTerms.length
    ? countedRevenue.filter((item) => {
        const haystack = [item.client, item.invoiceNumber, serviceLabel(item.service), item.description, item.status, String(item.amount), item.amount.toFixed(2)].join(" ").toLowerCase();
        return revenueTerms.every((t) => haystack.includes(t));
      })
    : countedRevenue;
  const prevTotals = totalsFor(shiftMonth(month, -1));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Revenue Tracker</h1>
          <p className="mt-1 text-sm text-slate-500">Revenue by service from invoices, costs and targets, month by month</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-full border border-slate-300 bg-white">
            <button type="button" onClick={() => goTo(shiftMonth(month, -1))} aria-label="Previous month" className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-50">‹</button>
            <span className="min-w-[9.5rem] text-center text-sm font-semibold text-slate-900">{monthLabel(month)}</span>
            <button type="button" onClick={() => goTo(shiftMonth(month, 1))} aria-label="Next month" className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-50">›</button>
          </div>
          {isOwner && dirty && (
            <button type="button" onClick={() => { setDraft(null); setError(null); }} disabled={saving} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              Discard
            </button>
          )}
          {isOwner && (
          <button type="button" onClick={() => void save()} disabled={!dirty || saving} className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40">
            {saving ? "Saving..." : "Save changes"}
          </button>
          )}
        </div>
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      {savedAt && !dirty && <p className="text-xs text-slate-500">Saved at {savedAt}.</p>}

      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {([
          ["overview", "Overview"],
          ["revenue", "Revenue"],
          ["team_cost", "Team costs"],
          ["external_cost", "Operation costs"],
        ] as const).filter(([key]) => isOwner || (key !== "team_cost" && key !== "external_cost")).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-medium ${shownTab === key ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="h-64 animate-pulse rounded-2xl bg-white" />
      ) : (
        <>
          {shownTab === "overview" && (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              index={0}
              ink="blue"
              label="Revenue"
              value={money(summary.total.income)}
              now={summary.total.income}
              was={prevTotals.income}
              spark={last12.map((t) => t.income)}
              sub={`With 5% VAT · ${money(summary.total.incomeExVat)} before VAT`}
            />
            <StatCard index={1} ink="rose" label="Costs" value={money(summary.total.cost)} now={summary.total.cost} was={prevTotals.cost} lowerIsBetter spark={last12.map((t) => t.cost)} sub={`vs ${shortMonth(`${shiftMonth(month, -1)}-01`)}`} />
            <StatCard
              index={2}
              ink="green"
              label="Profit"
              value={money(summary.total.profit)}
              now={summary.total.profit}
              was={prevTotals.profit}
              spark={last12.map((t) => t.profit)}
              sub={summary.total.incomeExVat > 0 ? `${Math.round((summary.total.profit / summary.total.incomeExVat) * 100)}% margin` : "No revenue yet"}
              tone={summary.total.profit < 0 ? "bad" : undefined}
            />
            <div className="portal-rise flex min-h-[132px] flex-col rounded-[24px] border border-[#ECEAE4] bg-white px-5 py-4" style={{ "--rise-delay": "210ms" } as React.CSSProperties}>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#1F6B6B]">Month&apos;s target</p>
              <div className="mt-1 flex items-center gap-1">
                <span className="text-[28px] font-semibold leading-none text-[#111111]">⃃</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={target ? target.toLocaleString("en-US", { maximumFractionDigits: 2 }) : ""}
                  onChange={(e) => startDraft({ target: Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 })}
                  readOnly={!isOwner}
                  placeholder="0"
                  aria-label="Month's target"
                  className="h-10 w-full rounded-lg border border-transparent bg-transparent px-1 text-[28px] font-semibold tracking-[-0.035em] text-[#111111] hover:border-[#ECEAE4] focus:border-[color:var(--g-8db33a)] focus:outline-none"
                />
              </div>
              <div className="mt-auto pt-2">
                {target > 0 && (
                  <div className="mb-2 h-2 overflow-hidden rounded-full bg-[#F1F0EC]">
                    <div className="h-full rounded-full bg-brand-olive" style={{ width: `${Math.min(100, (summary.total.income / target) * 100)}%` }} />
                  </div>
                )}
                <p className={`text-[12px] ${summary.total.toGo > 0 ? "text-[#8F8D87]" : "text-[#3B7A1E]"}`}>
                  {target <= 0
                    ? "Set a target"
                    : `${summary.total.toGo > 0 ? `${money(summary.total.toGo)} to go` : `reached, ${money(-summary.total.toGo)} over`}`}
                </p>
              </div>
            </div>
          </div>

          )}

          {shownTab === "overview" && (
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
              <section className="portal-rise rounded-[24px] border border-[#ECEAE4] bg-white p-5 md:p-6" style={{ "--rise-delay": "120ms" } as React.CSSProperties}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#111111]">Revenue vs. costs</h2>
                    <p className="text-[13px] text-[#8F8D87]">{year}, month by month · revenue before VAT</p>
                  </div>
                  <div className="flex items-center gap-4 text-[12px] text-[#6B6A65]">
                    <span className="flex items-center gap-1.5"><span className="h-[3px] w-4 rounded-full bg-[#111111]" />Revenue</span>
                    <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-[color:var(--g-8db33a)]" />Costs</span>
                  </div>
                </div>
                <div className="mt-5 grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
                  <div className="flex flex-col">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">Revenue · {year} so far</p>
                    <p className="mt-2 text-[34px] font-semibold leading-none tracking-[-0.04em] tabular-nums text-[#111111]">{money(yearView.revenueYtd)}</p>
                    {yearView.change != null && (
                      <span className={`mt-3 w-fit rounded-full px-2.5 py-1 text-[12px] font-semibold ${yearView.change >= 0 ? "bg-[color:var(--g-eef7d8)] text-[color:var(--g-3b6212)]" : "bg-[#FBE7EE] text-[#B23A68]"}`}>
                        {yearView.change >= 0 ? "+" : ""}
                        {yearView.change.toFixed(1)}% on {Number(year) - 1}
                      </span>
                    )}
                    <dl className="mt-auto divide-y divide-[#ECEAE4] pt-6 text-[14px]">
                      <div className="flex items-center justify-between py-2.5">
                        <dt className="text-[#6B6A65]">Costs</dt>
                        <dd className="font-semibold tabular-nums text-[#111111]">{money(yearView.costYtd)}</dd>
                      </div>
                      <div className="flex items-center justify-between py-2.5">
                        <dt className="text-[#6B6A65]">Profit</dt>
                        <dd className={`font-semibold tabular-nums ${yearView.profitYtd < 0 ? "text-[#B3261E]" : "text-[color:var(--g-3b6212)]"}`}>
                          {money(yearView.profitYtd)}
                          {yearView.revenueYtd > 0 && <span className="ml-1 text-[12px] font-medium text-[#8F8D87]">{Math.round((yearView.profitYtd / yearView.revenueYtd) * 100)}%</span>}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between py-2.5">
                        <dt className="text-[#6B6A65]">Best month</dt>
                        <dd className="font-semibold tabular-nums text-[#111111]">{yearView.best ? `${shortMonth(yearView.best.month)} · ${money(yearView.best.amount)}` : "–"}</dd>
                      </div>
                    </dl>
                  </div>
                  <div className="min-w-0">
                    <LineChart
                      labels={yearView.keys.map(shortMonth)}
                      tips={yearView.keys.map(monthLabel)}
                      height={280}
                      series={[
                        { key: "revenue", label: "Revenue", color: "#111111", values: yearView.revenue, format: money },
                        { key: "costs", label: "Costs", color: "var(--g-8db33a)", values: yearView.costs, format: money, dashed: true },
                      ]}
                    />
                  </div>
                </div>
                <div className="mt-5 border-t border-[#ECEAE4] pt-5">
                  {(() => {
                    const sum = (pick: (t: (typeof last12)[number]) => number) => last12.reduce((total, t) => total + pick(t), 0);
                    const income = sum((t) => t.income);
                    const incomeExVat = sum((t) => t.incomeExVat);
                    const fresh = sum((t) => t.newBusiness);
                    const existing = sum((t) => t.revenue);
                    const cost = sum((t) => t.cost);
                    const profit = sum((t) => t.profit);
                    const tiles = [
                      { label: "Existing clients", value: existing, note: `${income ? Math.round((existing / income) * 100) : 0}% of revenue`, bar: income ? existing / income : 0, colour: "#111111" },
                      { label: "New clients", value: fresh, note: `${income ? Math.round((fresh / income) * 100) : 0}% of revenue`, bar: income ? fresh / income : 0, colour: "var(--g-8db33a)" },
                      { label: "Costs", value: cost, note: `${money(sum((t) => t.teamCost))} team · ${money(sum((t) => t.externalCost))} ops`, bar: incomeExVat ? Math.min(1, cost / incomeExVat) : 0, colour: "#B8B5AD" },
                      { label: "Profit", value: profit, note: incomeExVat ? `${Math.round((profit / incomeExVat) * 100)}% margin` : "No revenue", bar: incomeExVat ? Math.max(0, profit / incomeExVat) : 0, colour: "var(--g-d4f26a)" },
                    ];
                    return (
                      <>
                        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">Last 12 months</p>
                          <p className="text-[12px] text-[#8F8D87]">{monthLabel(shiftMonth(month, -11))} to {monthLabel(month)} · revenue incl. VAT, profit excl. VAT</p>
                        </div>
                        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                          {tiles.map((tile, i) => {
                            const dark = i === 3;
                            return (
                              <div key={tile.label} className={`rounded-[18px] px-4 py-3.5 ${dark ? "bg-[#141413] text-white" : "border border-[#ECEAE4] bg-[#F7F6F3] text-[#111111]"}`}>
                                <p className={`flex items-center gap-2 text-[13px] font-medium ${dark ? "text-white/80" : "text-[#55544F]"}`}>
                                  <span className="h-2 w-2 rounded-[3px]" style={{ background: tile.colour }} />
                                  {tile.label}
                                </p>
                                <p className={`mt-2 text-[22px] font-semibold leading-none tracking-[-0.03em] tabular-nums ${!dark && tile.value < 0 ? "text-[#B3261E]" : ""}`}>{money(tile.value)}</p>
                                <p className={`mt-1 truncate text-[12px] ${dark ? "text-white/60" : "text-[#8F8D87]"}`}>{tile.note}</p>
                                <div className={`mt-3 h-1.5 overflow-hidden rounded-full ${dark ? "bg-white/15" : "bg-[#E8E6E0]"}`}>
                                  <div className="h-full rounded-full" style={{ width: `${Math.round(tile.bar * 100)}%`, background: tile.colour }} />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    );
                  })()}
                </div>
              </section>

              <section className="portal-rise rounded-[24px] border border-[#ECEAE4] bg-white p-5 md:p-6" style={{ "--rise-delay": "200ms" } as React.CSSProperties}>
                {(() => {
                  const scoped = serviceScope === "year" ? yearView.byService : summary;
                  return (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#111111]">Revenue by service</h2>
                          <p className="text-[13px] text-[#8F8D87]">{money(scoped.total.income)} incl. VAT</p>
                        </div>
                        <div className="flex rounded-full bg-[#F4F3EF] p-0.5 text-[12px] font-medium">
                          {(["year", "month"] as const).map((scope) => (
                            <button key={scope} type="button" onClick={() => setServiceScope(scope)} className={`rounded-full px-3 py-1 ${serviceScope === scope ? "bg-white text-[#111111] shadow-sm" : "text-[#6B6A65]"}`}>
                              {scope === "year" ? year : shortMonth(month)}
                            </button>
                          ))}
                        </div>
                      </div>
                      {scoped.total.income <= 0 ? (
                        <p className="mt-6 text-sm text-[#8F8D87]">No invoiced revenue yet.</p>
                      ) : (
                        <div className="mt-5 space-y-3.5">
                          {scoped.byService.filter((service) => service.amount > 0).map((service) => (
                            <div key={service.key}>
                              <div className="flex items-baseline justify-between gap-3 text-[14px]">
                                <span className="font-medium text-[#111111]">{service.label}</span>
                                <span className="tabular-nums text-[#111111]">
                                  <span className="font-semibold">{money(service.amount)}</span>
                                  <span className="ml-2 inline-block w-9 text-right text-[12px] text-[#8F8D87]">{Math.round(service.share * 100)}%</span>
                                </span>
                              </div>
                              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#F1F0EC]">
                                <div className="h-full rounded-full bg-brand-olive" style={{ width: `${Math.max(1, service.share * 100)}%` }} />
                              </div>
                              <p className="mt-1 text-[12px] text-[#8F8D87]">{service.clients} {service.clients === 1 ? "client" : "clients"}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  );
                })()}
              </section>
            </div>
          )}

          {(shownTab === "overview" || shownTab === "revenue") && summary.unassigned.length > 0 && (
            <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5">
              <h2 className="text-sm font-semibold text-slate-900">Needs a service ({summary.unassigned.length})</h2>
              <p className="mt-0.5 text-xs text-slate-600">These invoice lines aren&apos;t counted yet. Pick the service and they&apos;re added to the revenue.</p>
              <div className="mt-3 divide-y divide-amber-100">
                {summary.unassigned.map((item) => (
                  <div key={item.id} className="flex flex-wrap items-center gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900">{item.client}</p>
                      <p className="truncate text-xs text-slate-500">
                        <Link href={`/financials/invoices?invoice=${item.invoiceId}`} className="hover:underline">{item.invoiceNumber}</Link> · {item.description || "No description"}
                      </p>
                    </div>
                    <span className="text-sm font-semibold tabular-nums text-slate-900">{money(item.amount)}</span>
                    <InvoiceActions invoiceNumber={item.invoiceNumber} busy={openingInvoice === item.invoiceId} onView={() => void openInvoice(item.invoiceId, "view")} onEdit={() => void openInvoice(item.invoiceId, "edit")} />
                    <select defaultValue="" onChange={(e) => void setService(item, e.target.value)} aria-label={`Service for ${item.invoiceNumber}`} className="h-9 rounded-lg border border-amber-300 bg-white px-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none">
                      <option value="">Choose a service</option>
                      {INVOICE_SERVICES.map((service) => <option key={service.key} value={service.key}>{service.label}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            </section>
          )}

          {shownTab === "overview" && <SalesPipeline pipeline={pipeline} month={month} />}

          {shownTab === "overview" && (
            <div className="grid gap-4 xl:grid-cols-2">
              <section className="portal-rise rounded-[24px] border border-[#ECEAE4] bg-white p-5 md:p-6">
                {(() => {
                  const rows = costScope === "year" ? yearView.costs12 : summary.costsByFor;
                  const total = costScope === "year" ? yearView.costYtd : summary.total.cost;
                  return (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#111111]">Costs by what they&apos;re for</h2>
                          <p className="text-[13px] text-[#8F8D87]">{money(total)} · salaries, commissions and operation costs</p>
                        </div>
                        <ScopeSwitch value={costScope} onChange={setCostScope} year={year} month={shortMonth(month)} />
                      </div>
                      {rows.length === 0 ? (
                        <p className="mt-6 text-sm text-[#8F8D87]">No costs entered yet.</p>
                      ) : (
                        <div className="mt-5 space-y-3">
                          {rows.map((row) => (
                            <div key={row.key ?? "none"}>
                              <div className="flex items-baseline justify-between gap-3 text-[14px]">
                                <span className={`font-medium ${row.key ? "text-[#111111]" : "text-[#8F8D87]"}`}>{row.label}</span>
                                <span className="tabular-nums text-[#111111]">
                                  <span className="font-semibold">{money(row.amount)}</span>
                                  <span className="ml-2 inline-block w-9 text-right text-[12px] text-[#8F8D87]">{Math.round(row.share * 100)}%</span>
                                </span>
                              </div>
                              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#F1F0EC]">
                                <div className="h-full rounded-full bg-[#55544F]" style={{ width: `${Math.max(1, row.share * 100)}%` }} />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      {rows.some((row) => !row.key) && <p className="mt-4 text-[12px] text-[#8F8D87]">Pick &quot;What is it for?&quot; on each line in Operation costs to fill in &quot;Not set&quot;.</p>}
                    </>
                  );
                })()}
              </section>

              <section className="portal-rise rounded-[24px] border border-[#ECEAE4] bg-white p-5 md:p-6" style={{ "--rise-delay": "80ms" } as React.CSSProperties}>
                <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#111111]">Profit by month</h2>
                <p className="text-[13px] text-[#8F8D87]">{year} · revenue before VAT, less costs</p>
                <ProfitBars months={yearView.keys} values={yearView.profit} selected={month} onPick={goTo} />
              </section>
            </div>
          )}

          {shownTab === "team_cost" && lines.length === 0 && !dirty && previousMonth && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-4">
              <p className="text-sm text-slate-600">No costs entered for {monthLabel(month)} yet.</p>
              <button type="button" onClick={() => copyFrom(previousMonth)} className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90">
                Copy costs and target from {monthLabel(previousMonth.month)}
              </button>
            </div>
          )}

          <div className="grid gap-4">
            {shownTab === "team_cost" && (
              <TeamCosts
                lines={lines.filter((line) => line.kind === "team_cost")}
                people={people}
                monthName={monthLabel(month)}
                onChange={updateLine}
                onRemove={removeLine}
                onAdd={(personId) => {
                  const person = people.find((item) => item.id === personId);
                  const hasSalary = lines.some((line) => line.kind === "team_cost" && line.userId === personId && line.service !== "commission");
                  if (person) startDraft({ lines: [...lines, { key: newKey(), kind: "team_cost", label: person.name, amount: 0, service: hasSalary ? "commission" : "salary", userId: person.id }] });
                }}
              />
            )}

            {shownTab === "external_cost" && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">Operation costs for {monthLabel(month)}</h2>
                    <p className="text-xs text-slate-500">Approved and Paid expenses dated this month. Add or change them in Expenses.</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-semibold tabular-nums text-slate-900">{money(monthOperationCosts.reduce((total, line) => total + line.amount, 0))}</span>
                    <Link href={`/financials/expenses?month=${month.slice(0, 7)}`} className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50">Open Expenses</Link>
                  </div>
                </div>
                <div className="divide-y divide-slate-100">
                  {[...monthOperationCosts].sort((a, b) => b.amount - a.amount).map((line) => (
                    <div key={line.key} className="flex items-center gap-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-sm text-slate-900">{line.label}</span>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${EXPENSE_STATUS_STYLE[line.status] ?? "bg-slate-100 text-slate-600"}`}>{expenseStatusLabel(line.status)}</span>
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {line.type} · {costForLabel(line.service)}{line.payee ? ` · ${line.payee}` : ""}
                        </p>
                      </div>
                      <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">{money(line.amount)}</span>
                    </div>
                  ))}
                  {monthOperationCosts.length === 0 && <p className="py-1 text-xs text-slate-400">No approved or paid expenses this month.</p>}
                </div>
              </div>
            )}

            {shownTab === "revenue" && [shownRevenue].map((rows) => {
              const subtotal = countedRevenue.reduce((total, item) => total + item.amount, 0);
              const shownTotal = rows.reduce((total, item) => total + item.amount, 0);
              return (
                <div key="revenue" className="rounded-2xl border border-slate-200 bg-white p-5">
                  <div className="mb-3 flex items-baseline justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">Revenue for {monthLabel(month)}</h2>
                      <p className="text-xs text-slate-500">From invoices dated this month, plus what is still unpaid from earlier overdue invoices, incl. VAT</p>
                    </div>
                    <span className="text-sm font-semibold tabular-nums text-brand-olive">{money(subtotal)}</span>
                  </div>
                  <div className="mb-2 flex flex-wrap items-center gap-3">
                    <div className="relative w-full sm:w-72">
                      <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-4.35-4.35M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z" />
                      </svg>
                      <input
                        type="search"
                        value={revenueSearch}
                        onChange={(e) => setRevenueSearch(e.target.value)}
                        placeholder="Search client, invoice, service, status"
                        aria-label="Search revenue"
                        className="h-9 w-full rounded-full border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-800 focus:border-brand-olive focus:outline-none"
                      />
                    </div>
                    {revenueTerms.length > 0 && (
                      <span className="text-xs text-slate-500">{rows.length} of {countedRevenue.length} invoices · {money(shownTotal)}</span>
                    )}
                  </div>
                  <div className="divide-y divide-slate-100">
                    {rows.map((item) => (
                      <div key={item.id} className="flex items-center gap-3 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-sm text-slate-900">{item.client}</span>
                            <StatusBadge status={item.status} />
                            {item.due && <span className="h-2 w-2 shrink-0 rounded-full bg-rose-500" title="Payment due" aria-label="Payment due" />}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {item.invoiceNumber} · {serviceLabel(item.service)}
                            {item.carriedFrom && (
                              <span className={item.carriedKind === "unpaid" ? "text-rose-600" : "text-brand-olive"}>
                                {" · "}{item.carriedKind === "unpaid" ? "Unpaid balance" : "Paid late"} from {monthLabel(item.carriedFrom)}
                              </span>
                            )}
                          </p>
                        </div>
                        <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">{money(item.amount)}</span>
                        <InvoiceActions invoiceNumber={item.invoiceNumber} busy={openingInvoice === item.invoiceId} onView={() => void openInvoice(item.invoiceId, "view")} onEdit={() => void openInvoice(item.invoiceId, "edit")} />
                      </div>
                    ))}
                    {rows.length === 0 && <p className="py-1 text-xs text-slate-400">{revenueTerms.length ? "No invoices match your search." : "No invoices yet."}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {shownTab === "overview" && (
        <MonthByMonth
          year={year}
          rows={yearView.rows.filter((row) => row.t)}
          upcoming={trend.filter((row) => row.month > currentMonth() && row.income > 0).sort((x, y) => x.month.localeCompare(y.month))}
          selected={month}
          onPick={goTo}
        />
      )}
      {viewInvoice && <InvoicePdfModal invoice={viewInvoice} settings={invoiceSettings} onClose={() => setViewInvoice(null)} />}
      {editInvoice && (
        <InvoiceEditModal
          invoice={editInvoice}
          settings={invoiceSettings}
          onClose={() => setEditInvoice(null)}
          onSaved={() => {
            setEditInvoice(null);
            void fetchAll(isOwner).then(apply);
          }}
        />
      )}
    </div>
  );
}

function StaffAvatar({ person, name }: { person?: Person; name: string }) {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-olive-tint text-xs font-semibold text-brand-olive">
      {person?.avatar ? <img src={person.avatar} alt="" className="h-full w-full object-cover" /> : (name.trim().charAt(0) || "?").toUpperCase()}
    </span>
  );
}

/** Team costs: one line per staff member, grouped by their office (User Management > Office). */
function TeamCosts({
  lines,
  people,
  monthName,
  onChange,
  onRemove,
  onAdd,
}: {
  lines: CostLine[];
  people: Person[];
  monthName: string;
  onChange: (key: string, change: Partial<CostLine>) => void;
  onRemove: (key: string) => void;
  onAdd: (personId: string) => void;
}) {
  const byId = new Map(people.map((person) => [person.id, person]));
  const salaried = new Set(lines.filter((line) => line.service !== "commission").map((line) => line.userId).filter(Boolean));
  const total = lines.reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
  const groups: { key: string; title: string; rows: CostLine[]; office: "dubai" | "remote" | null }[] = [
    { key: "dubai", title: "Dubai Office", office: "dubai", rows: lines.filter((line) => line.userId && byId.get(line.userId)?.office === "dubai") },
    { key: "remote", title: "Remote Office", office: "remote", rows: lines.filter((line) => line.userId && byId.get(line.userId)?.office === "remote") },
    { key: "unlinked", title: "Not linked to a staff profile", office: null, rows: lines.filter((line) => !line.userId || !byId.has(line.userId)) },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Team cost for {monthName}</h2>
          <p className="text-xs text-slate-500">Salary and commission per staff member. Their office comes from User Management.</p>
        </div>
        <span className="text-sm font-semibold tabular-nums text-slate-900">{money(total)}</span>
      </div>
      {groups.map((group) => {
        if (!group.office && group.rows.length === 0) return null;
        const subtotal = group.rows.reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
        const addable = group.office ? people.filter((person) => person.active && person.office === group.office) : [];
        return (
          <section key={group.key} className={`rounded-2xl border bg-white p-5 ${group.office ? "border-slate-200" : "border-amber-200 bg-amber-50/40"}`}>
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{group.title}</h3>
                <p className="text-xs text-slate-500">
                  {group.office ? `${group.rows.length} ${group.rows.length === 1 ? "person" : "people"}` : "Names from the old sheet that don't match a profile. Pick the person, or remove the line."}
                </p>
              </div>
              <span className="text-sm font-semibold tabular-nums text-slate-900">{money(subtotal)}</span>
            </div>
            <div className="space-y-2">
              {group.rows.map((line) => {
                const person = line.userId ? byId.get(line.userId) : undefined;
                return (
                  <div key={line.key} className="flex items-center gap-2">
                    <StaffAvatar person={person} name={person?.name ?? line.label} />
                    <select
                      value={person ? person.id : ""}
                      onChange={(e) => {
                        const next = byId.get(e.target.value);
                        onChange(line.key, { userId: next?.id ?? null, label: next?.name ?? line.label });
                      }}
                      aria-label="Staff member"
                      className={`${field} min-w-0 flex-1`}
                    >
                      {!person && <option value="">{line.label ? `${line.label} (pick the person)` : "Pick the person"}</option>}
                      {people
                        .filter((item) => item.active || item.id === person?.id)
                        .map((item) => <option key={item.id} value={item.id}>{item.name}{item.office === "remote" ? " (Remote)" : ""}</option>)}
                    </select>
                    <select
                      value={line.service === "commission" ? "commission" : "salary"}
                      onChange={(e) => onChange(line.key, { service: e.target.value })}
                      aria-label={`Salary or commission for ${person?.name ?? line.label}`}
                      className={`${field} w-40 shrink-0`}
                    >
                      {PAY_TYPES.map((pay) => <option key={pay.key} value={pay.key}>{pay.label}</option>)}
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      value={line.amount === 0 ? "" : line.amount}
                      onChange={(e) => onChange(line.key, { amount: Number(e.target.value) || 0 })}
                      placeholder="0"
                      aria-label="Amount"
                      className={`${field} w-32 shrink-0 text-right tabular-nums`}
                    />
                    <button type="button" onClick={() => onRemove(line.key)} aria-label={`Remove ${person?.name ?? line.label}`} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-rose-200 text-rose-600 hover:bg-rose-50">×</button>
                  </div>
                );
              })}
              {group.rows.length === 0 && <p className="text-xs text-slate-400">Nobody yet.</p>}
            </div>
            {group.office && addable.length > 0 && (
              <select
                value=""
                onChange={(e) => e.target.value && onAdd(e.target.value)}
                aria-label={`Add someone from ${group.title}`}
                className="mt-3 h-9 rounded-full border border-slate-300 bg-white px-3 text-sm font-semibold text-brand-olive focus:border-brand-olive focus:outline-none"
              >
                <option value="">+ Add staff</option>
                {addable.map((person) => <option key={person.id} value={person.id}>{person.name}{salaried.has(person.id) ? " (add commission)" : ""}</option>)}
              </select>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** View or edit an invoice in a popup, without leaving the Revenue Tracker. */
function InvoiceActions({ invoiceNumber, busy, onView, onEdit }: { invoiceNumber: string; busy: boolean; onView: () => void; onEdit: () => void }) {
  const button = "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-600 hover:border-brand-olive hover:text-brand-olive disabled:opacity-50";
  return (
    <span className="flex shrink-0 items-center gap-1">
      <button type="button" onClick={onView} disabled={busy} title={`View ${invoiceNumber}`} aria-label={`View ${invoiceNumber}`} className={button}>
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
      </button>
      <button type="button" onClick={onEdit} disabled={busy} title={`Edit ${invoiceNumber}`} aria-label={`Edit ${invoiceNumber}`} className={button}>
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>
      </button>
    </span>
  );
}

const STATUS_COLOURS: Record<string, string> = {
  active: "bg-brand-olive-tint text-brand-olive",
  sent: "bg-blue-100 text-blue-700",
  paid: "bg-emerald-100 text-emerald-700",
  overdue: "bg-red-100 text-red-700",
  partially_paid: "bg-blue-100 text-blue-700",
};

function StatusBadge({ status }: { status: string }) {
  const label = status.replace(/_/g, " ");
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_COLOURS[status] || "bg-slate-100 text-slate-600"}`}>
      {label.charAt(0).toUpperCase() + label.slice(1)}
    </span>
  );
}

/** Year / month switch for the overview cards. */
function ScopeSwitch({ value, onChange, year, month }: { value: "year" | "month"; onChange: (v: "year" | "month") => void; year: string; month: string }) {
  return (
    <div className="flex shrink-0 rounded-full bg-[#F4F3EF] p-0.5 text-[12px] font-medium">
      {(["year", "month"] as const).map((scope) => (
        <button key={scope} type="button" onClick={() => onChange(scope)} className={`rounded-full px-3 py-1 ${value === scope ? "bg-white text-[#111111] shadow-sm" : "text-[#6B6A65]"}`}>
          {scope === "year" ? year : month}
        </button>
      ))}
    </div>
  );
}

/** Profit for each month of the year: green bars up for a profit, red bars down for a loss. */
function ProfitBars({ months: keys, values, selected, onPick }: { months: string[]; values: (number | null)[]; selected: string; onPick: (month: string) => void }) {
  const top = Math.max(1, ...values.map((v) => Math.abs(v ?? 0)));
  const hasLoss = values.some((v) => (v ?? 0) < 0);
  const hasProfit = values.some((v) => (v ?? 0) > 0);
  const up = hasLoss && hasProfit ? 50 : hasLoss ? 0 : 100;
  return (
    <div className="mt-5">
      <div className="relative flex h-[220px] items-stretch gap-1.5">
        <div className="pointer-events-none absolute inset-x-0 border-t border-[#DCD9D2]" style={{ top: `${up}%` }} />
        {keys.map((key, i) => {
          const v = values[i];
          const h = v == null ? 0 : (Math.abs(v) / top) * (hasLoss && hasProfit ? 50 : 100);
          return (
            <button key={key} type="button" onClick={() => onPick(key)} title={v == null ? monthLabel(key) : `${monthLabel(key)}: ${money(v)}`} className="group relative flex-1 rounded-md hover:bg-[#F7F6F3] disabled:cursor-default" disabled={v == null}>
              {v != null && (
                <span
                  className={`absolute inset-x-1 rounded-[5px] ${v >= 0 ? "bg-[color:var(--g-8db33a)]" : "bg-[#E06C7F]"} ${key === selected ? "ring-2 ring-[#111111] ring-offset-1" : ""}`}
                  style={v >= 0 ? { bottom: `${100 - up}%`, height: `${Math.max(1, h)}%` } : { top: `${up}%`, height: `${Math.max(1, h)}%` }}
                />
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex gap-1.5">
        {keys.map((key) => (
          <span key={key} className={`flex-1 text-center text-[11px] ${key === selected ? "font-semibold text-[#111111]" : "text-[#8F8D87]"}`}>
            {shortMonth(key)}
          </span>
        ))}
      </div>
    </div>
  );
}

type YearRow = { month: string; target: number; t: { income: number; cost: number; profit: number } | null };

/** Month by month for the year: revenue, costs, profit with a bar, and the target with its progress; a total row; future months apart. */
function MonthByMonth({ year, rows, upcoming, selected, onPick }: { year: string; rows: YearRow[]; upcoming: { month: string; income: number; cost: number; profit: number; target: number }[]; selected: string; onPick: (month: string) => void }) {
  // The target total, and the revenue it is measured against, only count months that have a target.
  const total = rows.reduce(
    (sum, row) => ({ income: sum.income + row.t!.income, cost: sum.cost + row.t!.cost, profit: sum.profit + row.t!.profit, target: sum.target + (row.target ? row.target : 0), targeted: sum.targeted + (row.target ? row.t!.income : 0) }),
    { income: 0, cost: 0, profit: 0, target: 0, targeted: 0 },
  );
  const topProfit = Math.max(1, ...rows.map((row) => Math.abs(row.t!.profit)));
  const line = (key: string, month: string, income: number, cost: number, profit: number, target: number, muted = false) => (
    <tr key={key} onClick={() => onPick(month)} className={`cursor-pointer transition-colors hover:bg-[#F7F6F3] ${month === selected ? "bg-[color:var(--g-f4f8ea)]" : ""} ${muted ? "text-[#8F8D87]" : ""}`}>
      <td className="px-5 py-3 font-medium text-[#111111]">
        {monthLabel(month)}
        {month === selected && <span className="ml-2 rounded-full bg-[color:var(--g-d4f26a)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#111111]">Selected</span>}
      </td>
      <td className="px-4 py-3 text-right tabular-nums text-[#111111]">{money(income)}</td>
      <td className="px-4 py-3 text-right tabular-nums text-[#55544F]">{cost ? money(cost) : "–"}</td>
      <td className="px-4 py-3">
        {cost ? (
          <div className="flex items-center justify-end gap-3">
            <span className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-[#F1F0EC] sm:block">
              <span className={`block h-full rounded-full ${profit < 0 ? "bg-[#E06C7F]" : "bg-[color:var(--g-8db33a)]"}`} style={{ width: `${Math.max(3, (Math.abs(profit) / topProfit) * 100)}%` }} />
            </span>
            <span className={`w-28 text-right font-semibold tabular-nums ${profit < 0 ? "text-[#B3261E]" : "text-[color:var(--g-3b6212)]"}`}>{money(profit)}</span>
          </div>
        ) : (
          <span className="block text-right text-[#8F8D87]">–</span>
        )}
      </td>
      <td className="px-5 py-3">
        {target ? (
          <div className="flex items-center justify-end gap-3">
            <span className="hidden text-[12px] text-[#8F8D87] md:inline">{money(target)}</span>
            <span className="h-1.5 w-20 overflow-hidden rounded-full bg-[#F1F0EC]">
              <span className="block h-full rounded-full bg-brand-olive" style={{ width: `${Math.min(100, (income / target) * 100)}%` }} />
            </span>
            <span className="w-10 text-right text-[12px] font-semibold tabular-nums text-[#111111]">{Math.round((income / target) * 100)}%</span>
          </div>
        ) : (
          <span className="block text-right text-[#8F8D87]">–</span>
        )}
      </td>
    </tr>
  );
  return (
    <section className="portal-rise overflow-x-auto rounded-[24px] border border-[#ECEAE4] bg-white">
      <div className="px-5 pb-2 pt-5 md:px-6">
        <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#111111]">Month by month</h2>
        <p className="text-[13px] text-[#8F8D87]">{year} · revenue incl. VAT, profit excl. VAT · click a month to open it</p>
      </div>
      <table className="w-full min-w-[720px] text-[14px]">
        <thead>
          <tr className="border-b border-[#ECEAE4] text-left">
            <th className="px-5 py-2.5">Month</th>
            <th className="px-4 py-2.5 text-right">Revenue</th>
            <th className="px-4 py-2.5 text-right">Costs</th>
            <th className="px-4 py-2.5 text-right">Profit</th>
            <th className="px-5 py-2.5 text-right">Target</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#F1F0EC]">
          {[...rows].reverse().map((row) => line(row.month, row.month, row.t!.income, row.t!.cost, row.t!.profit, row.target ? row.target : 0))}
          <tr className="border-t-2 border-[#ECEAE4] bg-[#F7F6F3] font-semibold">
            <td className="px-5 py-3 text-[#111111]">Total {year}</td>
            <td className="px-4 py-3 text-right tabular-nums text-[#111111]">{money(total.income)}</td>
            <td className="px-4 py-3 text-right tabular-nums text-[#111111]">{money(total.cost)}</td>
            <td className={`px-4 py-3 text-right tabular-nums ${total.profit < 0 ? "text-[#B3261E]" : "text-[color:var(--g-3b6212)]"}`}>{money(total.profit)}</td>
            <td className="px-5 py-3 text-right tabular-nums text-[#111111]">{total.target ? `${money(total.target)} · ${Math.round((total.targeted / total.target) * 100)}%` : "–"}</td>
          </tr>
        </tbody>
        {upcoming.length > 0 && (
          <tbody className="divide-y divide-[#F1F0EC]">
            <tr>
              <td colSpan={5} className="px-5 pb-1 pt-5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">
                Upcoming · invoices already dated ahead
              </td>
            </tr>
            {upcoming.map((row) => line(`u-${row.month}`, row.month, row.income, row.cost, row.profit, row.target ? row.target : 0, true))}
          </tbody>
        )}
      </table>
    </section>
  );
}

const shortMonth = (month: string) => new Date(`${month.slice(0, 7)}-01T00:00:00`).toLocaleDateString("en-GB", { month: "short" });

type PipelineStat = { amount: number; count: number; noAmount: number };
type Pipeline = {
  month: string;
  openDeals: number;
  open: PipelineStat;
  proposal: PipelineStat;
  signOff: PipelineStat;
  invoicing: PipelineStat;
  wonThisMonth: PipelineStat;
  months: { month: string; won: number; wonCount: number; created: number; createdValue: number }[];
  people: { id: string; name: string; avatar: string | null; won: number; wonCount: number; wonLastMonth: number; won12: number; wonCount12: number; open: number; openCount: number; created: number }[];
  unassignedWon: PipelineStat;
};

/** The sales pipeline: deals open now, won deals over twelve months, and each salesperson's won deals for the month. */
function SalesPipeline({ pipeline, month }: { pipeline: Pipeline | null; month: string }) {
  if (!pipeline) return <div className="h-[420px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />;
  const tiles = [
    { label: "Pipeline value", stat: pipeline.open, colour: "#111111", noun: `of ${pipeline.openDeals} open deals counted` },
    { label: "Proposal sent · 50%", stat: pipeline.proposal, colour: "var(--g-c9e66b)", noun: "proposals sent" },
    { label: "Sign off · 100%", stat: pipeline.signOff, colour: "var(--g-8db33a)", noun: "at sign off" },
    { label: "Ready to invoice · 100%", stat: pipeline.invoicing, colour: "#B8B5AD", noun: "for invoicing" },
    { label: `Won · ${shortMonth(month)}`, stat: pipeline.wonThisMonth, colour: "var(--g-d4f26a)", noun: "won" },
  ];
  const wonYear = pipeline.months.reduce((total, row) => total + row.won, 0);
  const wonDeals = pipeline.months.reduce((total, row) => total + row.wonCount, 0);
  const topPerson = Math.max(1, ...pipeline.people.map((person) => person.won12));
  return (
    <section className="portal-rise rounded-[24px] border border-[#ECEAE4] bg-white p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#111111]">Sales pipeline</h2>
          <p className="text-[13px] text-[#8F8D87]">Deals board · amounts before VAT · For invoicing and Sign off count 100%, Proposal sent 50%, other stages 0%</p>
        </div>
        {pipeline.open.noAmount > 0 && (
          <p className="rounded-full bg-[#FDF0E3] px-3 py-1 text-[12px] font-medium text-[#B4600F]">
            {pipeline.open.noAmount} of {pipeline.open.count} counted deals have no amount yet
          </p>
        )}
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {tiles.map((tile, i) => {
          const dark = i === tiles.length - 1;
          const share = pipeline.open.amount > 0 ? Math.min(100, (tile.stat.amount / pipeline.open.amount) * 100) : 0;
          return (
            <div key={tile.label} className={`rounded-[18px] px-4 py-3.5 ${dark ? "bg-[#141413] text-white" : "border border-[#ECEAE4] bg-[#F7F6F3] text-[#111111]"}`}>
              <p className={`flex items-center gap-2 text-[13px] font-medium ${dark ? "text-white/80" : "text-[#55544F]"}`}>
                <span className="h-2 w-2 rounded-[3px]" style={{ background: tile.colour }} />
                {tile.label}
              </p>
              <p className="mt-2 text-[22px] font-semibold leading-none tracking-[-0.03em] tabular-nums">{money(tile.stat.amount)}</p>
              <p className={`mt-1 text-[12px] ${dark ? "text-white/60" : "text-[#8F8D87]"}`}>
                {tile.stat.count} {tile.noun}
              </p>
              <div className={`mt-3 h-1.5 overflow-hidden rounded-full ${dark ? "bg-white/15" : "bg-[#E8E6E0]"}`}>
                <div className="h-full rounded-full" style={{ width: `${i === 0 ? (tile.stat.count ? 100 : 0) : share}%`, background: tile.colour }} />
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[15px] font-semibold text-[#111111]">Won deals · last 12 months</p>
            <p className="text-[12px] text-[#8F8D87]">
              {money(wonYear)} from {wonDeals} deals
            </p>
          </div>
          <div className="mt-3">
            <LineChart
              labels={pipeline.months.map((row) => shortMonth(`${row.month}-01`))}
              tips={pipeline.months.map((row) => `${monthLabel(`${row.month}-01`)} · ${row.wonCount} won, ${row.created} new deals`)}
              height={240}
              ownScale
              series={[
                { key: "won", label: "Won", color: "#111111", values: pipeline.months.map((row) => row.won), format: money },
                { key: "created", label: "New deals", color: "var(--g-8db33a)", values: pipeline.months.map((row) => row.created), dashed: true },
              ]}
              legend
            />
          </div>
        </div>
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[15px] font-semibold text-[#111111]">Won deals by person</p>
            <div className="flex shrink-0 gap-4 text-right text-[11px] uppercase tracking-[0.14em] text-[#8F8D87]">
              <span className="w-[92px]">{shortMonth(`${month}-01`)}</span>
              <span className="w-[92px]">12 months</span>
            </div>
          </div>
          {pipeline.people.length === 0 ? (
            <p className="mt-4 text-sm text-[#8F8D87]">No deals assigned to anyone yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-[#F1F0EC]">
              {pipeline.people.map((person) => {
                const change = person.wonLastMonth ? ((person.won - person.wonLastMonth) / person.wonLastMonth) * 100 : null;
                return (
                  <li key={person.id} className="py-2.5">
                    <div className="flex items-center gap-3">
                      <UserAvatar name={person.name} url={person.avatar} size="h-9 w-9 text-xs" ringed />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="truncate text-[14px] font-medium text-[#111111]">{person.name}</p>
                          <div className="flex shrink-0 gap-4 text-right tabular-nums">
                            <p className="w-[92px] text-[14px] font-semibold text-[#111111]">{money(person.won)}</p>
                            <p className="w-[92px] text-[14px] font-semibold text-[#111111]">{money(person.won12)}</p>
                          </div>
                        </div>
                        <div className="flex items-baseline justify-between gap-2 text-[12px] text-[#8F8D87]">
                          <span className="truncate">{money(person.open)} in pipeline</span>
                          <div className="flex shrink-0 gap-4 text-right tabular-nums">
                            <span className="w-[92px]">
                              {person.wonCount} won
                              {change != null && <span className={`ml-1 font-semibold ${change >= 0 ? "text-[#3B7A1E]" : "text-[#B3261E]"}`}>{change >= 0 ? "+" : ""}{change.toFixed(0)}%</span>}
                            </span>
                            <span className="w-[92px]">{person.wonCount12} won</span>
                          </div>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#F1F0EC]">
                          <div className="h-full rounded-full bg-brand-olive" style={{ width: `${(person.won12 / topPerson) * 100}%` }} />
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {pipeline.unassignedWon.count > 0 && <p className="mt-2 text-[12px] text-[#8F8D87]">{pipeline.unassignedWon.count} won deals ({money(pipeline.unassignedWon.amount)}) have no one assigned.</p>}
        </div>
      </div>
    </section>
  );
}

const STAT_INK = { blue: "#2F4AA8", green: "var(--g-3b6212)", rose: "#B23A68", teal: "#1F6B6B" } as const;

/** A figure box in the portal style: coloured label, the figure with its change on last month, a note and the last twelve months. */
function StatCard({ index, ink, label, value, sub, tone, now, was, spark, lowerIsBetter }: { index: number; ink: keyof typeof STAT_INK; label: string; value: string; sub: string; tone?: "bad"; now?: number; was?: number; spark?: number[]; lowerIsBetter?: boolean }) {
  const change = now != null && was ? ((now - was) / Math.abs(was)) * 100 : null;
  const good = change != null && (lowerIsBetter ? change <= 0 : change >= 0);
  return (
    <div className="portal-rise flex min-h-[132px] flex-col rounded-[24px] border border-[#ECEAE4] bg-white px-5 py-4" style={{ "--rise-delay": `${index * 70}ms` } as React.CSSProperties}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: STAT_INK[ink] }}>
        {label}
      </p>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
        <span className={`whitespace-nowrap text-[28px] font-semibold leading-none tracking-[-0.035em] tabular-nums ${tone === "bad" ? "text-[#B3261E]" : "text-[#111111]"}`}>{value}</span>
        {change != null && Number.isFinite(change) && (
          <span className={`text-[12px] font-semibold ${good ? "text-[#3B7A1E]" : "text-[#B3261E]"}`} title="Against last month">
            {change >= 0 ? "+" : ""}
            {change.toFixed(1)}%
          </span>
        )}
      </p>
      <div className="mt-auto flex items-end justify-between gap-3 pt-3">
        <p className="min-w-0 truncate text-[12px] text-[#8F8D87]" title={sub}>{sub}</p>
        {spark && <Spark values={spark} ink={STAT_INK[ink]} />}
      </div>
    </div>
  );
}
