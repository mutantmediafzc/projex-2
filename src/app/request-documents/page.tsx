"use client";

import { useUrlParam } from "@/lib/useUrlParam";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { DOCUMENT_TYPES, DocumentType } from "@/lib/documentRequests";
import { supabaseClient } from "@/lib/supabaseClient";

type DocumentRequest = {
  id: string;
  user_id?: string;
  document_type: DocumentType;
  addressed_to: string | null;
  status: "pending" | "processing" | "completed" | "rejected";
  pdf_path?: string | null;
  approved_at?: string | null;
  completed_at?: string | null;
  rejected_at?: string | null;
  denial_reason?: string | null;
  created_at: string;
  user?: { full_name: string | null; email: string | null } | null;
};

const statusStyles: Record<DocumentRequest["status"], string> = {
  pending: "bg-amber-50 text-amber-700 ring-amber-600/20",
  processing: "bg-brand-olive-tint text-brand-olive ring-brand-olive/20",
  completed: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  rejected: "bg-rose-50 text-rose-700 ring-rose-600/20",
};

const statusLabels: Record<DocumentRequest["status"], string> = {
  pending: "Pending",
  processing: "Approved",
  completed: "Completed",
  rejected: "Rejected",
};

type ApprovalStatus = "pending" | "processing" | "completed" | "rejected";

// Same look as the Holiday Tracker: olive underline tabs, rounded fields, brown primary button.
const TAB = "-mb-px flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors";
const TAB_ON = "border-brand-olive text-brand-olive";
const TAB_OFF = "border-transparent text-slate-500 hover:text-slate-800";
const FIELD = "h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";

function TabIcon({ paths }: { paths: string[] }) {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {paths.map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

async function getAccessToken() {
  const { data } = await supabaseClient.auth.getSession();
  return data.session?.access_token;
}

export default function RequestDocumentsPage() {
  const [documentType, setDocumentType] = useState<DocumentType>(DOCUMENT_TYPES[0]);
  const [addressedTo, setAddressedTo] = useState("");
  const [requests, setRequests] = useState<DocumentRequest[]>([]);
  const [approvalRequests, setApprovalRequests] = useState<DocumentRequest[]>([]);
  const [approvalStatus, setApprovalStatus] = useState<ApprovalStatus>("pending");
  const [approvalPage, setApprovalPage] = useState(1);
  const [approvalTotalPages, setApprovalTotalPages] = useState(1);
  const [approvalCounts, setApprovalCounts] = useState<Record<ApprovalStatus, number>>({ pending: 0, processing: 0, completed: 0, rejected: 0 });
  const [loadingApprovals, setLoadingApprovals] = useState(false);
  const [canApprove, setCanApprove] = useState(false);
  const [activeTab, setActiveTab] = useUrlParam<"requests" | "approvals">("tab", "requests", ["requests", "approvals"]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadRequests = useCallback(async () => {
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("You must be signed in to view document requests.");

      const response = await fetch("/api/document-requests", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Failed to load requests.");
      setRequests(result.requests || []);
      setCanApprove(result.canApprove === true);
      if (result.canApprove === true) {
        if (new URLSearchParams(window.location.search).get("tab") === "approvals") {
          setActiveTab("approvals");
        }
      }
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "Failed to load requests." });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadApprovals = useCallback(async () => {
    if (!canApprove) return;
    setLoadingApprovals(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("You must be signed in to view approvals.");
      const response = await fetch(`/api/document-requests?scope=approvals&status=${approvalStatus}&page=${approvalPage}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Failed to load approvals.");
      setApprovalRequests(result.requests || []);
      setApprovalTotalPages(result.pagination?.totalPages || 1);
      setApprovalCounts(result.statusCounts || { pending: 0, processing: 0, completed: 0, rejected: 0 });
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "Failed to load approvals." });
    } finally {
      setLoadingApprovals(false);
    }
  }, [approvalPage, approvalStatus, canApprove]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    void loadApprovals();
  }, [loadApprovals]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setMessage(null);

    try {
      const token = await getAccessToken();
      if (!token) throw new Error("You must be signed in to request a document.");

      const response = await fetch("/api/document-requests", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ documentType, addressedTo }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Failed to submit request.");

      setRequests((current) => [result.request, ...current]);
      setAddressedTo("");
      setMessage({ type: "success", text: "Your document request has been submitted." });
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "Failed to submit request." });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApproval(requestId: string) {
    setApprovingId(requestId);
    setMessage(null);

    try {
      const token = await getAccessToken();
      if (!token) throw new Error("You must be signed in to approve a request.");
      const formData = new FormData();
      formData.append("requestId", requestId);
      formData.append("action", "approve");

      const response = await fetch("/api/document-requests", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Failed to approve request.");

      setApprovalRequests((current) => current.filter((request) => request.id !== requestId));
      setApprovalCounts((current) => ({ ...current, pending: Math.max(0, current.pending - 1), processing: current.processing + 1 }));
      setMessage({ type: "success", text: "The request was approved. The document can be uploaded later from Approved." });
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "Failed to approve request." });
    } finally {
      setApprovingId(null);
    }
  }

  async function handleUpload(requestId: string, file: File | null) {
    if (!file) {
      setMessage({ type: "error", text: "Select a PDF to upload." });
      return;
    }
    setApprovingId(requestId);
    setMessage(null);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("You must be signed in to upload a document.");
      const formData = new FormData();
      formData.append("requestId", requestId);
      formData.append("action", "upload");
      formData.append("file", file);
      const response = await fetch("/api/document-requests", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Failed to upload document.");
      setApprovalRequests((current) => current.filter((request) => request.id !== requestId));
      setApprovalCounts((current) => ({ ...current, processing: Math.max(0, current.processing - 1), completed: current.completed + 1 }));
      setMessage({ type: "success", text: "The document was uploaded and is ready for the employee." });
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "Failed to upload document." });
    } finally {
      setApprovingId(null);
    }
  }

  async function handleDenial(requestId: string, reason: string) {
    setApprovingId(requestId);
    setMessage(null);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("You must be signed in to deny a request.");
      const formData = new FormData();
      formData.append("requestId", requestId);
      formData.append("action", "deny");
      formData.append("denialReason", reason);

      const response = await fetch("/api/document-requests", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Failed to deny request.");

      setApprovalRequests((current) => current.filter((request) => request.id !== requestId));
      setApprovalCounts((current) => ({ ...current, pending: Math.max(0, current.pending - 1), rejected: current.rejected + 1 }));
      setMessage({ type: "success", text: "The request was denied and the employee was notified." });
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "Failed to deny request." });
    } finally {
      setApprovingId(null);
    }
  }

  async function downloadPdf(request: DocumentRequest) {
    setMessage(null);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("You must be signed in to download the PDF.");
      const response = await fetch(`/api/document-requests/${request.id}/download`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || "Unable to download PDF.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${request.document_type}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "Unable to download PDF." });
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Document Request</h1>
        <p className="mt-1 text-sm text-slate-500">Request an employment document and track its status.</p>
      </div>

      <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 scrollbar-hide" role="tablist" aria-label="Document requests">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "requests"}
          onClick={() => setActiveTab("requests")}
          className={`${TAB} ${activeTab === "requests" ? TAB_ON : TAB_OFF}`}
        >
          <TabIcon paths={["M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z", "M14 2v6h6", "M8 13h8", "M8 17h5"]} />
          My requests
        </button>
        {canApprove && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "approvals"}
            onClick={() => setActiveTab("approvals")}
            className={`${TAB} ${activeTab === "approvals" ? TAB_ON : TAB_OFF}`}
          >
            <TabIcon paths={["m9 11 3 3L22 4", "M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"]} />
            Approvals
            {approvalCounts.pending > 0 && (
              <span className="rounded-full bg-brand-olive px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                {approvalCounts.pending}
              </span>
            )}
          </button>
        )}
      </div>

      {activeTab === "requests" ? <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)]">
        <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">New request</h2>

          <label className="mt-4 mb-1.5 block text-sm font-semibold text-slate-900" htmlFor="document-type">Document type</label>
          <select
            id="document-type"
            value={documentType}
            onChange={(event) => setDocumentType(event.target.value as DocumentType)}
            className={FIELD}
          >
            {DOCUMENT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
          </select>

          <label className="mt-4 mb-1.5 block text-sm font-semibold text-slate-900" htmlFor="addressed-to">
            To whom it may concern <span className="font-normal text-slate-500">(optional)</span>
          </label>
          <input
            id="addressed-to"
            value={addressedTo}
            onChange={(event) => setAddressedTo(event.target.value)}
            maxLength={200}
            placeholder="Company, embassy, bank, or person"
            className={`${FIELD} placeholder:text-slate-400`}
          />
          <p className="mt-1.5 text-xs text-slate-500">Leave this blank for a general “To Whom It May Concern” document.</p>

          {message && (
            <div className={`mt-4 rounded-lg px-3 py-2 text-sm ${message.type === "success" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`} role="status">
              {message.text}
            </div>
          )}

          <div className="mt-5 flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-full bg-brand-brown px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "Submitting..." : "Submit request"}
            </button>
          </div>
        </form>

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">My requests</h2>
          {loading ? (
            <p className="mt-4 text-sm text-slate-500">Loading requests...</p>
          ) : requests.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">No document requests yet.</div>
          ) : (
            <div className="mt-4 space-y-3">
              {requests.map((request) => (
                <article key={request.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">{request.document_type}</h3>
                      <p className="mt-1 text-xs text-slate-500">{request.addressed_to || "General addressee"}</p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${statusStyles[request.status]}`}>{statusLabels[request.status]}</span>
                  </div>
                  <p className="mt-3 text-xs text-slate-400">Requested {new Date(request.created_at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}</p>
                  {request.status === "completed" && request.pdf_path && (
                    <button
                      type="button"
                      onClick={() => void downloadPdf(request)}
                      className="mt-3 inline-flex items-center rounded-full bg-brand-olive px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                    >
                      Download PDF
                    </button>
                  )}
                  {request.status === "rejected" && request.denial_reason && (
                    <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                      <span className="font-semibold">Reason:</span> {request.denial_reason}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div> : (
        <section className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Document approvals</h2>
            <p className="mt-1 text-sm text-slate-500">Review pending requests and refer back to completed approvals.</p>
          </div>

          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Approval status">
            {(["pending", "processing", "completed", "rejected"] as ApprovalStatus[]).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => { setApprovalStatus(status); setApprovalPage(1); }}
                className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize transition-colors ${approvalStatus === status ? "border-brand-olive bg-brand-olive text-white" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"}`}
              >
                {status === "processing" ? "Approved" : status} <span className={`ml-1 ${approvalStatus === status ? "text-white/70" : "text-slate-400"}`}>{approvalCounts[status]}</span>
              </button>
            ))}
          </div>

          {message && (
            <div className={`rounded-lg px-3 py-2 text-sm ${message.type === "success" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`} role="status">
              {message.text}
            </div>
          )}

          {loading || loadingApprovals ? (
            <div className="flex h-40 items-center justify-center rounded-2xl border border-slate-200 bg-white text-sm text-slate-500">Loading approvals...</div>
          ) : approvalRequests.length === 0 ? (
            <div className="flex h-40 items-center justify-center rounded-2xl border border-slate-200 bg-white text-sm text-slate-500">No {approvalStatus === "processing" ? "approved" : approvalStatus} document requests.</div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
              <div className="min-w-[1260px]">
                <div className="grid grid-cols-[220px_160px_180px_140px_110px_140px_minmax(280px,1fr)] items-center gap-4 border-b border-slate-200 bg-slate-50 px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <div>Document</div>
                  <div>Requested by</div>
                  <div>To whom</div>
                  <div>Date submitted</div>
                  <div>Status</div>
                  <div>{approvalStatus === "processing" ? "Date approved" : approvalStatus === "completed" ? "Date completed" : approvalStatus === "rejected" ? "Date rejected" : "Decision date"}</div>
                  <div className="text-right">Actions</div>
                </div>
                {approvalRequests.map((request) => (
                  <ApprovalRequestCard
                    key={request.id}
                    request={request}
                    submitting={approvingId === request.id}
                    onApprove={handleApproval}
                    onUpload={handleUpload}
                    onDeny={handleDenial}
                    onDownload={downloadPdf}
                  />
                ))}
              </div>
            </div>
          )}
          {!loadingApprovals && approvalTotalPages > 1 && (
            <div className="flex items-center justify-between">
              <button
                type="button"
                disabled={approvalPage === 1}
                onClick={() => setApprovalPage((page) => Math.max(1, page - 1))}
                className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-sm text-slate-500">Page {approvalPage} of {approvalTotalPages}</span>
              <button
                type="button"
                disabled={approvalPage === approvalTotalPages}
                onClick={() => setApprovalPage((page) => Math.min(approvalTotalPages, page + 1))}
                className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function ApprovalRequestCard({
  request,
  submitting,
  onApprove,
  onUpload,
  onDeny,
  onDownload,
}: {
  request: DocumentRequest;
  submitting: boolean;
  onApprove: (requestId: string) => Promise<void>;
  onUpload: (requestId: string, file: File | null) => Promise<void>;
  onDeny: (requestId: string, reason: string) => Promise<void>;
  onDownload: (request: DocumentRequest) => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [showDenial, setShowDenial] = useState(false);
  const [denialReason, setDenialReason] = useState("");
  const statusDate = request.status === "processing"
    ? request.approved_at
    : request.status === "completed"
      ? request.completed_at
      : request.status === "rejected"
        ? request.rejected_at
        : null;

  return (
    <article className="border-b border-slate-200 last:border-b-0">
      <div className="grid grid-cols-[220px_160px_180px_140px_110px_140px_minmax(280px,1fr)] items-center gap-4 px-4 py-4 transition hover:bg-slate-50/60">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-olive-tint text-brand-olive">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
              <path d="M14 2v6h6M8 13h8M8 17h5" />
            </svg>
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900">{request.document_type}</h3>
          </div>
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-slate-700">{request.user?.full_name || "Employee"}</p>
          {request.user?.email && <p className="mt-1 truncate text-xs text-slate-400">{request.user.email}</p>}
        </div>
        <p className="text-sm text-slate-600">{request.addressed_to || "General addressee"}</p>
        <p className="text-sm text-slate-600">{new Date(request.created_at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}</p>
        <div>
          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${statusStyles[request.status]}`}>{statusLabels[request.status]}</span>
        </div>
        <p className="text-sm text-slate-600">{statusDate ? new Date(statusDate).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "—"}</p>

      {request.status === "pending" ? <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => setShowDenial((current) => !current)}
            className="rounded-full border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
          >
            Deny
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void onApprove(request.id)}
            className="rounded-full bg-brand-olive px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Approving..." : "Approve"}
          </button>
      </div> : request.status === "processing" ? (
        <div className="flex min-w-0 items-center justify-end gap-2">
          <label className="min-w-0 flex-1 text-xs font-medium text-slate-600">
            <span className="sr-only">Upload completed PDF</span>
            <input
              type="file"
              accept="application/pdf,.pdf"
              onChange={(event) => setFile(event.target.files?.[0] || null)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-600 file:mr-2 file:rounded-full file:border-0 file:bg-brand-olive-tint file:px-2.5 file:py-1 file:font-semibold file:text-brand-olive"
            />
          </label>
          <button
            type="button"
            disabled={submitting || !file}
            onClick={() => void onUpload(request.id, file)}
            className="whitespace-nowrap rounded-full bg-brand-olive px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Uploading..." : "Upload document"}
          </button>
        </div>
      ) : request.status === "completed" && request.pdf_path ? (
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => void onDownload(request)}
            className="rounded-full bg-brand-olive px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
          >
            Download PDF
          </button>
        </div>
      ) : request.status === "rejected" ? (
        <p className="text-right text-xs text-rose-600"><span className="font-semibold">Reason:</span> {request.denial_reason || "No reason provided"}</p>
      ) : <span className="text-right text-slate-300">—</span>}
      </div>

      {request.status === "pending" && showDenial && (
        <div className="border-t border-slate-200 bg-slate-50/60 p-4">
          <label className="mb-1.5 block text-sm font-semibold text-slate-900" htmlFor={`denial-${request.id}`}>Reason for denial</label>
          <textarea
            id={`denial-${request.id}`}
            value={denialReason}
            onChange={(event) => setDenialReason(event.target.value)}
            maxLength={500}
            rows={3}
            placeholder="Explain why this request is being denied"
            className="w-full resize-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
          />
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={() => setShowDenial(false)} className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50">Cancel</button>
            <button
              type="button"
              disabled={submitting || !denialReason.trim()}
              onClick={() => void onDeny(request.id, denialReason.trim())}
              className="rounded-full bg-rose-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "Denying..." : "Confirm denial"}
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
