import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { DOCUMENT_LIST_FIELDS, type DocType } from "@/lib/documents";

const DOC_TYPES: DocType[] = ["sow", "moa", "completion"];

function isSignature(value: unknown): value is string {
  return typeof value === "string" && /^data:image\/(png|jpeg);base64,/.test(value) && value.length < 700_000;
}

function htmlIsEmpty(html: string) {
  return !html.includes("<table") && !html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
}

/** Signed-in: create (generate) a document. Every field is required, and the Mutant Media signatory must have a signature. */
export async function POST(request: NextRequest) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const { data: auth } = await supabaseAdmin.auth.getUser(token);
  const user = auth?.user;
  if (!user) return NextResponse.json({ error: "Sign in again." }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const companyId = typeof body.companyId === "string" ? body.companyId : "";
  const projectId = typeof body.projectId === "string" ? body.projectId : "";
  const docType = DOC_TYPES.includes(body.docType) ? (body.docType as DocType) : null;
  const content = typeof body.content === "string" ? body.content : "";
  const clientContactId = typeof body.clientContactId === "string" ? body.clientContactId : "";
  const mutantSignatoryId = typeof body.mutantSignatoryId === "string" ? body.mutantSignatoryId : "";
  const isDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const contractStart = isDate(body.contractStart) ? body.contractStart : null;
  const contractEnd = isDate(body.contractEnd) ? body.contractEnd : null;
  const documentDate = isDate(body.documentDate) ? body.documentDate : null;

  if (!companyId || !projectId || !docType || htmlIsEmpty(content) || !clientContactId || !mutantSignatoryId) {
    return NextResponse.json({ error: "Fill in every field: type, project, content and both signatories." }, { status: 400 });
  }
  if (docType !== "completion" && (!contractStart || !contractEnd)) return NextResponse.json({ error: "Add the contract start and end dates." }, { status: 400 });
  if (docType !== "completion" && contractStart && contractEnd && contractEnd < contractStart) return NextResponse.json({ error: "The contract end date is before the start date." }, { status: 400 });
  if (docType === "completion" && !documentDate) return NextResponse.json({ error: "Add the date of the agreement." }, { status: 400 });

  const [projectRes, contactRes, signatoryRes, meRes] = await Promise.all([
    supabaseAdmin.from("projects").select("id, company_id").eq("id", projectId).maybeSingle(),
    supabaseAdmin.from("contacts").select("id, company_id, first_name, last_name, job_title, email").eq("id", clientContactId).maybeSingle(),
    supabaseAdmin.from("users").select("id, full_name, email, role, is_active, job_title, designation, signature").eq("id", mutantSignatoryId).maybeSingle(),
    supabaseAdmin.from("users").select("full_name").eq("id", user.id).maybeSingle(),
  ]);
  if (!projectRes.data || projectRes.data.company_id !== companyId) return NextResponse.json({ error: "Choose a project of this company." }, { status: 400 });
  if (!contactRes.data || contactRes.data.company_id !== companyId) return NextResponse.json({ error: "Choose a client signatory from this company's people." }, { status: 400 });
  const signatory = signatoryRes.data;
  if (!signatory || signatory.role !== "admin" || signatory.is_active === false) return NextResponse.json({ error: "Choose an active admin as the Mutant Media signatory." }, { status: 400 });

  // First time: save the signature to the signatory's profile so it is reused next time.
  let signature = signatory.signature as string | null;
  if (!signature) {
    if (!isSignature(body.mutantSignature)) {
      return NextResponse.json({ error: `${signatory.full_name || "The signatory"} has no saved signature yet. Draw or upload one first.` }, { status: 400 });
    }
    signature = body.mutantSignature;
    const { error: saveError } = await supabaseAdmin.from("users").update({ signature }).eq("id", signatory.id);
    if (saveError) return NextResponse.json({ error: `Could not save the signature: ${saveError.message}` }, { status: 500 });
  }

  const contact = contactRes.data;
  const { data, error } = await supabaseAdmin
    .from("company_documents")
    .insert({
      company_id: companyId,
      project_id: projectId,
      doc_type: docType,
      content,
      contract_start: docType === "completion" ? null : contractStart,
      contract_end: docType === "completion" ? null : contractEnd,
      document_date: docType === "completion" ? documentDate : null,
      status: "new",
      client_contact_id: contact.id,
      client_signatory_name: [contact.first_name, contact.last_name].filter(Boolean).join(" ") || "Client",
      client_signatory_title: contact.job_title ?? null,
      client_signatory_email: contact.email ?? null,
      mutant_signatory_id: signatory.id,
      mutant_signatory_name: signatory.full_name || signatory.email || "Mutant Media",
      mutant_signatory_title: (signatory.job_title as string | null) || (signatory.designation as string | null) || null,
      mutant_signature: signature,
      requested_by_id: user.id,
      requested_by_name: (meRes.data?.full_name as string | null) || user.email || null,
    })
    .select(DOCUMENT_LIST_FIELDS)
    .single();
  if (error || !data) return NextResponse.json({ error: error?.message ?? "Could not create the document." }, { status: 500 });
  return NextResponse.json({ document: data });
}
