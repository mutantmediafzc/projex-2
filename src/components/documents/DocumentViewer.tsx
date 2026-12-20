"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { supabaseClient } from "@/lib/supabaseClient";
import { DOCUMENT_FULL_FIELDS, STATUS_LABEL, STATUS_PILL, docReference, docTypeMeta, formatDocDate, projectNames, type CompanyDocument } from "@/lib/documents";

const DocumentPdfViewer = dynamic(() => import("./DocumentPDF").then((mod) => mod.DocumentPdfViewer), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center text-sm text-slate-500">Preparing the document...</div>,
});
const DocumentPdfDownload = dynamic(() => import("./DocumentPDF").then((mod) => mod.DocumentPdfDownload), { ssr: false });

/** Internal view of a document: the PDF, download, and the client's signing link. */
export default function DocumentViewer({ documentId, onClose }: { documentId: string; onClose: () => void }) {
  const [doc, setDoc] = useState<CompanyDocument | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    supabaseClient
      .from("company_documents")
      .select(DOCUMENT_FULL_FIELDS)
      .eq("id", documentId)
      .maybeSingle()
      .then(({ data, error: loadError }) => {
        if (!alive) return;
        if (!data) {
          setError(loadError?.message ?? "Document not found.");
          return;
        }
        const row = data as Record<string, unknown>;
        const one = (value: unknown) => (Array.isArray(value) ? value[0] ?? null : value);
        setDoc({ ...row, project: one(row.project), company: one(row.company) } as CompanyDocument);
      });
    return () => {
      alive = false;
    };
  }, [documentId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const link = doc && typeof window !== "undefined" ? `${window.location.origin}/sign/${doc.token}` : "";

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4" role="dialog" aria-label="Document">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-slate-900/50" onClick={onClose} />
      <div className="relative flex h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <button type="button" onClick={onClose} aria-label="Close" className="no-lift absolute right-3 top-3 z-10 rounded-lg p-2 text-slate-500 hover:bg-slate-100">
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 py-4 pl-6 pr-14">
          <div className="min-w-0">
            <h3 className="text-lg font-semibold text-slate-900">{doc ? `${docReference(doc)} · ${docTypeMeta(doc.doc_type).title}` : "Document"}</h3>
            {doc && (
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className={`inline-flex rounded-full px-2 py-0.5 font-semibold ring-1 ring-inset ${STATUS_PILL[doc.status]}`}>{STATUS_LABEL[doc.status]}</span>
                {projectNames(doc)}
                {doc.status === "signed" && doc.client_signed_at ? ` · Signed by ${doc.client_signatory_name} on ${formatDocDate(doc.client_signed_at)}` : ` · Sent to ${doc.client_signatory_name}`}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {doc && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(link).then(() => {
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 2000);
                    });
                  }}
                  className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  {copied ? "Copied" : "Copy client link"}
                </button>
                <DocumentPdfDownload doc={doc} className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90" />
              </>
            )}
          </div>
        </div>
        <div className="flex-1 bg-slate-100">
          {error ? <p className="p-6 text-sm text-rose-700">{error}</p> : doc ? <DocumentPdfViewer doc={doc} /> : <p className="p-6 text-sm text-slate-500">Loading...</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
