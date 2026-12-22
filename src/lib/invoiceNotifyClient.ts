import { supabaseClient } from "@/lib/supabaseClient";

/** Tell the team a quote or invoice was just created (Settings > Notification settings > Quotes & invoices). Never blocks saving. */
export async function notifyInvoiceCreated(invoiceId: string | null | undefined) {
  if (!invoiceId) return;
  try {
    const { data } = await supabaseClient.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return;
    await fetch("/api/financials/notify-created", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ invoiceId }),
    });
  } catch {
    // A missed notification must not stop the invoice being saved.
  }
}
