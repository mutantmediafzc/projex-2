import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * A person can belong to several companies: contacts.company_id is their main company and
 * contact_companies lists the others (supabase/migrations/contact-companies.sql).
 */

/** PostgREST `or` filter for "everyone at this company": main company or linked to it. */
export async function companyContactsFilter(client: SupabaseClient, companyId: string) {
  const { data } = await client.from("contact_companies").select("contact_id").eq("company_id", companyId);
  const ids = ((data ?? []) as { contact_id: string }[]).map((row) => row.contact_id);
  return ids.length ? `company_id.eq.${companyId},id.in.(${ids.join(",")})` : `company_id.eq.${companyId}`;
}

/** Other companies per contact: contact id -> company ids. */
export async function linkedCompaniesByContact(client: SupabaseClient, contactIds?: string[]) {
  let query = client.from("contact_companies").select("contact_id, company_id");
  if (contactIds) {
    if (!contactIds.length) return new Map<string, string[]>();
    query = query.in("contact_id", contactIds);
  }
  const { data } = await query;
  const map = new Map<string, string[]>();
  for (const row of (data ?? []) as { contact_id: string; company_id: string }[]) {
    map.set(row.contact_id, [...(map.get(row.contact_id) ?? []), row.company_id]);
  }
  return map;
}

/** Saves a contact's other companies (everything except the main one). */
export async function saveLinkedCompanies(client: SupabaseClient, contactId: string, mainCompanyId: string, companyIds: string[]) {
  const others = [...new Set(companyIds)].filter((id) => id && id !== mainCompanyId);
  const { error: removeError } = await client.from("contact_companies").delete().eq("contact_id", contactId);
  if (removeError) return removeError;
  if (!others.length) return null;
  const { error } = await client.from("contact_companies").insert(others.map((company_id) => ({ contact_id: contactId, company_id })));
  return error;
}
