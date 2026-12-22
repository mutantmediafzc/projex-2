import { INVOICE_SERVICES } from "@/lib/invoiceServices";

/** Expense types. They match the Revenue Tracker's Operation costs, which now come from Expenses. */
export const EXPENSE_TYPES = [
  "Office Rent",
  "Office Utilities",
  "Office Grocery",
  "Office Cleaning",
  "Office Equipment",
  "Phones & Lines",
  "Software & Subscriptions",
  "Ad Spend",
  "PR & Media",
  "Shoots & Production",
  "Visa Expenses",
  "Travel & Transport",
  "Staff Welfare & Bonuses",
  "Commission",
  "Recruitment",
  "Loan Repayment",
  "Tax & Accounting",
  "Others",
] as const;
export type ExpenseType = (typeof EXPENSE_TYPES)[number];

/** Requested → Approved or Rejected → Paid. Approved and Paid count as Operation costs in the Revenue Tracker. */
export const EXPENSE_STATUSES = [
  { key: "requested", label: "Requested" },
  { key: "approved", label: "Approved" },
  { key: "paid", label: "Paid" },
  { key: "rejected", label: "Rejected" },
] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number]["key"];
export const COUNTED_EXPENSE_STATUSES: ExpenseStatus[] = ["approved", "paid"];
/** Status pill colours, the same on Expenses and the Revenue Tracker. */
export const EXPENSE_STATUS_STYLE: Record<string, string> = {
  requested: "bg-amber-100 text-amber-800",
  approved: "bg-blue-100 text-blue-700",
  paid: "bg-brand-olive-tint text-brand-olive",
  rejected: "bg-rose-100 text-rose-700",
};
export const expenseStatusLabel = (status: string) => EXPENSE_STATUSES.find((item) => item.key === status)?.label ?? status;

/** What a cost is for: the office, or one of the services (the Revenue Tracker groups costs by this). */
export const COST_FOR: { key: string; label: string }[] = [{ key: "office", label: "Office cost" }, ...INVOICE_SERVICES.map((service) => ({ key: service.key, label: service.label }))];
export const costForLabel = (key: string | null | undefined) => COST_FOR.find((option) => option.key === key)?.label ?? "Not set";

export type Expense = {
  id: string;
  title: string;
  type: string;
  other_type: string | null;
  payee: string | null;
  notes: string | null;
  receipt_number: string | null;
  receipt_path: string | null;
  receipt_name: string | null;
  cost_for: string | null;
  price: number;
  includes_vat: boolean;
  vat_amount: number;
  total: number;
  expense_date: string;
  status: ExpenseStatus;
  requested_by: string | null;
  requester?: { id: string; full_name: string | null } | null;
  created_by: string | null;
  created_at: string;
  updated_at: string | null;
};
