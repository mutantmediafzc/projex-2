import { COST_FOR, EXPENSE_STATUSES, EXPENSE_TYPES } from "@/lib/expenses";

/** Reads and checks an expense form. Returns the row to save, or an error message. */
export function readExpenseBody(body: Record<string, unknown>) {
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 200) : "";
  if (!title) return { error: "Add a title." } as const;
  const type = typeof body.type === "string" && (EXPENSE_TYPES as readonly string[]).includes(body.type) ? body.type : null;
  if (!type) return { error: "Choose a type." } as const;
  const otherType = type === "Others" && typeof body.other_type === "string" ? body.other_type.trim().slice(0, 100) : "";
  if (type === "Others" && !otherType) return { error: "Say what type of expense it is." } as const;
  const price = Math.round((Number(body.price) || 0) * 100) / 100;
  if (price <= 0) return { error: "The amount must be more than zero." } as const;
  const includesVat = body.includes_vat === true;
  const vat = includesVat ? Math.round(price * 0.05 * 100) / 100 : 0;
  const date = typeof body.expense_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.expense_date) ? body.expense_date : null;
  if (!date) return { error: "Choose a date." } as const;
  const costFor = typeof body.cost_for === "string" && COST_FOR.some((option) => option.key === body.cost_for) ? body.cost_for : "office";
  const text = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);
  return {
    row: {
      title,
      type,
      other_type: type === "Others" ? otherType : null,
      payee: text(body.payee, 200),
      notes: text(body.notes, 2000),
      receipt_number: text(body.receipt_number, 100),
      cost_for: costFor,
      price,
      includes_vat: includesVat,
      vat_amount: vat,
      total: Math.round((price + vat) * 100) / 100,
      expense_date: date,
    },
  } as const;
}

export const isExpenseStatus = (value: unknown): value is string => typeof value === "string" && EXPENSE_STATUSES.some((status) => status.key === value);
