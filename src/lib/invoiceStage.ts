/**
 * Where an unpaid invoice stands for the client, by its due date (Dubai time):
 *   upcoming  more than 2 days before the due date: no reminder yet
 *   soon      1 or 2 days before: "due in 2 days"
 *   due       on the due date: "to pay"
 *   overdue   after it (or marked overdue)
 * Paid invoices and quotes are "done".
 */
export type InvoiceStage = "upcoming" | "soon" | "due" | "overdue" | "done";

const DAY = 86_400_000;
export const dubaiDay = () => new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10);
const OPEN = ["active", "overdue", "sent", "unpaid", "partially_paid"];

export function invoiceStage(i: { type?: string; invoice_type?: string; status: string; dueDate?: string | null; due_date?: string | null }, today = dubaiDay()): { stage: InvoiceStage; days: number | null } {
  const type = i.type ?? i.invoice_type;
  if (type === "quote" || !OPEN.includes(i.status)) return { stage: "done", days: null };
  const due = (i.dueDate ?? i.due_date ?? "").slice(0, 10);
  if (i.status === "overdue") return { stage: "overdue", days: due ? Math.round((Date.parse(due) - Date.parse(today)) / DAY) : null };
  if (!due) return { stage: "due", days: null };
  const days = Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY);
  if (days < 0) return { stage: "overdue", days };
  if (days === 0) return { stage: "due", days };
  if (days <= 2) return { stage: "soon", days };
  return { stage: "upcoming", days };
}

/** The pill for an invoice's stage. */
export function invoicePill(stage: InvoiceStage, days: number | null, status?: string): { label: string; tone: string } | null {
  if (stage === "upcoming") return { label: "Upcoming", tone: "bg-[#F1F0EC] text-[#55544F]" };
  if (stage === "soon") return { label: days === 1 ? "Due tomorrow" : `Due in ${days} days`, tone: "bg-[#FDF0E3] text-[#B4600F]" };
  if (stage === "due") return { label: "To pay", tone: "bg-[color:var(--g-d4f26a)] text-[#111111]" };
  if (stage === "overdue") return { label: "Overdue", tone: "bg-[#FDE8E4] text-[#B3261E]" };
  if (status === "paid") return { label: "Paid", tone: "bg-[color:var(--g-eef7d8)] text-[color:var(--g-3b6212)]" };
  if (status === "accepted") return { label: "Accepted", tone: "bg-[color:var(--g-eef7d8)] text-[color:var(--g-3b6212)]" };
  return null;
}
