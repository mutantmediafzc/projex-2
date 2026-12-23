import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { MUTANT_CRM_LIST_ID, industryListId } from "@/lib/brevoLists";
import { parsePhone } from "@/lib/phone";

/**
 * Server-only: pushes Cream companies and people to Brevo.
 * Company → Brevo Companies. Person → Brevo contact (Trade Professional) linked to that company,
 * added to the Mutant CRM list plus the list for the company's industry.
 */

const API = "https://api.brevo.com/v3";
const TRADE_PROFESSIONAL = "Trade Professional";
const COUNTRY_ALIASES: Record<string, string> = { "Papua New Guinea": "Papa New Guinea", "Vatican City State": "Vatican City" };

type BrevoResult = { status: number; body: string; json: unknown };

async function brevo(method: string, path: string, body?: unknown, logEmail = "", logListId: number | null = null): Promise<BrevoResult> {
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) throw new Error("BREVO_API_KEY is not configured.");
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Accept: "application/json", "api-key": apiKey },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const text = await response.text().catch(() => "");
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (method !== "GET") {
    await supabaseAdmin
      .from("brevo_api_logs")
      .insert({
        endpoint: `${API}${path}`,
        method,
        email: logEmail || null,
        list_id: logListId,
        status_code: response.status,
        success: response.ok,
        response_body: text || null,
        error_message: response.ok ? null : text || `HTTP ${response.status}`,
      })
      .then(({ error }) => error && console.error("Unable to save Brevo API log", error));
  }
  return { status: response.status, body: text, json };
}

function errorText(result: BrevoResult) {
  const message = (result.json as { message?: string } | null)?.message;
  return `Brevo ${result.status}: ${message || result.body || "request failed"}`;
}

type Enumeration = { value: number; label: string };
let attributeCache: { at: number; country: Map<string, number>; type: number | null } | null = null;

/** COUNTRY and TYPE are Brevo category attributes: they take the option's number, read from the account. */
async function categoryValues() {
  if (attributeCache && Date.now() - attributeCache.at < 60 * 60 * 1000) return attributeCache;
  const result = await brevo("GET", "/contacts/attributes");
  if (result.status !== 200) throw new Error(errorText(result));
  const attributes = ((result.json as { attributes?: { name: string; enumeration?: Enumeration[] }[] })?.attributes ?? []);
  const country = new Map<string, number>();
  for (const option of attributes.find((attribute) => attribute.name === "COUNTRY")?.enumeration ?? []) {
    country.set(option.label.trim().toLowerCase(), option.value);
  }
  const type = attributes.find((attribute) => attribute.name === "TYPE")?.enumeration?.find((option) => option.label.trim() === TRADE_PROFESSIONAL)?.value ?? null;
  attributeCache = { at: Date.now(), country, type };
  return attributeCache;
}

function countryValue(map: Map<string, number>, name: string | null | undefined) {
  if (!name) return null;
  const candidates = [name, COUNTRY_ALIASES[name] ?? "", name.replace(/s$/, ""), name.replace(/ State$/, "")];
  for (const candidate of candidates) {
    const value = candidate ? map.get(candidate.trim().toLowerCase()) : undefined;
    if (value !== undefined) return value;
  }
  return null;
}

function domainOf(website: string | null | undefined) {
  if (!website?.trim()) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(website.trim()) ? website.trim() : `https://${website.trim()}`);
    return url.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

type CompanyRow = {
  id: string;
  name: string;
  website: string | null;
  phone: string | null;
  industry: string | null;
  country: string | null;
  social_linkedin: string | null;
  brevo_company_id: string | null;
};

const COMPANY_SELECT = "id, name, website, phone, industry, country, social_linkedin, brevo_company_id";

async function markCompany(id: string, fields: Record<string, unknown>) {
  await supabaseAdmin.from("companies").update(fields).eq("id", id);
}

function isDomainTaken(result: BrevoResult) {
  return result.status === 409 && /domain/i.test(result.body);
}

/** The Brevo company that already holds this domain (Brevo allows one company per domain). */
async function companyByDomain(domain: string) {
  const result = await brevo("GET", `/companies?filters=${encodeURIComponent(JSON.stringify({ "attributes.domain": domain }))}&limit=1`);
  const items = (result.json as { items?: { id?: string }[] } | null)?.items ?? [];
  return items[0]?.id ? String(items[0].id) : null;
}

async function pushCompany(company: CompanyRow): Promise<string> {
  const domain = domainOf(company.website);
  const attributes: Record<string, unknown> = {
    industry: company.industry ?? "",
    website: company.website ?? "",
    linkedin: company.social_linkedin ?? "",
  };
  const withDomain = domain ? { ...attributes, domain } : attributes;

  const update = async (id: string) => {
    let result = await brevo("PATCH", `/companies/${id}`, { name: company.name, attributes: withDomain });
    // Re-sending a domain Brevo already has on file can come back as "taken"; the rest still needs saving.
    if (isDomainTaken(result)) result = await brevo("PATCH", `/companies/${id}`, { name: company.name, attributes });
    return result;
  };

  if (company.brevo_company_id) {
    const updated = await update(company.brevo_company_id);
    if (updated.status < 300) return company.brevo_company_id;
    if (updated.status !== 404) throw new Error(errorText(updated));
  }
  const created = await brevo("POST", "/companies", { name: company.name, attributes: withDomain });
  const id = (created.json as { id?: string } | null)?.id;
  if (created.status < 300 && id) return String(id);
  if (domain && isDomainTaken(created)) {
    // The company is already in Brevo under this domain: use that one rather than making a copy.
    const existing = await companyByDomain(domain);
    if (existing) {
      const updated = await update(existing);
      if (updated.status >= 300) throw new Error(errorText(updated));
      return existing;
    }
  }
  throw new Error(errorText(created));
}

/** Creates or updates the company in Brevo; with withContacts, re-syncs its people (their industry list and company name follow the company). */
export async function syncCompany(companyId: string, options: { withContacts?: boolean } = {}) {
  const { data } = await supabaseAdmin.from("companies").select(COMPANY_SELECT).eq("id", companyId).maybeSingle();
  const company = data as CompanyRow | null;
  if (!company) return { ok: false, error: "Company not found." };
  try {
    const brevoId = await pushCompany(company);
    await markCompany(company.id, { brevo_company_id: brevoId, brevo_synced_at: new Date().toISOString(), brevo_sync_error: null });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await markCompany(company.id, { brevo_sync_error: message });
    return { ok: false, error: message };
  }
  if (options.withContacts) {
    const { data: people } = await supabaseAdmin.from("contacts").select("id").eq("company_id", company.id).not("email", "is", null);
    for (const person of people ?? []) await syncContact(person.id as string);
  }
  return { ok: true };
}

type ContactRow = {
  id: string;
  company_id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  mobile: string | null;
  job_title: string | null;
  country: string | null;
  brevo_contact_id: number | null;
  brevo_company_id: string | null;
  brevo_list_id: number | null;
};

async function markContact(id: string, fields: Record<string, unknown>) {
  await supabaseAdmin.from("contacts").update(fields).eq("id", id);
}

function isDuplicatePhone(result: BrevoResult) {
  return result.status === 400 && /SMS|WHATSAPP|phone/i.test(result.body) && /duplicate|already/i.test(result.body);
}

/** Creates or updates the person in Brevo, keeps their lists in step with the company's industry and links them to the company. */
export async function syncContact(contactId: string) {
  const { data } = await supabaseAdmin
    .from("contacts")
    .select("id, company_id, first_name, last_name, email, mobile, job_title, country, brevo_contact_id, brevo_company_id, brevo_list_id")
    .eq("id", contactId)
    .maybeSingle();
  const contact = data as ContactRow | null;
  if (!contact) return { ok: false, error: "Person not found." };
  const email = contact.email?.trim().toLowerCase();
  if (!email) {
    await markContact(contact.id, { brevo_sync_error: "No email, so not sent to Brevo." });
    return { ok: false, error: "No email." };
  }

  try {
    const { data: companyData } = await supabaseAdmin.from("companies").select(COMPANY_SELECT).eq("id", contact.company_id).maybeSingle();
    const company = companyData as CompanyRow | null;
    let brevoCompanyId = company?.brevo_company_id ?? null;
    if (company && !brevoCompanyId) {
      brevoCompanyId = await pushCompany(company);
      await markCompany(company.id, { brevo_company_id: brevoCompanyId, brevo_synced_at: new Date().toISOString(), brevo_sync_error: null });
    }

    const values = await categoryValues();
    const country = contact.country || company?.country || null;
    const phone = parsePhone(contact.mobile, country);
    const attributes: Record<string, unknown> = {
      FIRSTNAME: contact.first_name?.trim() ?? "",
      LASTNAME: contact.last_name?.trim() ?? "",
      COMPANY: company?.name ?? "",
      JOB_TITLE: contact.job_title?.trim() ?? "",
      INDUSTRY: company?.industry ?? "",
    };
    const countryId = countryValue(values.country, country);
    if (countryId !== null) attributes.COUNTRY = countryId;
    if (values.type !== null) attributes.TYPE = values.type;
    if (phone) {
      attributes.SMS = phone.e164;
      attributes.WHATSAPP = phone.e164;
    }

    const listId = industryListId(company?.industry);
    const listIds = [MUTANT_CRM_LIST_ID, ...(listId ? [listId] : [])];
    const unlinkListIds = contact.brevo_list_id && contact.brevo_list_id !== listId && contact.brevo_list_id !== MUTANT_CRM_LIST_ID ? [contact.brevo_list_id] : [];
    let warning: string | null = null;

    const send = async (attrs: Record<string, unknown>): Promise<{ result: BrevoResult; id: number | null }> => {
      if (contact.brevo_contact_id) {
        const result = await brevo(
          "PUT",
          `/contacts/${contact.brevo_contact_id}?identifierType=contact_id`,
          { attributes: { ...attrs, EMAIL: email }, listIds, unlinkListIds },
          email,
          listId,
        );
        if (result.status !== 404) return { result, id: contact.brevo_contact_id };
      }
      const result = await brevo("POST", "/contacts", { email, attributes: attrs, listIds, updateEnabled: true }, email, listId);
      let id = (result.json as { id?: number } | null)?.id ?? null;
      if (result.status === 204 || (result.status < 300 && !id)) {
        const found = await brevo("GET", `/contacts/${encodeURIComponent(email)}`);
        id = (found.json as { id?: number } | null)?.id ?? null;
      }
      if (result.status < 300 && id && unlinkListIds.length) {
        await brevo("PUT", `/contacts/${id}?identifierType=contact_id`, { unlinkListIds }, email, listId);
      }
      return { result, id };
    };

    let { result, id } = await send(attributes);
    if (isDuplicatePhone(result)) {
      // Another Brevo contact already holds this mobile: save the person without it rather than not at all.
      const withoutPhone = { ...attributes };
      delete withoutPhone.SMS;
      delete withoutPhone.WHATSAPP;
      ({ result, id } = await send(withoutPhone));
      warning = "Mobile not saved in Brevo: another Brevo contact already has it.";
    }
    if (result.status >= 300 || !id) throw new Error(errorText(result));

    if (brevoCompanyId) {
      if (contact.brevo_company_id && contact.brevo_company_id !== brevoCompanyId) {
        await brevo("PATCH", `/companies/link-unlink/${contact.brevo_company_id}`, { unlinkContactIds: [id] }, email);
      }
      const linked = await brevo("PATCH", `/companies/link-unlink/${brevoCompanyId}`, { linkContactIds: [id] }, email);
      if (linked.status >= 300) warning = [warning, `Not linked to the company in Brevo (${errorText(linked)}).`].filter(Boolean).join(" ");
    }
    if (!phone && contact.mobile) warning = [warning, "Mobile number could not be read, so it was not sent."].filter(Boolean).join(" ");

    await markContact(contact.id, {
      brevo_contact_id: id,
      brevo_company_id: brevoCompanyId,
      brevo_list_id: listId,
      brevo_synced_at: new Date().toISOString(),
      brevo_sync_error: warning,
    });
    return { ok: true, warning };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await markContact(contact.id, { brevo_sync_error: message });
    return { ok: false, error: message };
  }
}
