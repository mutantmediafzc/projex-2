import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { DOCUMENT_FULL_FIELDS, docReference, docTypeMeta } from "@/lib/documents";
import { notifyUsers } from "@/lib/notify";
import { getNotificationSetting } from "@/lib/notificationSettingsServer";

async function findDocument(token: string) {
  if (!/^[a-f0-9]{20,64}$/.test(token)) return null;
  const { data } = await supabaseAdmin.from("company_documents").select(`${DOCUMENT_FULL_FIELDS}, mutant_signatory_id, requested_by_id`).eq("token", token).maybeSingle();
  return data as Record<string, unknown> | null;
}

/** Public: the client opens their document by its link. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const doc = await findDocument(token);
  if (!doc) return NextResponse.json({ error: "This document link isn't valid." }, { status: 404 });
  const { requested_by_id: _requester, mutant_signatory_id: _signatory, client_contact_id: _contact, ...safe } = doc;
  void _requester;
  void _signatory;
  void _contact;
  const normalise = (value: unknown) => (Array.isArray(value) ? value[0] ?? null : value);
  return NextResponse.json({ document: { ...safe, project: normalise(safe.project), company: normalise(safe.company) } });
}

/** Public: the client signs. Notifies the person who requested the document and the Mutant Media signatory. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const doc = await findDocument(token);
  if (!doc) return NextResponse.json({ error: "This document link isn't valid." }, { status: 404 });
  if (doc.status === "signed") return NextResponse.json({ error: "This document is already signed." }, { status: 409 });

  const body = await request.json().catch(() => ({}));
  const signature = body.signature;
  if (typeof signature !== "string" || !/^data:image\/png;base64,/.test(signature) || signature.length > 700_000) {
    return NextResponse.json({ error: "Add your signature first." }, { status: 400 });
  }

  const signedAt = new Date().toISOString();
  const { error } = await supabaseAdmin
    .from("company_documents")
    .update({
      status: "signed",
      client_signature: signature,
      client_signed_at: signedAt,
      client_signed_ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
      updated_at: signedAt,
    })
    .eq("id", doc.id as string)
    .eq("status", "new");
  if (error) return NextResponse.json({ error: "Could not save your signature. Try again." }, { status: 500 });

  const company = (Array.isArray(doc.company) ? doc.company[0] : doc.company) as { name?: string } | null;
  const reference = docReference({ doc_type: doc.doc_type as "sow", doc_no: doc.doc_no as number, created_at: doc.created_at as string, ref_year: doc.ref_year as number | null, ref_no: doc.ref_no as number | null });
  // Who: Settings > Notification settings > Client signed a document (creator and signatory by default).
  const setting = await getNotificationSetting("document.signed");
  const recipients = setting.enabled
    ? [
        ...(setting.audiences.includes("creator") ? [doc.requested_by_id as string | null] : []),
        ...(setting.audiences.includes("signatory") ? [doc.mutant_signatory_id as string | null] : []),
        ...setting.user_ids,
      ]
    : [];
  await notifyUsers(recipients, {
    name: `${docTypeMeta(doc.doc_type as string).title} signed`,
    content: `${doc.client_signatory_name} (${company?.name ?? "the client"}) signed ${reference}, ${docTypeMeta(doc.doc_type as string).title}.`,
    source: "document",
    link: `/companies/${doc.company_id}?doc=${doc.id}`,
    createdByName: doc.client_signatory_name as string,
    priority: "high",
  });

  return NextResponse.json({ ok: true, signedAt });
}
