import { NextResponse, type NextRequest } from "next/server";
import { callerWithRole } from "@/lib/userRoleAccess";
import { syncCompany, syncContact } from "@/lib/brevoSync";

export const maxDuration = 60;

/** POST { companyId, withContacts? } or { contactId }: sends that record to Brevo. */
export async function POST(request: NextRequest) {
  const caller = await callerWithRole(request);
  if (!caller) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { companyId?: string; contactId?: string; withContacts?: boolean };
  if (typeof body.contactId === "string" && body.contactId) {
    return NextResponse.json(await syncContact(body.contactId));
  }
  if (typeof body.companyId === "string" && body.companyId) {
    return NextResponse.json(await syncCompany(body.companyId, { withContacts: Boolean(body.withContacts) }));
  }
  return NextResponse.json({ error: "Nothing to sync." }, { status: 400 });
}
