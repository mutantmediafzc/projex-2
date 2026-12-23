import { supabaseClient } from "@/lib/supabaseClient";

/** Sends a company or person to Brevo in the background. Never blocks or fails a save in Cream. */
export async function syncToBrevo(target: { companyId?: string; contactId?: string; withContacts?: boolean }) {
  try {
    const { data } = await supabaseClient.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return;
    await fetch("/api/brevo/sync", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(target),
    });
  } catch {
    // The record is saved in Cream either way; the error is kept on the record by the server when it gets that far.
  }
}
