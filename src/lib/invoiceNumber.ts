/**
 * Invoice and quote numbers carry the issue year: INV-26-123456 for a 2026 invoice, QUO-27-123456 for a 2027 quote.
 * The six digits come from the clock, as before, so two documents created a moment apart still differ.
 */
export function documentNumber(prefix: string, issueDate?: string | null) {
  const year = (issueDate && /^\d{4}/.test(issueDate) ? issueDate.slice(0, 4) : new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric" }).format(new Date())).slice(2);
  return `${prefix}-${year}-${Date.now().toString().slice(-6)}`;
}
