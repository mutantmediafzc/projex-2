import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { findPortal } from "@/lib/portal";
import { syncCompany, syncContact } from "@/lib/brevoSync";
import { COMPANY_FIELDS, PERSON_FIELDS, PORTAL_ROLES, SHARED_WITH_PEOPLE, type PortalCompanyProfile, type PortalPersonProfile, type PortalRole } from "@/lib/portalCompany";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const clean = (v: unknown) => (typeof v === "string" ? v.trim() || null : null);

async function people(companyId: string): Promise<PortalPersonProfile[]> {
  const base = "id, first_name, last_name, job_title, email, phone, mobile, country, is_primary";
  // avatar_url and portal_roles arrive with the contacts-portal migration; until then people load without them.
  const full = await supabaseAdmin.from("contacts").select(`${base}, avatar_url, portal_roles`).eq("company_id", companyId).order("is_primary", { ascending: false }).order("first_name");
  if (!full.error) return ((full.data ?? []) as PortalPersonProfile[]).map((p) => ({ ...p, portal_roles: p.portal_roles ?? [] }));
  const without = await supabaseAdmin.from("contacts").select(base).eq("company_id", companyId).order("is_primary", { ascending: false }).order("first_name");
  return ((without.data ?? []) as Omit<PortalPersonProfile, "avatar_url" | "portal_roles">[]).map((p) => ({ ...p, avatar_url: null, portal_roles: p.is_primary ? ["main"] : [] }));
}

/** Public: the client's company profile and its people. */
export async function GET(_request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { company, error, status } = await findPortal(token);
  if (!company) return NextResponse.json({ error }, { status });
  const { data } = await supabaseAdmin.from("companies").select(`id, logo_url, ${COMPANY_FIELDS.join(", ")}`).eq("id", company.id).maybeSingle();
  if (!data) return NextResponse.json({ error: "This company isn't available." }, { status: 404 });
  return NextResponse.json({ company: data as unknown as PortalCompanyProfile, people: await people(company.id) });
}

/**
 * Public: save the client's changes.
 *   { company: {...fields} }       updates the company, then sends it (and its people, if the name, industry or country changed) to Brevo
 *   { person: { id?, ...fields } } updates one of the company's people, or adds a new one, then sends them to Brevo
 */
export async function PATCH(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { company, error, status } = await findPortal(token);
  if (!company) return NextResponse.json({ error }, { status });
  const body = (await request.json().catch(() => ({}))) as { company?: Record<string, unknown>; person?: Record<string, unknown> };

  if (body.company) {
    const changes: Record<string, string | null> = {};
    for (const key of COMPANY_FIELDS) if (key in body.company) changes[key] = clean(body.company[key]);
    if ("name" in changes && !changes.name) return NextResponse.json({ error: "The company name can't be empty." }, { status: 400 });
    if (!Object.keys(changes).length) return NextResponse.json({ error: "Nothing to save." }, { status: 400 });
    const { error: saveError } = await supabaseAdmin.from("companies").update({ ...changes, updated_at: new Date().toISOString() }).eq("id", company.id);
    if (saveError) return NextResponse.json({ error: "Couldn't save the company details." }, { status: 500 });
    const brevo = await syncCompany(company.id, { withContacts: Object.keys(changes).some((k) => SHARED_WITH_PEOPLE.includes(k)) }).catch(() => null);
    return NextResponse.json({ ok: true, brevo: Boolean(brevo && (brevo as { ok?: boolean }).ok !== false) });
  }

  if (body.person) {
    const fields: Record<string, string | null> = {};
    for (const key of PERSON_FIELDS) if (key in body.person) fields[key] = clean(body.person[key]);
    // Ticks: main contact, finance, staff. Main contact is also the company's primary contact in Cream.
    const roles = Array.isArray(body.person.roles) ? (body.person.roles as unknown[]).filter((r): r is PortalRole => PORTAL_ROLES.some((x) => x.key === r)) : null;
    const id = typeof body.person.id === "string" ? body.person.id : null;
    let personId = id;
    if (id) {
      const { data: own } = await supabaseAdmin.from("contacts").select("id").eq("id", id).eq("company_id", company.id).maybeSingle();
      if (!own) return NextResponse.json({ error: "This person isn't part of your company." }, { status: 404 });
      if (("first_name" in fields && !fields.first_name) || ("last_name" in fields && !fields.last_name)) return NextResponse.json({ error: "First and last name are needed." }, { status: 400 });
      const { error: saveError } = await supabaseAdmin.from("contacts").update({ ...fields, updated_at: new Date().toISOString() }).eq("id", id);
      if (saveError) return NextResponse.json({ error: "Couldn't save this person." }, { status: 500 });
    } else {
      if (!fields.first_name || !fields.last_name) return NextResponse.json({ error: "First and last name are needed." }, { status: 400 });
      const { data: created, error: saveError } = await supabaseAdmin.from("contacts").insert({ ...fields, company_id: company.id, is_primary: false }).select("id").single();
      if (saveError || !created) return NextResponse.json({ error: "Couldn't add this person." }, { status: 500 });
      personId = created.id as string;
    }
    if (roles) {
      const { error: roleError } = await supabaseAdmin.from("contacts").update({ portal_roles: roles, is_primary: roles.includes("main") }).eq("id", personId!);
      if (roleError) {
        // Without the portal_roles column, at least keep the main contact.
        await supabaseAdmin.from("contacts").update({ is_primary: roles.includes("main") }).eq("id", personId!);
      }
    }
    await syncContact(personId!).catch(() => null);
    return NextResponse.json({ ok: true, id: personId, people: await people(company.id) });
  }

  return NextResponse.json({ error: "Nothing to save." }, { status: 400 });
}
