import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { companyContactsFilter } from "@/lib/contactCompanies";
import { findShareLink } from "@/lib/shareCalendar";

/** Public: the names of the client's people, for "who's approving" on the calendar link and in the portal. Names only. */
export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { link, error, status } = await findShareLink(token);
  if (!link) return NextResponse.json({ error }, { status });
  const { data: calendar } = await supabaseAdmin.from("social_projects").select("company_id").eq("id", link.project_id).maybeSingle();
  if (!calendar?.company_id) return NextResponse.json({ people: [] });
  const { data } = await supabaseAdmin.from("contacts").select("first_name, last_name, is_primary").or(await companyContactsFilter(supabaseAdmin, calendar.company_id)).order("is_primary", { ascending: false }).order("first_name");
  const people = ((data ?? []) as { first_name: string | null; last_name: string | null }[]).map((p) => [p.first_name, p.last_name].filter(Boolean).join(" ").trim()).filter(Boolean);
  return NextResponse.json({ people: [...new Set(people)] });
}
