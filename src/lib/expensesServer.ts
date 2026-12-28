import { isSuperRole } from "@/lib/userRoleAccess";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/notify";
import { getNotificationSetting, onlyActive } from "@/lib/notificationSettingsServer";
import { callerWithRole } from "@/lib/userRoleAccess";
import { formatMoney } from "@/lib/money";
import { expenseStatusLabel } from "@/lib/expenses";

/** Server-only: who is asking, and whether they manage expenses (approve, pay, see everyone's). */
export async function expenseCaller(request: Request) {
  const caller = await callerWithRole(request);
  if (!caller) return null;
  const { data: auth } = await supabaseAdmin.auth.admin.getUserById(caller.id);
  const meta = (auth.user?.user_metadata ?? {}) as Record<string, unknown>;
  const { data: row } = await supabaseAdmin.from("users").select("full_name, role").eq("id", caller.id).maybeSingle();
  const expenseAccess = meta.expense_access === true || String(meta.role || "").toLowerCase() === "expense" || String(row?.role || "").toLowerCase() === "expense";
  return {
    id: caller.id,
    name: (row?.full_name as string | null) ?? auth.user?.email ?? "A team member",
    isManager: isSuperRole(caller.role) || expenseAccess,
  };
}

export const EXPENSE_SELECT = "*, requester:users!financial_expenses_requested_by_fkey(id, full_name)";

type ExpenseRow = { id: string; title: string; total: number; status: string; requested_by: string | null; notes?: string | null };

const describe = (expense: ExpenseRow) => `${expense.title} (${formatMoney(Number(expense.total) || 0, "AED")})`;

/** A request was submitted: tell accounts (Settings > Notification settings > Expenses > New expense request). */
export async function notifyExpenseSubmitted(expense: ExpenseRow, by: { id: string; name: string }) {
  const setting = await getNotificationSetting("expense.request");
  if (!setting.enabled) return 0;
  return notifyUsers(await onlyActive(setting.user_ids), {
    name: "New expense request",
    content: `${by.name} requested ${describe(expense)}.`,
    source: "expense",
    link: `/financials/expenses?expense=${expense.id}`,
    createdByName: by.name,
  }, { exclude: by.id });
}

/** Approved, rejected or paid: tell the person who asked (and anyone else chosen in Notification settings). */
export async function notifyExpenseDecision(expense: ExpenseRow, by: { id: string; name: string }, note?: string | null) {
  const setting = await getNotificationSetting("expense.decision");
  if (!setting.enabled) return 0;
  const ids = [...setting.user_ids];
  if (setting.audiences.includes("requester") && expense.requested_by) ids.push(expense.requested_by);
  return notifyUsers(await onlyActive(ids), {
    name: `Expense ${expenseStatusLabel(expense.status).toLowerCase()}`,
    content: `${by.name} marked your expense ${describe(expense)} as ${expenseStatusLabel(expense.status)}.${note ? ` Note: ${note}` : ""}`,
    source: "expense",
    link: `/financials/expenses?expense=${expense.id}`,
    createdByName: by.name,
  }, { exclude: by.id });
}
