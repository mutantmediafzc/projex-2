"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { supabaseClient } from "@/lib/supabaseClient";
import { DOC_TEMPLATES, DOC_TYPES, docReference, hasContractPeriod, type CompanyDocument, type DocType } from "@/lib/documents";
import SignaturePad from "./SignaturePad";

const DocumentEditor = dynamic(() => import("./DocumentEditor"), {
  ssr: false,
  loading: () => <div className="h-[380px] animate-pulse rounded-lg border border-slate-200 bg-slate-50" />,
});

type Option = { id: string; name: string };
type Admin = { id: string; name: string; hasSignature: boolean };

type Props = {
  companyId: string;
  projects: Option[];
  contacts: { id: string; first_name: string | null; last_name: string | null; job_title: string | null; is_primary?: boolean | null }[];
  onClose: () => void;
  onCreated: (doc: CompanyDocument) => void;
  /** Opens on this document type (e.g. a Project Completion Agreement when a project is completed). */
  initialType?: DocType | null;
  /** Projects ticked to start with. */
  initialProjectIds?: string[];
};

/** Create a document for a company. Every field is required; generating it gives the client a signing link. */
export default function CreateDocumentDrawer({ companyId, projects, contacts, onClose, onCreated, initialType = null, initialProjectIds }: Props) {
  const [type, setType] = useState<DocType | null>(initialType);
  const [projectIds, setProjectIds] = useState<string[]>(initialProjectIds ?? (projects.length === 1 ? [projects[0].id] : []));
  const [content, setContent] = useState(initialType ? DOC_TEMPLATES[initialType] : "");
  const [contractStart, setContractStart] = useState("");
  const [contractEnd, setContractEnd] = useState("");
  const [documentDate, setDocumentDate] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  });
  const [editorKey, setEditorKey] = useState(0);
  const [contactId, setContactId] = useState(contacts.find((contact) => contact.is_primary)?.id ?? (contacts.length === 1 ? contacts[0].id : ""));
  const [admins, setAdmins] = useState<Admin[]>([]);
  const [signatoryId, setSignatoryId] = useState("");
  const [newSignature, setNewSignature] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CompanyDocument | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    let alive = true;
    void Promise.all([
      supabaseClient.from("users").select("id, full_name, email, signature").in("role", ["admin", "super_admin", "owner"]).or("is_active.is.null,is_active.eq.true").order("full_name"),
      supabaseClient.auth.getUser(),
    ]).then(([{ data }, { data: auth }]) => {
      if (!alive) return;
      const rows = ((data ?? []) as { id: string; full_name: string | null; email: string; signature: string | null }[]).map((row) => ({
        id: row.id,
        name: row.full_name || row.email,
        hasSignature: Boolean(row.signature),
      }));
      setAdmins(rows);
      // Default to the person creating it when they are an admin.
      if (auth?.user && rows.some((row) => row.id === auth.user!.id)) setSignatoryId(auth.user.id);
    });
    return () => {
      alive = false;
    };
  }, []);

  const signatory = admins.find((admin) => admin.id === signatoryId) ?? null;
  const needsSignature = Boolean(signatory && !signatory.hasSignature);

  function chooseType(next: DocType) {
    setType(next);
    // Start from the type's template while nothing has been written yet.
    const untouched = !content || Object.values(DOC_TEMPLATES).includes(content);
    if (untouched) {
      setContent(DOC_TEMPLATES[next]);
      setEditorKey((key) => key + 1);
    }
  }

  async function generate() {
    const missing = [
      !type && "document type",
      !projectIds.length && "project",
      type && hasContractPeriod(type) && (!contractStart || !contractEnd) && "contract start and end dates",
      type && !hasContractPeriod(type) && !documentDate && (type === "completion" ? "agreement date" : "document date"),
      !content && "content",
      !contactId && "client signatory",
      !signatoryId && "Mutant Media signatory",
      needsSignature && !newSignature && "the Mutant Media signatory's signature",
    ].filter(Boolean);
    if (missing.length) {
      setError(`Still needed: ${missing.join(", ")}.`);
      return;
    }
    setSaving(true);
    setError(null);
    const { data: session } = await supabaseClient.auth.getSession();
    try {
      const response = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.session?.access_token ?? ""}` },
        body: JSON.stringify({
          companyId,
          projectIds,
          docType: type,
          content,
          contractStart: type && hasContractPeriod(type) ? contractStart : undefined,
          contractEnd: type && hasContractPeriod(type) ? contractEnd : undefined,
          documentDate: type && !hasContractPeriod(type) ? documentDate : undefined,
          clientContactId: contactId,
          mutantSignatoryId: signatoryId,
          mutantSignature: needsSignature ? newSignature : undefined,
        }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Could not create the document.");
      const raw = json.document as Record<string, unknown>;
      const doc = { ...raw, project: Array.isArray(raw.project) ? raw.project[0] ?? null : raw.project } as CompanyDocument;
      setCreated(doc);
      onCreated(doc);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not create the document.");
    }
    setSaving(false);
  }

  const link = created && typeof window !== "undefined" ? `${window.location.origin}/sign/${created.token}` : "";
  const label = "mb-1.5 block text-xs font-medium text-slate-600";
  const field = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 sm:p-6" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div role="dialog" aria-label="Create a document" className="flex h-full w-full max-w-3xl flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[92vh] sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3.5">
          <h2 className="text-lg font-semibold text-slate-900">{created ? "Document ready" : "Create a document"}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-600 hover:bg-white/60">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {created ? (
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
            <p className="text-sm text-slate-700">
              <span className="font-semibold">{docReference(created)}</span> is ready for {created.client_signatory_name} to sign. Send them this link:
            </p>
            <div className="flex gap-2">
              <input readOnly value={link} onFocus={(event) => event.target.select()} className={`${field} bg-slate-50`} />
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(link).then(() => {
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 2000);
                  });
                }}
                className="shrink-0 rounded-full bg-brand-brown px-5 text-sm font-semibold text-white hover:opacity-90"
              >
                {copied ? "Copied" : "Copy link"}
              </button>
            </div>
            <p className="text-sm text-slate-500">When they sign, you and {created.mutant_signatory_name} get a notification. The link then only offers the signed PDF.</p>
          </div>
        ) : (
          <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
            <div>
              <span className={label}>
                Document type <span className="text-rose-600">*</span>
              </span>
              <div className="grid gap-2 sm:grid-cols-3">
                {DOC_TYPES.map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    aria-pressed={type === option.key}
                    onClick={() => chooseType(option.key)}
                    className={`rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                      type === option.key ? "border-brand-olive bg-brand-olive text-white" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className={label}>
                Projects <span className="text-rose-600">*</span> <span className="font-normal text-slate-500">(choose all this document covers)</span>
              </span>
              {projects.length === 0 ? (
                <span className="block text-xs text-rose-700">This company has no projects yet. Create one first.</span>
              ) : (
                <div className="space-y-1.5 rounded-lg border border-slate-300 p-2">
                  {projects.map((project) => {
                    const on = projectIds.includes(project.id);
                    return (
                      <label key={project.id} className={`flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm ${on ? "bg-brand-olive-tint text-brand-brown" : "text-slate-800 hover:bg-slate-50"}`}>
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => setProjectIds((current) => (on ? current.filter((id) => id !== project.id) : [...current, project.id]))}
                          className="h-4 w-4 rounded border-slate-300 accent-brand-olive"
                        />
                        {project.name}
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {type && hasContractPeriod(type) && (
              <div>
                <span className={label}>
                  Contract period <span className="text-rose-600">*</span>
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-500">Start</span>
                    <input type="date" value={contractStart} onChange={(event) => setContractStart(event.target.value)} className={field} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-500">End</span>
                    <input type="date" value={contractEnd} min={contractStart || undefined} onChange={(event) => setContractEnd(event.target.value)} className={field} />
                  </label>
                </div>
              </div>
            )}

            {type && !hasContractPeriod(type) && (
              <label className="block">
                <span className={label}>
                  {type === "completion" ? "Agreement date" : "Document date"} <span className="text-rose-600">*</span>
                </span>
                <input type="date" value={documentDate} onChange={(event) => setDocumentDate(event.target.value)} className={`${field} sm:w-64`} />
              </label>
            )}

            <div>
              <span className={label}>
                Content <span className="text-rose-600">*</span>
              </span>
              {type ? (
                <DocumentEditor key={editorKey} value={content} onChange={setContent} />
              ) : (
                <p className="rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">Choose the document type to start from its template.</p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className={label}>
                  Client signatory <span className="text-rose-600">*</span>
                </span>
                <select value={contactId} onChange={(event) => setContactId(event.target.value)} className={field}>
                  <option value="">Choose a person</option>
                  {contacts.map((contact) => (
                    <option key={contact.id} value={contact.id}>
                      {[contact.first_name, contact.last_name].filter(Boolean).join(" ") || "Unnamed contact"}
                      {contact.job_title ? `, ${contact.job_title}` : ""}
                    </option>
                  ))}
                </select>
                {contacts.length === 0 && <span className="mt-1 block text-xs text-rose-700">Add a contact to this company first.</span>}
              </label>
              <label className="block">
                <span className={label}>
                  Mutant Media signatory <span className="text-rose-600">*</span>
                </span>
                <select
                  value={signatoryId}
                  onChange={(event) => {
                    setSignatoryId(event.target.value);
                    setNewSignature(null);
                  }}
                  className={field}
                >
                  <option value="">Choose an admin</option>
                  {admins.map((admin) => (
                    <option key={admin.id} value={admin.id}>
                      {admin.name}
                      {admin.hasSignature ? "" : " (no signature yet)"}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {needsSignature && signatory && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                <p className="mb-3 text-sm text-amber-900">
                  <span className="font-semibold">{signatory.name}</span> has no saved signature yet. Sign below or upload one. It&apos;s saved to their profile and used on future documents.
                </p>
                <SignaturePad onChange={setNewSignature} allowUpload height={150} />
              </div>
            )}

            {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          </div>
        )}

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <button type="button" onClick={onClose} className="rounded-full border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
            {created ? "Close" : "Cancel"}
          </button>
          {!created && (
            <button
              type="button"
              onClick={() => void generate()}
              disabled={saving}
              className="rounded-full bg-brand-brown px-6 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
            >
              {saving ? "Generating..." : "Generate document"}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
