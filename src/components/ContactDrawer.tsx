"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import SearchSelect from "@/components/SearchSelect";
import { supabaseClient } from "@/lib/supabaseClient";
import { COUNTRY_NAMES } from "@/lib/countries";
import { parsePhone } from "@/lib/phone";
import { syncToBrevo } from "@/lib/brevoSyncClient";
import { PORTAL_ROLES, type PortalRole } from "@/lib/portalCompany";
import { linkedCompaniesByContact, saveLinkedCompanies } from "@/lib/contactCompanies";

export type ContactRecord = {
  id: string;
  company_id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  mobile: string | null;
  job_title: string | null;
  country: string | null;
  is_primary: boolean;
  /** Client portal roles: main, finance, staff (Main contact = primary). */
  portal_roles?: PortalRole[] | null;
  notes: string | null;
  created_at: string | null;
};

export const CONTACT_FIELDS = "id, company_id, first_name, last_name, email, phone, mobile, job_title, country, is_primary, portal_roles, notes, created_at";

type Draft = Omit<ContactRecord, "id" | "created_at"> & { id?: string; created_at?: string | null };

type Props = {
  /** Contact id to edit; leave out to create one. */
  contactId?: string | null;
  /** Company the new contact belongs to (and the default in the Company list). */
  companyId?: string | null;
  onClose: () => void;
  onSaved: (contact: ContactRecord) => void;
  /** Called after the contact is deleted; the panel closes either way. */
  onDeleted?: (contactId: string) => void;
};

function Field({ label, value, onChange, type = "text" }: { label: string; value: string; onChange: (value: string) => void; type?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-slate-600">{label}</span>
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
export default function ContactDrawer({ contactId = null, companyId = null, onClose, onSaved, onDeleted }: Props) {
  const [draft, setDraft] = useState<Draft | null>(
    contactId
      ? null
      : { company_id: companyId ?? "", first_name: "", last_name: "", email: null, phone: null, mobile: null, job_title: null, country: null, is_primary: false, notes: null },
  );
  const [companies, setCompanies] = useState<{ id: string; name: string; country: string | null }[]>([]);
  const [saving, setSaving] = useState(false);
  // Other companies the person works with; draft.company_id is the main one.
  const [otherCompanyIds, setOtherCompanyIds] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Roles as on the client portal; people saved before roles existed count as Main when they are primary.
  const rolesOf = (record: Draft) => (record.portal_roles?.length ? record.portal_roles : record.is_primary ? (["main"] as PortalRole[]) : []);
  const toggleRole = (role: PortalRole) =>
    setDraft((previous) => {
      if (!previous) return previous;
      const current = rolesOf(previous);
      const next = current.includes(role) ? current.filter((value) => value !== role) : [...current, role];
      return { ...previous, portal_roles: next, is_primary: next.includes("main") };
    });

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
      supabaseClient.from("companies").select("id, name, country").order("name"),
      contactId ? supabaseClient.from("contacts").select(CONTACT_FIELDS).eq("id", contactId).maybeSingle() : Promise.resolve({ data: null, error: null }),
      contactId ? linkedCompaniesByContact(supabaseClient, [contactId]) : Promise.resolve(new Map<string, string[]>()),
    ]).then(([companiesRes, contactRes, linked]) => {
      if (!alive) return;
      if (contactId) setOtherCompanyIds(linked.get(contactId) ?? []);
      const list = (companiesRes.data ?? []) as { id: string; name: string; country: string | null }[];
      setCompanies(list);
      if (contactId) {
        if (contactRes.data) {
          const record = contactRes.data as ContactRecord;
          // People saved before Country existed start with their company's country.
          setDraft(record.country ? record : { ...record, country: list.find((company) => company.id === record.company_id)?.country ?? null });
        } else setError(contactRes.error?.message ?? "Contact not found.");
      } else if (companyId) {
        const country = list.find((company) => company.id === companyId)?.country ?? null;
        setDraft((previous) => (previous && !previous.country ? { ...previous, country } : previous));
      }
    });
    return () => {
      alive = false;
    };
  }, [contactId, companyId]);

  async function save() {
    if (!draft) return;
    const missing = [
      !draft.first_name.trim() && "first name",
      !draft.last_name.trim() && "last name",
      !draft.company_id && "company",
      !draft.country && "country",
      !draft.email?.trim() && "email",
      !draft.mobile?.trim() && "mobile",
    ].filter(Boolean);
    if (missing.length) {
      setError(`Add the ${missing.join(", ")}.`);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email?.trim() ?? "")) {
      setError("Enter a valid email address.");
      return;
    }
    const mobile = parsePhone(draft.mobile, draft.country);
    if (!mobile) {
      setError(`Enter a valid mobile number for ${draft.country}, or start it with the country code (for example +971 50 123 4567).`);
      return;
    }
    const phone = draft.phone?.trim() ? parsePhone(draft.phone, draft.country)?.display ?? draft.phone.trim() : null;
    setSaving(true);
    setError(null);
    const payload = {
      company_id: draft.company_id,
      first_name: draft.first_name.trim(),
      last_name: draft.last_name.trim(),
      email: draft.email?.trim().toLowerCase() || null,
      phone,
      mobile: mobile.display,
      job_title: draft.job_title?.trim() || null,
      country: draft.country,
      is_primary: rolesOf(draft).includes("main"),
      portal_roles: rolesOf(draft),
      notes: draft.notes?.trim() || null,
    };
    const result = draft.id
      ? await supabaseClient.from("contacts").update(payload).eq("id", draft.id).select(CONTACT_FIELDS).single()
      : await supabaseClient.from("contacts").insert(payload).select(CONTACT_FIELDS).single();
    if (result.error || !result.data) {
      setSaving(false);
      setError(result.error?.message ?? "Could not save the contact.");
      return;
    }
    const linkError = await saveLinkedCompanies(supabaseClient, (result.data as ContactRecord).id, draft.company_id, otherCompanyIds);
    setSaving(false);
    if (linkError) {
      setError(`Saved, but the other companies could not be saved: ${linkError.message}`);
      return;
    }
    void syncToBrevo({ contactId: (result.data as ContactRecord).id });
    onSaved(result.data as ContactRecord);
  }

  async function remove() {
    if (!contactId) return;
    setSaving(true);
    setError(null);
    const { error: deleteError } = await supabaseClient.from("contacts").delete().eq("id", contactId);
    setSaving(false);
    if (deleteError) {
      setConfirmDelete(false);
      setError(`Could not delete the contact: ${deleteError.message}`);
      return;
    }
    onDeleted?.(contactId);
    onClose();
  }

  /** The person's companies in order: the first is their main company. */
  function setCompanyIds(ids: string[]) {
    if (!draft) return;
    const unique = [...new Set(ids)].filter(Boolean);
    const nextId = unique[0] ?? "";
    const previousCountry = companies.find((company) => company.id === draft.company_id)?.country ?? null;
    const nextCountry = companies.find((company) => company.id === nextId)?.country ?? null;
    // Country follows the main company unless it was changed by hand.
    const country = nextId === draft.company_id ? draft.country : !draft.country || draft.country === previousCountry ? nextCountry ?? draft.country : draft.country;
    setDraft({ ...draft, company_id: nextId, country });
    setOtherCompanyIds(unique.slice(1));
  }

  const name = draft ? [draft.first_name, draft.last_name].filter(Boolean).join(" ") : "";

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 sm:p-6" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div role="dialog" aria-label={contactId ? "Edit contact" : "Create a contact"} className="flex h-full w-full max-w-md flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[92vh] sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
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
              <Field label="Last name *" value={draft.last_name} onChange={(value) => setDraft({ ...draft, last_name: value })} />
            </div>
            <div>
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Companies *</span>
              <CompanyPicker companies={companies} selectedIds={[draft.company_id, ...otherCompanyIds].filter(Boolean)} onChange={setCompanyIds} />
            </div>
            <Field label="Job title" value={draft.job_title ?? ""} onChange={(value) => setDraft({ ...draft, job_title: value })} />
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Country *</span>
              <SearchSelect
                value={draft.country}
                options={COUNTRY_NAMES}
                onChange={(value) => {
                  setDraft({ ...draft, country: value });
                  setError(null);
                }}
                placeholder="Search countries"
                ariaLabel="Country"
                allowCustom={false}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 pr-8 text-sm text-slate-900"
              />
            </label>
            <Field label="Email *" type="email" value={draft.email ?? ""} onChange={(value) => setDraft({ ...draft, email: value })} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Mobile *" type="tel" value={draft.mobile ?? ""} onChange={(value) => setDraft({ ...draft, mobile: value })} />
              <Field label="Phone" type="tel" value={draft.phone ?? ""} onChange={(value) => setDraft({ ...draft, phone: value })} />
            </div>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Notes</span>
              <textarea
                value={draft.notes ?? ""}
                onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
                rows={4}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
              />
            </label>
            {/* Role tick boxes, the same as the client portal's Company profile (Main contact, Finance, Staff). */}
            <div>
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Role</span>
              <div className="grid gap-2">
                {PORTAL_ROLES.map((role) => {
                  const on = rolesOf(draft).includes(role.key);
                  return (
                    <button
                      key={role.key}
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => toggleRole(role.key)}
                      className={`flex items-start gap-3 rounded-[16px] border px-4 py-3 text-left transition-colors ${on ? "border-[#111111] bg-[#F7F6F3]" : "border-[#ECEAE4] bg-white hover:bg-[#F7F6F3]"}`}
                    >
                      <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border-2 ${on ? "border-[#111111] bg-[#111111] text-[color:var(--g-d4f26a)]" : "border-[#CFCCC5]"}`}>
                        {on && (
                          <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                            <path d="m5 12.5 4.5 4.5L19 7.5" />
                          </svg>
                        )}
                      </span>
                      <span>
                        <span className="block text-sm font-semibold text-slate-900">{role.label}</span>
                        <span className="block text-xs text-slate-500">{role.note}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            {draft.created_at && (
              <p className="text-xs text-slate-400">Added {new Date(draft.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p>
            )}
          </div>
        )}
        {draft && error && <p className="mx-6 mb-0 mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        {confirmDelete ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
            <p className="mr-auto text-sm text-slate-700">
              Delete {name || "this contact"}? Their projects and deals stay, without this contact. This can&apos;t be undone.
            </p>
            <button type="button" onClick={() => setConfirmDelete(false)} disabled={saving} className="rounded-full px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
              Keep
            </button>
            <button type="button" onClick={() => void remove()} disabled={saving} className="rounded-full bg-red-600 px-5 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
              {saving ? "Deleting…" : "Yes, delete"}
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
            {contactId && draft && (
              <button type="button" onClick={() => setConfirmDelete(true)} className="mr-auto rounded-full px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50">
                Delete
              </button>
            )}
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
        )}
      </div>
    </div>,
    document.body,
  );
}

function BuildingIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16" />
      <path d="M16 9h2a2 2 0 0 1 2 2v10" />
      <path d="M3 21h18M8 7h4M8 11h4M8 15h4" />
    </svg>
  );
}

/** The person's companies as chips, like Team Management: search to add more, × to remove, click one to make it the main company. */
function CompanyPicker({
  companies,
  selectedIds,
  onChange,
}: {
  companies: { id: string; name: string }[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = () => {
      setOpen(false);
      setSearch("");
    };
    const onPointer = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        close();
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const term = search.trim().toLowerCase();
  const shown = companies.filter((company) => !term || company.name.toLowerCase().includes(term)).slice(0, 80);
  const selected = selectedIds.map((id) => companies.find((company) => company.id === id)).filter((company): company is { id: string; name: string } => Boolean(company));

  return (
    <div ref={ref} className="relative">
      <div className="flex min-h-10 flex-wrap items-center gap-2 rounded-lg border border-slate-300 bg-white p-1.5">
        {selected.map((company, index) => (
          <span key={company.id} className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 pl-2 pr-2 text-sm text-slate-900">
            <BuildingIcon className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            {index === 0 ? (
              <span className="truncate">{company.name}</span>
            ) : (
              <button type="button" onClick={() => onChange([company.id, ...selectedIds.filter((id) => id !== company.id)])} title="Make this the main company" className="truncate hover:underline">
                {company.name}
              </button>
            )}
            {index === 0 && selected.length > 1 && <span className="rounded-full bg-brand-olive-tint px-1.5 text-[10px] font-semibold text-brand-brown">Main</span>}
            <button type="button" onClick={() => onChange(selectedIds.filter((id) => id !== company.id))} aria-label={`Remove ${company.name}`} className="text-slate-400 hover:text-rose-600">
              ×
            </button>
          </span>
        ))}
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="inline-flex h-7 items-center gap-1 rounded-full border border-dashed border-slate-300 px-3 text-xs font-semibold text-slate-600 hover:border-brand-olive hover:text-brand-olive"
        >
          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
          {selected.length ? "Add company" : "Select a company"}
        </button>
      </div>
      {selected.length > 1 && <p className="mt-1 text-[11px] text-slate-500">The first company is their main one. Click another to make it main.</p>}
      {open && (
        <div className="absolute left-0 right-0 z-40 mt-1 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          <input
            autoFocus
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search companies"
            className="mb-2 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
          />
          <div className="max-h-64 overflow-y-auto">
            {shown.map((company) => {
              const checked = selectedIds.includes(company.id);
              return (
                <label key={company.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onChange(checked ? selectedIds.filter((id) => id !== company.id) : [...selectedIds, company.id])}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span className="truncate text-sm text-slate-900">{company.name}</span>
                </label>
              );
            })}
            {shown.length === 0 && <p className="px-2 py-3 text-sm text-slate-500">No company found.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
