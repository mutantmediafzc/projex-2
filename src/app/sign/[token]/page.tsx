"use client";

import { use, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import SignaturePad from "@/components/documents/SignaturePad";
import { contractPeriod, docReference, docTypeMeta, documentDate, formatDocDate, projectNames, MUTANT_PARTY, clientPartyLines, type CompanyDocument } from "@/lib/documents";

const DocumentPdfDownload = dynamic(() => import("@/components/documents/DocumentPDF").then((mod) => mod.DocumentPdfDownload), {
  ssr: false,
  loading: () => <span className="inline-block rounded-full bg-brand-brown px-6 py-3 text-sm font-semibold text-white opacity-60">Preparing PDF...</span>,
});

/** Keeps only formatting tags from the document's HTML before showing it. */
function cleanHtml(html: string) {
  if (typeof window === "undefined") return "";
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  doc.querySelectorAll("script, style, iframe, object, embed, link, meta").forEach((node) => node.remove());
  doc.querySelectorAll("*").forEach((node) => {
    Array.from(node.attributes).forEach((attribute) => {
      if (attribute.name.startsWith("on") || (attribute.name === "href" && /^\s*javascript:/i.test(attribute.value))) node.removeAttribute(attribute.name);
    });
  });
  return doc.body.firstElementChild?.innerHTML ?? "";
}

/** Public page where the client reads and signs a document, or downloads it once signed. */
export default function SignDocumentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [doc, setDoc] = useState<CompanyDocument | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/documents/public/${token}`)
      .then(async (response) => {
        const json = await response.json();
        if (!alive) return;
        if (!response.ok) setError(json.error || "This document link isn't valid.");
        else setDoc(json.document as CompanyDocument);
      })
      .catch(() => alive && setError("Could not load the document. Check your connection and try again."));
    return () => {
      alive = false;
    };
  }, [token]);

  const html = useMemo(() => (doc ? cleanHtml(doc.content) : ""), [doc]);

  async function submit() {
    if (!signature || !doc) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const response = await fetch(`/api/documents/public/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signature }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Could not submit your signature.");
      setDoc({ ...doc, status: "signed", client_signature: signature, client_signed_at: json.signedAt });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (failure) {
      setSubmitError(failure instanceof Error ? failure.message : "Could not submit your signature.");
    }
    setSubmitting(false);
    setConfirming(false);
  }

  const meta = doc ? docTypeMeta(doc.doc_type) : null;

  return (
    <main className="min-h-screen bg-brand-cream px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <Image src="/logos/mutant-logo.png" alt="Mutant Media" width={130} height={28} className="h-7 w-auto" priority />
          {doc && <span className="text-sm font-semibold text-slate-600">{docReference(doc)}</span>}
        </div>

        {error ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <p className="font-semibold text-slate-900">Document unavailable</p>
            <p className="mt-1 text-sm text-slate-600">{error}</p>
          </div>
        ) : !doc || !meta ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Loading your document...</div>
        ) : doc.status === "signed" ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center sm:p-12">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-50 text-green-700">
              <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
                <path d="m5 12 5 5L20 7" />
              </svg>
            </span>
            <h1 className="mt-4 text-2xl font-semibold text-slate-900">{meta.title}</h1>
            <p className="mt-2 text-sm text-slate-600">
              Signed by {doc.client_signatory_name}
              {doc.client_signed_at ? ` on ${formatDocDate(doc.client_signed_at)}` : ""}.
            </p>
            <div className="mt-6">
              <DocumentPdfDownload doc={doc} className="inline-block rounded-full bg-brand-brown px-6 py-3 text-sm font-semibold text-white hover:opacity-90" />
            </div>
          </div>
        ) : (
          <>
            <article className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-10">
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-olive">{docReference(doc)}</p>
              <h1 className="mt-1 text-2xl font-semibold text-slate-900">{meta.title}</h1>
              <dl className="mt-5 grid gap-4 rounded-xl bg-brand-cream/60 p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Between</dt>
                  <dd className="font-semibold text-slate-900">{MUTANT_PARTY.name}</dd>
                  <dd className="text-slate-700">{MUTANT_PARTY.address}</dd>
                  <dd className="text-slate-700">{MUTANT_PARTY.phone}</dd>
                  <dd className="text-slate-700">{MUTANT_PARTY.website}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">And</dt>
                  <dd className="font-semibold text-slate-900">{doc.company?.legal_name || doc.company?.name}</dd>
                  {clientPartyLines(doc.company).map((line) => (
                    <dd key={line} className="text-slate-700">
                      {line}
                    </dd>
                  ))}
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">{doc.project_names?.length > 1 ? "Projects" : "Project"}</dt>
                  <dd className="text-slate-900">{projectNames(doc)}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Date</dt>
                  <dd className="text-slate-900">{formatDocDate(documentDate(doc))}</dd>
                </div>
                {contractPeriod(doc) && (
                  <div className="sm:col-span-2">
                    <dt className="text-xs uppercase tracking-wide text-slate-500">Contract period</dt>
                    <dd className="text-slate-900">{contractPeriod(doc)}</dd>
                  </div>
                )}
              </dl>
              <div
                className="prose-doc mt-6 text-sm leading-relaxed text-slate-800 [&_h2]:mb-2 [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-brand-olive [&_h3]:mb-1.5 [&_h3]:mt-4 [&_h3]:font-semibold [&_li]:ml-5 [&_li[data-list=bullet]]:list-disc [&_li[data-list=ordered]]:list-decimal [&_ol]:my-2 [&_p]:my-2 [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:p-2 [&_td]:align-top [&_tr:first-child_td]:bg-brand-cream [&_ul]:my-2 [&_ul]:list-disc"
                dangerouslySetInnerHTML={{ __html: html }}
              />
              <div className="mt-8 grid gap-6 border-t border-slate-200 pt-6 sm:grid-cols-2">
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-500">For Mutant Media FZC</p>
                  <div className="mt-2 flex h-20 items-end border-b border-slate-400">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={doc.mutant_signature} alt={`Signature of ${doc.mutant_signatory_name}`} className="max-h-16 max-w-[220px] object-contain" />
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-slate-900">{doc.mutant_signatory_name}</p>
                  {doc.mutant_signatory_title && <p className="text-sm text-slate-600">{doc.mutant_signatory_title}</p>}
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-500">For {doc.company?.legal_name || doc.company?.name}</p>
                  <p className="mt-2 text-sm font-semibold text-slate-900">{doc.client_signatory_name}</p>
                  {doc.client_signatory_title && <p className="text-sm text-slate-600">{doc.client_signatory_title}</p>}
                  <p className="mt-1 text-sm text-slate-500">Signs below</p>
                </div>
              </div>
            </article>

            <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
              <h2 className="text-lg font-semibold text-slate-900">Sign as {doc.client_signatory_name}</h2>
              <p className="mt-1 text-sm text-slate-600">Draw your signature with your finger, a stylus or your mouse.</p>
              <div className="mt-4">
                <SignaturePad
                  onChange={(value) => {
                    setSignature(value);
                    setConfirming(false);
                  }}
                />
              </div>
              {submitError && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{submitError}</p>}
              {confirming ? (
                <div className="mt-5 rounded-xl bg-brand-cream/70 p-4">
                  <p className="text-sm text-slate-800">
                    By confirming, you sign this {meta.title} as <span className="font-semibold">{doc.client_signatory_name}</span> on behalf of {doc.company?.legal_name || doc.company?.name}.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void submit()}
                      disabled={submitting}
                      className="rounded-full bg-brand-brown px-6 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
                    >
                      {submitting ? "Submitting..." : "Confirm submit"}
                    </button>
                    <button type="button" onClick={() => setConfirming(false)} className="rounded-full px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-white">
                      Go back
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  disabled={!signature}
                  className="mt-5 w-full rounded-full bg-brand-brown px-6 py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40 sm:w-auto"
                >
                  Submit
                </button>
              )}
            </section>
          </>
        )}
        <p className="mt-8 text-center text-xs text-slate-500">Mutant Media FZC · Office 303, O2 Tower, Business District 14, JVC, Dubai, UAE · www.mutant.ae</p>
      </div>
    </main>
  );
}
