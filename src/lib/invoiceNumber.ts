import { supabaseClient } from "@/lib/supabaseClient";

/**
 * Invoice and quote numbers carry the issue year.
 * From 2027 they count up from 000001 each year, invoices and quotes separately: INV-27-000001, QUO-27-000001.
 * The next number comes from the database (next_document_number), so two people creating one at the same
 * moment never get the same number. 2026 documents keep six digits from the clock: INV-26-123456.
 */
export async function documentNumber(prefix: string, issueDate?: string | null) {
  const year = Number(
    issueDate && /^\d{4}/.test(issueDate) ? issueDate.slice(0, 4) : new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric" }).format(new Date()),
  );
  if (year >= 2027) {
    const { data, error } = await supabaseClient.rpc("next_document_number", { p_prefix: prefix, p_year: year });
    if (error || typeof data !== "string") throw new Error(error?.message || "Couldn't get the next number.");
    return data;
  }
  return `${prefix}-${String(year).slice(2)}-${Date.now().toString().slice(-6)}`;
}
