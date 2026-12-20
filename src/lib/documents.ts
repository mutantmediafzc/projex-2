/** Company documents: Scope of Work, Memorandum of Agreement, Project Completion Agreement. */

export type DocType = "sow" | "moa" | "completion" | "documentation";
export type DocStatus = "new" | "signed";

export type CompanyDocument = {
  id: string;
  doc_no: number;
  company_id: string;
  project_id: string | null;
  project_ids: string[];
  project_names: string[];
  doc_type: DocType;
  content: string;
  status: DocStatus;
  token: string;
  client_contact_id: string | null;
  client_signatory_name: string;
  client_signatory_title: string | null;
  client_signatory_email: string | null;
  mutant_signatory_id: string | null;
  mutant_signatory_name: string;
  mutant_signatory_title: string | null;
  mutant_signature: string;
  requested_by_id: string | null;
  requested_by_name: string | null;
  client_signature: string | null;
  client_signed_at: string | null;
  contract_start: string | null;
  contract_end: string | null;
  document_date: string | null;
  created_at: string;
  ref_year: number | null;
  ref_no: number | null;
  project?: { id: string; name: string } | null;
  company?: {
    id: string;
    name: string;
    legal_name: string | null;
    street_address: string | null;
    town: string | null;
    country: string | null;
    phone: string | null;
    website: string | null;
  } | null;
};

/** Everything except the signatures (kept out of list queries; they are large images). */
export const DOCUMENT_LIST_FIELDS =
  "id, doc_no, ref_year, ref_no, company_id, project_id, project_ids, project_names, doc_type, status, token, client_contact_id, client_signatory_name, client_signatory_title, client_signatory_email, mutant_signatory_id, mutant_signatory_name, mutant_signatory_title, requested_by_id, requested_by_name, client_signed_at, contract_start, contract_end, document_date, created_at, project:projects(id, name)";

export const DOCUMENT_FULL_FIELDS = `${DOCUMENT_LIST_FIELDS}, content, mutant_signature, client_signature, company:companies(id, name, legal_name, street_address, town, country, phone, website)`;

/** Mutant Media's details as a party to every document (same as the invoices). */
export const MUTANT_PARTY = {
  name: "Mutant Media FZC",
  address: "Office 303, O2 Tower, Business District 14, JVC, Dubai, UAE",
  phone: "+971 4 433 2156",
  website: "www.mutant.ae",
};

/** The client's address, phone and website lines, skipping anything not filled in on the company. */
export function clientPartyLines(company: CompanyDocument["company"]) {
  if (!company) return [] as string[];
  const address = [company.street_address, company.town, company.country].filter(Boolean).join(", ");
  const website = company.website?.replace(/^https?:\/\//i, "").replace(/\/$/, "") ?? "";
  return [address, company.phone ?? "", website].filter(Boolean);
}

export const DOC_TYPES: { key: DocType; label: string; short: string; title: string }[] = [
  { key: "sow", label: "Scope of Work (SOW)", short: "SOW", title: "Scope of Work" },
  { key: "moa", label: "Memorandum of Agreement (MOA)", short: "MOA", title: "Memorandum of Agreement" },
  { key: "completion", label: "Project Completion Agreement", short: "PCA", title: "Project Completion Agreement" },
  { key: "documentation", label: "Project Documentation", short: "PD", title: "Project Documentation" },
];

export function docTypeMeta(type: string) {
  return DOC_TYPES.find((item) => item.key === type) ?? DOC_TYPES[0];
}

/** "SOW-2026-0001": type, year, and a running number per type that restarts every year. */
export function docReference(
  doc: Pick<CompanyDocument, "doc_type" | "doc_no"> & { ref_year?: number | null; ref_no?: number | null; created_at?: string | null },
) {
  const year =
    doc.ref_year ??
    (doc.created_at ? new Date(doc.created_at).toLocaleString("en-GB", { timeZone: "Asia/Dubai", year: "numeric" }) : new Date().getFullYear());
  return `${docTypeMeta(doc.doc_type).short}-${year}-${String(doc.ref_no ?? doc.doc_no).padStart(4, "0")}`;
}

export const STATUS_LABEL: Record<DocStatus, string> = { new: "Awaiting signature", signed: "Signed" };
export const STATUS_PILL: Record<DocStatus, string> = {
  new: "bg-amber-50 text-amber-800 ring-amber-200",
  signed: "bg-green-50 text-green-700 ring-green-200",
};

/** "Website rebuild, SEO & GEO Setup" for the projects a document covers. */
export function projectNames(doc: Pick<CompanyDocument, "project_names" | "project">) {
  if (doc.project_names?.length) return doc.project_names.join(", ");
  return doc.project?.name ?? "";
}

/** SOW and MOA carry a contract period; the completion agreement and project documentation carry one date. */
export function hasContractPeriod(type: DocType) {
  return type === "sow" || type === "moa";
}

/** The date the document is dated (completion agreement and documentation: their chosen date; others: when created). */
export function documentDate(doc: Pick<CompanyDocument, "doc_type" | "document_date" | "created_at">) {
  return !hasContractPeriod(doc.doc_type) && doc.document_date ? doc.document_date : doc.created_at;
}

export function contractPeriod(doc: Pick<CompanyDocument, "contract_start" | "contract_end">) {
  if (!doc.contract_start || !doc.contract_end) return "";
  return `${formatDocDate(doc.contract_start)} to ${formatDocDate(doc.contract_end)}`;
}

export function formatDocDate(value: string | null | undefined) {
  if (!value) return "";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

/** Starting text for each type, so nobody begins from a blank page. Everything can be edited. */
export const DOC_TEMPLATES: Record<DocType, string> = {
  sow: `<h2>1. Overview</h2><p>This Scope of Work sets out the services Mutant Media FZC will deliver for the project named above.</p><h2>2. Deliverables</h2><table><tbody><tr><td><strong>Deliverable</strong></td><td><strong>Details</strong></td><td><strong>Timeline</strong></td></tr><tr><td></td><td></td><td></td></tr><tr><td></td><td></td><td></td></tr></tbody></table><h2>3. Out of scope</h2><p>Anything not listed under Deliverables is out of scope and will be quoted separately.</p><h2>4. Fees and payment</h2><p></p><h2>5. Client responsibilities</h2><p>The client will provide timely access, approvals and feedback so the agreed timeline can be met.</p>`,
  moa: `<h2>1. Purpose</h2><p>This Memorandum of Agreement records how Mutant Media FZC and the client will work together on the project named above.</p><h2>2. Responsibilities of Mutant Media FZC</h2><p></p><h2>3. Responsibilities of the client</h2><p></p><h2>4. Term</h2><p></p><h2>5. Confidentiality</h2><p>Both parties will keep confidential any non-public information shared during the engagement.</p><h2>6. Termination</h2><p></p>`,
  completion: `<h2>1. Project acceptance</h2><p>By signing, the client confirms the project named above has been reviewed and accepted in line with the agreed scope and approved deliverables.</p><h2>2. Deliverables handed over</h2><table><tbody><tr><td><strong>Item</strong></td><td><strong>Status</strong></td></tr><tr><td></td><td>Delivered</td></tr></tbody></table><h2>3. Project closure</h2><p>On signature the project is formally complete. Further changes, support or new work fall outside this scope and will be agreed separately.</p>`,
  documentation: `<h2>1. Project overview</h2><p>What was built or delivered for the project named above, and what it is for.</p><h2>2. What was delivered</h2><table><tbody><tr><td><strong>Item</strong></td><td><strong>Details</strong></td><td><strong>Location / link</strong></td></tr><tr><td></td><td></td><td></td></tr></tbody></table><h2>3. Access and accounts</h2><table><tbody><tr><td><strong>Platform</strong></td><td><strong>Account / owner</strong></td><td><strong>Access given to</strong></td></tr><tr><td></td><td></td><td></td></tr></tbody></table><h2>4. How to use and maintain it</h2><p>Steps the client's team should follow day to day, and who to contact for support.</p><h2>5. Handover</h2><p>By signing, the client confirms they have received this documentation and the access listed above.</p>`,
};
