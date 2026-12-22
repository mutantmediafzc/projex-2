import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/notify";
import { getNotificationSetting, onlyActive } from "@/lib/notificationSettingsServer";
import { formatMoney } from "@/lib/money";

/** Server-only: quote and invoice notifications (Settings > Notification settings > Quotes & invoices). */

export type InvoiceRow = {
  id: string;
  invoice_number: string;
  invoice_type: "quote" | "invoice";
  status: string;
  client_name: string;
  project_id: string | null;
  issue_date: string | null;
  due_date: string | null;
  total: number;
  currency: string | null;
  created_by: string | null;
  source_quote_id: string | null;
};

export const INVOICE_SELECT = "id, invoice_number, invoice_type, status, client_name, project_id, issue_date, due_date, total, currency, created_by, source_quote_id";

/** Account managers on the client's team (Team Management), found through the project's company or the client name. */
export async function accountManagerIds(invoice: Pick<InvoiceRow, "project_id" | "client_name">) {
  let companyId: string | null = null;
  if (invoice.project_id) {
    const { data } = await supabaseAdmin.from("projects").select("company_id").eq("id", invoice.project_id).maybeSingle();
    companyId = (data?.company_id as string | null) ?? null;
  }
  if (!companyId && invoice.client_name) {
    // Invoices carry the company's legal name (older ones its name).
    const billed = invoice.client_name.trim();
    const { data: byLegal } = await supabaseAdmin.from("companies").select("id").ilike("legal_name", billed).limit(1);
    const { data } = byLegal?.length ? { data: byLegal } : await supabaseAdmin.from("companies").select("id").ilike("name", billed).limit(1);
    companyId = (data?.[0]?.id as string | undefined) ?? null;
  }
  if (!companyId) return [];
  const { data: teams } = await supabaseAdmin.from("social_projects").select("account_manager_ids").eq("company_id", companyId);
  return (teams ?? []).flatMap((team) => (team.account_manager_ids as string[] | null) ?? []);
}

/** Everyone a notification setting picks for this invoice: chosen audiences plus specific people, active staff only. */
async function recipientsFor(key: string, invoice: InvoiceRow) {
  const setting = await getNotificationSetting(key);
  if (!setting.enabled) return [];
  const ids: string[] = [...setting.user_ids];
  if (setting.audiences.includes("account_manager")) ids.push(...(await accountManagerIds(invoice)));
  if (setting.audiences.includes("quote_creator") && invoice.source_quote_id) {
    const { data: quote } = await supabaseAdmin.from("invoices").select("created_by").eq("id", invoice.source_quote_id).maybeSingle();
    if (quote?.created_by) ids.push(quote.created_by as string);
  }
  return onlyActive(ids);
}

function money(invoice: InvoiceRow) {
  return formatMoney(invoice.total, invoice.currency || "AED");
}

/** "New quotation" or "Invoice created", once per record. */
export async function notifyCreated(invoice: InvoiceRow & { created_notified_at?: string | null }, createdById: string | null) {
  const { data: creator } = createdById
    ? await supabaseAdmin.from("users").select("full_name").eq("id", createdById).maybeSingle()
    : { data: null };
  const createdByName = (creator?.full_name as string | null) ?? null;

  if (invoice.invoice_type === "quote") {
    const ids = await recipientsFor("quote.created", invoice);
    return notifyUsers(ids, {
      name: "New quotation",
      content: `${createdByName ?? "Someone"} created quotation ${invoice.invoice_number} for ${invoice.client_name} (${money(invoice)}).`,
      source: "invoice",
      link: `/financials/quotations?quote=${invoice.id}`,
      createdByName,
    }, { exclude: createdById });
  }

  const ids = await recipientsFor("invoice.created", invoice);
  const from = invoice.source_quote_id ? " from a quotation" : "";
  return notifyUsers(ids, {
    name: "Invoice created",
    content: `${createdByName ?? "Someone"} created invoice ${invoice.invoice_number}${from} for ${invoice.client_name} (${money(invoice)}).`,
    source: "invoice",
    link: `/financials/invoices?invoice=${invoice.id}`,
    createdByName,
  }, { exclude: createdById });
}

/** Has this person already had this notification for this invoice today? (the daily run can be retried) */
async function alreadySentToday(name: string, link: string, today: string) {
  const { count } = await supabaseAdmin
    .from("tasks")
    .select("id", { count: "exact", head: true })
    .eq("source", "invoice")
    .eq("name", name)
    .eq("link", link)
    .eq("activity_date", today);
  return (count ?? 0) > 0;
}

/**
 * Morning run, step 1: invoices are Active until their due date (or invoice date when there is none),
 * then Overdue. Moving the due date later puts them back to Active. Unpaid is no longer used.
 */
export async function syncOverdueStatuses(today: string) {
  const { data: rows } = await supabaseAdmin
    .from("invoices")
    .select("id, status, total, due_date, issue_date, paid_date")
    .eq("invoice_type", "invoice")
    .in("status", ["active", "sent", "unpaid", "partially_paid", "overdue"]);
  const invoices = rows ?? [];
  if (!invoices.length) return { overdue: 0, active: 0 };

  const paid = new Map<string, number>();
  const lastPayment = new Map<string, string>();
  const ids = invoices.map((invoice) => invoice.id as string);
  for (let index = 0; index < ids.length; index += 200) {
    const { data: payments } = await supabaseAdmin.from("invoice_payments").select("invoice_id, amount, payment_date").in("invoice_id", ids.slice(index, index + 200));
    (payments ?? []).forEach((payment) => {
      const id = payment.invoice_id as string;
      paid.set(id, (paid.get(id) ?? 0) + (Number(payment.amount) || 0));
      const date = (payment.payment_date as string | null) ?? "";
      if (date > (lastPayment.get(id) ?? "")) lastPayment.set(id, date);
    });
  }

  const changes = new Map<string, string[]>();
  for (const invoice of invoices) {
    const status = invoice.status === "unpaid" ? "active" : (invoice.status as string);
    const paidSoFar = paid.get(invoice.id as string) ?? 0;
    const balance = Number(invoice.total) - paidSoFar;
    const date = ((invoice.due_date as string | null) || (invoice.issue_date as string | null) || "").slice(0, 10);
    const due = balance > 0.01 && Boolean(date) && date <= today;
    let next = status;
    if (paidSoFar > 0 && balance <= 0.01) {
      // Payments cover the total: Paid, dated by the last payment.
      await supabaseAdmin.from("invoices").update({ status: "paid", paid_date: (invoice.paid_date as string | null) || lastPayment.get(invoice.id as string) || today, updated_at: new Date().toISOString() }).eq("id", invoice.id);
      continue;
    }
    if (due && status !== "overdue") next = "overdue";
    if (!due && status === "overdue") next = paidSoFar > 0.01 ? "partially_paid" : "active";
    if (next !== invoice.status) changes.set(next, [...(changes.get(next) ?? []), invoice.id as string]);
  }
  for (const [status, changedIds] of changes) {
    await supabaseAdmin.from("invoices").update({ status, updated_at: new Date().toISOString() }).in("id", changedIds);
  }
  return { overdue: changes.get("overdue")?.length ?? 0, active: changes.get("active")?.length ?? 0 };
}

/** Morning run, step 2: invoices due today, and invoices to send tomorrow. */
export async function sendDailyInvoiceReminders(today: string, tomorrow: string) {
  const { data: rows } = await supabaseAdmin
    .from("invoices")
    .select(INVOICE_SELECT)
    .eq("invoice_type", "invoice")
    .not("status", "in", "(paid,cancelled)")
    .or(`due_date.in.(${today},${tomorrow}),and(due_date.is.null,issue_date.in.(${today},${tomorrow}))`);
  const invoices = (rows ?? []) as InvoiceRow[];
  if (!invoices.length) return { dueToday: 0, sendTomorrow: 0 };

  const ids = invoices.map((invoice) => invoice.id);
  const [{ data: deletions }, { data: payments }] = await Promise.all([
    supabaseAdmin.from("invoice_deletions").select("invoice_id").in("invoice_id", ids),
    supabaseAdmin.from("invoice_payments").select("invoice_id, amount").in("invoice_id", ids),
  ]);
  const deleted = new Set((deletions ?? []).map((row) => row.invoice_id as string));
  const paid = new Map<string, number>();
  (payments ?? []).forEach((payment) => paid.set(payment.invoice_id as string, (paid.get(payment.invoice_id as string) ?? 0) + (Number(payment.amount) || 0)));

  let dueToday = 0;
  let sendTomorrow = 0;
  for (const invoice of invoices) {
    if (deleted.has(invoice.id)) continue;
    const date = (invoice.due_date || invoice.issue_date || "").slice(0, 10);
    const balance = invoice.total - (paid.get(invoice.id) ?? 0);
    const link = `/financials/invoices?invoice=${invoice.id}`;

    if (date === today && invoice.status !== "draft" && balance > 0.01) {
      if (await alreadySentToday("Invoice due today", link, today)) continue;
      const recipients = await recipientsFor("invoice.due_today", invoice);
      dueToday += await notifyUsers(recipients, {
        name: "Invoice due today",
        content: `${invoice.invoice_number} for ${invoice.client_name} is due today: ${formatMoney(balance, invoice.currency || "AED")} outstanding.`,
        source: "invoice",
        link,
        createdByName: "Cream",
        priority: "high",
      });
    }

    if (date === tomorrow && ["draft", "active"].includes(invoice.status)) {
      if (await alreadySentToday("Send invoice tomorrow", link, today)) continue;
      const recipients = await recipientsFor("invoice.send_reminder", invoice);
      sendTomorrow += await notifyUsers(recipients, {
        name: "Send invoice tomorrow",
        content: `${invoice.invoice_number} for ${invoice.client_name} (${money(invoice)}) is dated tomorrow and has not been sent yet.`,
        source: "invoice",
        link,
        createdByName: "Cream",
      });
    }
  }
  return { dueToday, sendTomorrow };
}
