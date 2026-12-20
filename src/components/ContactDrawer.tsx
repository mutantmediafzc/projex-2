"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { supabaseClient } from "@/lib/supabaseClient";

export type ContactRecord = {
  id: string;
  company_id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  mobile: string | null;
  job_title: string | null;
  is_primary: boolean;
  notes: string | null;
  created_at: string | null;
};

export const CONTACT_FIELDS = "id, company_id, first_name, last_name, email, phone, mobile, job_title, is_primary, notes, created_at";

type Draft = Omit<ContactRecord, "id" | "created_at"> & { id?: string; created_at?: string | null };

type Props = {
  /** Contact id to edit; leave out to create one. */
  contactId?: string | null;
  /** Company the new contact belongs to (and the default in the Company list). */
  companyId?: string | null;
  onClose: () => void;
  onSaved: (contact: ContactRecord) => void;
};

function Field({ label, value, onChange, type = "text" }: { label: string; value: string; onChange: (value: string) => void; type?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
      />
    </label>
  );
}

/** The People page's contact panel, usable anywhere: Companies, Deals and Projects open it in place. */
export default function ContactDrawer({ contactId = null, companyId = null, onClose, onSaved }: Props) {
  const [draft, setDraft] = useState<Draft | null>(
    contactId
      ? null
      : { company_id: companyId ?? "", first_name: "", last_name: "", email: null, phone: null, mobile: null, job_title: null, is_primary: false, notes: null },
  );
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      supabaseClient.from("companies").select("id, name").order("name"),
      contactId ? supabaseClient.from("contacts").select(CONTACT_FIELDS).eq("id", contactId).maybeSingle() : Promise.resolve({ data: null, error: null }),
    ]).then(([companiesRes, contactRes]) => {
      if (!alive) return;
      setCompanies((companiesRes.data ?? []) as { id: string; name: string }[]);
      if (contactId) {
        if (contactRes.data) setDraft(contactRes.data as ContactRecord);
        else setError(contactRes.error?.message ?? "Contact not found.");
      }
    });
    return () => {
      alive = false;
    };
  }, [contactId]);

  async function save() {
    if (!draft) return;
    if (!draft.first_name.trim() || !draft.company_id) {
      setError("First name and company are required.");
      return;
    }
    setSaving(true);
    setError(null);
    const payload = {
      company_id: draft.company_id,
      first_name: draft.first_name.trim(),
      last_name: draft.last_name.trim(),
      email: draft.email?.trim() || null,
      phone: draft.phone?.trim() || null,
      mobile: draft.mobile?.trim() || null,
      job_title: draft.job_title?.trim() || null,
      is_primary: draft.is_primary,
      notes: draft.notes?.trim() || null,
    };
    const result = draft.id
      ? await supabaseClient.from("contacts").update(payload).eq("id", draft.id).select(CONTACT_FIELDS).single()
      : await supabaseClient.from("contacts").insert(payload).select(CONTACT_FIELDS).single();
    setSaving(false);
    if (result.error || !result.data) {
      setError(result.error?.message ?? "Could not save the contact.");
      return;
    }
    onSaved(result.data as ContactRecord);
  }

  const name = draft ? [draft.first_name, draft.last_name].filter(Boolean).join(" ") : "";

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex justify-end bg-black/30" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div role="dialog" aria-label={contactId ? "Edit contact" : "Create a contact"} className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-900">{contactId ? name || "Contact" : "Create a contact"}</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close">
            ×
          </button>
        </div>
        {!draft ? (
          <div className="flex-1 px-6 py-5 text-sm text-slate-500">{error ?? "Loading..."}</div>
        ) : (
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <div className="grid grid-cols-2 gap-3">
              <Field label="First name *" value={draft.first_name} onChange={(value) => setDraft({ ...draft, first_name: value })} />
              <Field label="Last name" value={draft.last_name} onChange={(value) => setDraft({ ...draft, last_name: value })} />
            </div>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Company *</span>
              <select
                value={draft.company_id}
                onChange={(event) => setDraft({ ...draft, company_id: event.target.value })}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
              >
                <option value="">Select a company</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </label>
            <Field label="Job title" value={draft.job_title ?? ""} onChange={(value) => setDraft({ ...draft, job_title: value })} />
            <Field label="Email" type="email" value={draft.email ?? ""} onChange={(value) => setDraft({ ...draft, email: value })} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Mobile" type="tel" value={draft.mobile ?? ""} onChange={(value) => setDraft({ ...draft, mobile: value })} />
              <Field label="Phone" type="tel" value={draft.phone ?? ""} onChange={(value) => setDraft({ ...draft, phone: value })} />
            </div>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Notes</span>
              <textarea
                value={draft.notes ?? ""}
                onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
                rows={4}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={draft.is_primary}
                onChange={(event) => setDraft({ ...draft, is_primary: event.target.checked })}
                className="h-4 w-4 rounded border-slate-300"
              />
              Primary contact for this company
            </label>
            {draft.created_at && (
              <p className="text-xs text-slate-400">Added {new Date(draft.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p>
            )}
            {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          </div>
        )}
        <div className="flex flex-row-reverse justify-end gap-2 border-t border-slate-200 px-6 py-4">
          <button type="button" onClick={onClose} className="rounded-full px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || !draft}
            className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {saving ? "Saving…" : contactId ? "Save" : "Create contact"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
