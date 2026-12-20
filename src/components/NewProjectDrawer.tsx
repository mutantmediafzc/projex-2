"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { supabaseClient } from "@/lib/supabaseClient";
import { PROJECT_TYPES } from "@/lib/projectTypes";
import { DEFAULT_PROJECT_STATUS, PROJECT_STATUSES } from "@/lib/projectStatus";

export const NEW_PROJECT_SELECT =
  "id, company_id, primary_contact_id, name, description, status, processed_outcome, pipeline, project_type, project_types, social_calendar_id, value, start_date, due_date, created_at, is_archived, company:companies(id, name, logo_url)";

type CompanyOption = { id: string; name: string };
type ContactOption = { id: string; first_name: string | null; last_name: string | null; is_primary?: boolean | null };

type Props = {
  /** Fixed company (company page). Leave out to choose one (Projects page). */
  company?: CompanyOption | null;
  contacts?: ContactOption[];
  onClose: () => void;
  onCreated: (project: Record<string, unknown>) => void;
};

/** "Create a project" side panel. */
export default function NewProjectDrawer({ company = null, contacts: givenContacts, onClose, onCreated }: Props) {
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [companySearch, setCompanySearch] = useState("");
  const [chosenCompany, setChosenCompany] = useState<CompanyOption | null>(company);
  const [contacts, setContacts] = useState<ContactOption[]>(givenContacts ?? []);
  const [name, setName] = useState("");
  const [types, setTypes] = useState<string[]>([]);
  const [contactId, setContactId] = useState(() => (givenContacts ?? []).find((contact) => contact.is_primary)?.id ?? "");
  const [status, setStatus] = useState<string>(DEFAULT_PROJECT_STATUS);
  const [pipeline, setPipeline] = useState("");
  const [value, setValue] = useState("");
  const [start, setStart] = useState("");
  const [due, setDue] = useState("");
  const [description, setDescription] = useState("");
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
    if (company) return;
    let active = true;
    supabaseClient
      .from("companies")
      .select("id, name")
      .order("name")
      .then(({ data }) => {
        if (active) setCompanies((data ?? []) as CompanyOption[]);
      });
    return () => {
      active = false;
    };
  }, [company]);

  // Contacts follow the chosen company when the panel picks the company itself.
  useEffect(() => {
    if (givenContacts || !chosenCompany) return;
    let active = true;
    supabaseClient
      .from("contacts")
      .select("id, first_name, last_name, is_primary")
      .eq("company_id", chosenCompany.id)
      .order("is_primary", { ascending: false })
      .then(({ data }) => {
        if (!active) return;
        const rows = (data ?? []) as ContactOption[];
        setContacts(rows);
        setContactId(rows.find((contact) => contact.is_primary)?.id ?? "");
      });
    return () => {
      active = false;
    };
  }, [chosenCompany, givenContacts]);

  const matches = useMemo(() => {
    const term = companySearch.trim().toLowerCase();
    if (!term) return [];
    return companies.filter((item) => item.name.toLowerCase().includes(term)).slice(0, 8);
  }, [companies, companySearch]);

  async function create() {
    if (!chosenCompany) return setError("Choose the company.");
    if (!name.trim()) return setError("Add a project name.");
    if (!types.length) return setError("Choose at least one project type.");
    const amount = value.trim() ? Number(value.replace(/,/g, "")) : null;
    if (amount != null && (Number.isNaN(amount) || amount < 0)) return setError("Value must be a number.");
    setSaving(true);
    setError(null);
    const { data, error: insertError } = await supabaseClient
      .from("projects")
      .insert({
        company_id: chosenCompany.id,
        primary_contact_id: contactId || null,
        name: name.trim(),
        description: description.trim() || null,
        status,
        pipeline: pipeline || null,
        project_types: types,
        value: amount,
        start_date: start || null,
        due_date: due || null,
      })
      .select(NEW_PROJECT_SELECT)
      .single();
    setSaving(false);
    if (insertError || !data) {
      setError(insertError?.message ?? "Could not create the project.");
      return;
    }
    const row = data as Record<string, unknown>;
    onCreated({ ...row, company: Array.isArray(row.company) ? row.company[0] ?? null : row.company });
  }

  const label = "mb-1.5 block text-sm font-semibold text-slate-900";
  const field = "h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex justify-end bg-black/30" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div role="dialog" aria-label="Create a project" className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl sm:rounded-l-2xl">
        <div className="flex items-center justify-between bg-brand-olive-tint px-6 py-5 sm:rounded-tl-2xl">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">Create a project</h2>
            {company && <p className="mt-0.5 text-sm text-slate-600">For {company.name}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-600 hover:bg-white/60">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-6">
          {!company && (
            <div>
              <span className={label}>
                Company <span className="text-rose-600">*</span>
              </span>
              {chosenCompany ? (
                <div className="flex h-11 items-center justify-between rounded-lg border border-slate-300 px-3 text-sm">
                  <span className="font-medium text-slate-900">{chosenCompany.name}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setChosenCompany(null);
                      setContacts([]);
                      setContactId("");
                    }}
                    className="text-xs font-semibold text-brand-olive hover:underline"
                  >
                    Change
                  </button>
                </div>
              ) : (
                <div className="relative">
                  <input value={companySearch} onChange={(event) => setCompanySearch(event.target.value)} placeholder="Search companies" autoFocus className={field} />
                  {matches.length > 0 && (
                    <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                      {matches.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setChosenCompany(item);
                              setCompanySearch("");
                            }}
                            className="block w-full px-3 py-2 text-left text-sm text-slate-800 hover:bg-brand-cream"
                          >
                            {item.name}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {companySearch.trim() && matches.length === 0 && <p className="mt-1 text-xs text-slate-500">No company matches. Add it on Companies first.</p>}
                </div>
              )}
            </div>
          )}

          <label className="block">
            <span className={label}>
              Project name <span className="text-rose-600">*</span>
            </span>
            <input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Website rebuild" autoFocus={Boolean(company)} className={field} />
          </label>

          <div>
            <span className={label}>
              Project types <span className="text-rose-600">*</span> <span className="font-normal text-slate-500">(choose all that apply)</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {PROJECT_TYPES.map((option) => {
                const on = types.includes(option.value);
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setTypes((current) => (on ? current.filter((value) => value !== option.value) : [...current, option.value]))}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-left text-xs font-medium transition-colors ${
                      on ? "border-brand-olive bg-brand-olive text-white" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"
                    }`}
                  >
                    {on ? (
                      <svg className="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                    ) : (
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${option.dot}`} />
                    )}
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {(company || chosenCompany) && (
            <label className="block">
              <span className={label}>Primary contact</span>
              <select value={contactId} onChange={(event) => setContactId(event.target.value)} className={field}>
                <option value="">None</option>
                {contacts.map((contact) => (
                  <option key={contact.id} value={contact.id}>
                    {[contact.first_name, contact.last_name].filter(Boolean).join(" ") || "Unnamed contact"}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={label}>Status</span>
              <select value={status} onChange={(event) => setStatus(event.target.value)} className={field}>
                {PROJECT_STATUSES.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={label}>Value (AED)</span>
              <input value={value} onChange={(event) => setValue(event.target.value)} inputMode="decimal" placeholder="0" className={field} />
            </label>
            <label className="block">
              <span className={label}>Start date</span>
              <input type="date" value={start} onChange={(event) => setStart(event.target.value)} className={field} />
            </label>
            <label className="block">
              <span className={label}>Due date</span>
              <input type="date" value={due} onChange={(event) => setDue(event.target.value)} className={field} />
            </label>
          </div>

          <label className="block">
            <span className={label}>Pipeline</span>
            <select value={pipeline} onChange={(event) => setPipeline(event.target.value)} className={field}>
              <option value="">Not set</option>
              {["Sales", "Marketing", "Development", "Support"].map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className={label}>Description</span>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={4}
              placeholder="What the project covers"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
            />
          </label>

          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 px-6 py-4">
          <button type="button" onClick={onClose} className="rounded-full px-4 py-2 text-sm font-semibold text-brand-olive hover:bg-brand-olive-tint">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void create()}
            disabled={saving}
            className="rounded-full bg-brand-brown px-6 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
          >
            {saving ? "Creating..." : "Create"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
