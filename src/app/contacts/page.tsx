"use client";

import DualScrollX from "@/components/DualScrollX";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import RequireAdmin from "@/components/RequireAdmin";

type Contact = {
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
  company?: { id: string; name: string } | null;
};

type Company = { id: string; name: string };

type ColumnKey = "first_name" | "last_name" | "job_title" | "company" | "email" | "mobile" | "phone" | "is_primary" | "created_at";

const COLUMNS: { key: ColumnKey; label: string; width: string }[] = [
  { key: "first_name", label: "First name", width: "min-w-[140px]" },
  { key: "last_name", label: "Last name", width: "min-w-[140px]" },
  { key: "job_title", label: "Job title", width: "min-w-[170px]" },
  { key: "company", label: "Company", width: "min-w-[190px]" },
  { key: "email", label: "Email", width: "min-w-[220px]" },
  { key: "mobile", label: "Mobile", width: "min-w-[150px]" },
  { key: "phone", label: "Phone", width: "min-w-[150px]" },
  { key: "is_primary", label: "Primary", width: "min-w-[100px]" },
  { key: "created_at", label: "Added", width: "min-w-[120px]" },
];

type QuickFilter = "has_email" | "no_email" | "has_mobile" | "has_phone" | "recent";

const QUICK_FILTERS: { key: QuickFilter; label: string }[] = [
  { key: "has_email", label: "Has an email" },
  { key: "no_email", label: "Missing email" },
  { key: "has_mobile", label: "Has a mobile" },
  { key: "has_phone", label: "Has a phone" },
  { key: "recent", label: "Added in the last 30 days" },
];

type ViewTab = "all" | "primary" | "secondary";

const COLUMNS_STORAGE_KEY = "cream-people-columns";
const PAGE_SIZES = [25, 50, 100];
const RECENT_MS = 30 * 24 * 60 * 60 * 1000;

const EMPTY_CONTACT: Omit<Contact, "id" | "created_at"> = {
  company_id: "",
  first_name: "",
  last_name: "",
  email: null,
  phone: null,
  mobile: null,
  job_title: null,
  is_primary: false,
  notes: null,
  company: null,
};

function fullName(contact: Pick<Contact, "first_name" | "last_name">) {
  return [contact.first_name ?? "", contact.last_name ?? ""].join(" ").trim() || "Unnamed";
}

function formatDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function cellValue(contact: Contact, key: ColumnKey): string {
  switch (key) {
    case "company":
      return contact.company?.name ?? "";
    case "is_primary":
      return contact.is_primary ? "Yes" : "No";
    case "created_at":
      return formatDate(contact.created_at);
    default:
      return (contact[key] as string | null) ?? "";
  }
}

function readVisibleColumns(): ColumnKey[] {
  const fallback = COLUMNS.map((column) => column.key);
  try {
    const raw = window.localStorage.getItem(COLUMNS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const valid = Array.isArray(parsed) ? parsed.filter((key) => COLUMNS.some((column) => column.key === key)) : [];
    return valid.length > 0 ? (valid as ColumnKey[]) : fallback;
  } catch {
    return fallback;
  }
}

/** Minimal RFC 4180 CSV parser (quoted fields, escaped quotes, CRLF). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === "," || char === ";") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
}

function csvEscape(value: string) {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

const HEADER_ALIASES: Record<string, keyof typeof EMPTY_CONTACT | "company_name" | "full_name"> = {
  "first name": "first_name",
  firstname: "first_name",
  "last name": "last_name",
  lastname: "last_name",
  surname: "last_name",
  name: "full_name",
  "full name": "full_name",
  contact: "full_name",
  email: "email",
  "email address": "email",
  phone: "phone",
  telephone: "phone",
  landline: "phone",
  mobile: "mobile",
  "mobile number": "mobile",
  whatsapp: "mobile",
  "job title": "job_title",
  job_title: "job_title",
  title: "job_title",
  position: "job_title",
  company: "company_name",
  "company name": "company_name",
  notes: "notes",
};

type ImportRow = {
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  mobile: string | null;
  job_title: string | null;
  notes: string | null;
  company_name: string;
  company_id: string | null;
  duplicate: boolean;
};

export default function PeoplePage() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [view, setView] = useState<ViewTab>("all");
  const [search, setSearch] = useState("");
  const [companyFilter, setCompanyFilter] = useState("");
  const [quickFilters, setQuickFilters] = useState<QuickFilter[]>([]);
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  // Set when the "last 30 days" filter is switched on (kept out of render, which must stay pure).
  const [recentSince, setRecentSince] = useState(0);
  const [columnsMenuOpen, setColumnsMenuOpen] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState<ColumnKey[]>(() =>
    typeof window === "undefined" ? COLUMNS.map((column) => column.key) : readVisibleColumns(),
  );
  const [sort, setSort] = useState<{ key: ColumnKey | "name"; direction: "asc" | "desc" }>({ key: "name", direction: "asc" });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [editing, setEditing] = useState<(Omit<Contact, "id" | "created_at"> & { id?: string; created_at?: string | null }) | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<ImportRow[] | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let mounted = true;
    async function load() {
      const [contactsRes, companiesRes] = await Promise.all([
        supabaseClient
          .from("contacts")
          .select("id, company_id, first_name, last_name, email, phone, mobile, job_title, is_primary, notes, created_at, company:companies(id, name)")
          .order("first_name"),
        supabaseClient.from("companies").select("id, name").order("name"),
      ]);
      if (!mounted) return;
      if (contactsRes.error) setLoadError(contactsRes.error.message);
      const rows = (contactsRes.data ?? []) as unknown as Array<Contact & { company: Company | Company[] | null }>;
      setContacts(rows.map((row) => ({ ...row, company: Array.isArray(row.company) ? row.company[0] ?? null : row.company })));
      setCompanies((companiesRes.data ?? []) as Company[]);
      setLoading(false);
      // /contacts?edit=<id> (for example from a project page) opens that person's edit panel straight away.
      const editId = new URLSearchParams(window.location.search).get("edit");
      const target = editId ? rows.find((row) => row.id === editId) : null;
      if (target) {
        const { company: _company, ...fields } = { ...target, company: Array.isArray(target.company) ? target.company[0] ?? null : target.company };
        void _company;
        setEditing({ ...fields });
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  function persistColumns(next: ColumnKey[]) {
    setVisibleColumns(next);
    try {
      window.localStorage.setItem(COLUMNS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Column choice still applies for this visit.
    }
  }

  function resetPaging() {
    setPage(1);
    setSelected(new Set());
  }

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const rows = contacts.filter((contact) => {
      if (view === "primary" && !contact.is_primary) return false;
      if (view === "secondary" && contact.is_primary) return false;
      if (companyFilter && contact.company_id !== companyFilter) return false;
      for (const filter of quickFilters) {
        if (filter === "has_email" && !contact.email) return false;
        if (filter === "no_email" && contact.email) return false;
        if (filter === "has_mobile" && !contact.mobile) return false;
        if (filter === "has_phone" && !contact.phone) return false;
        if (filter === "recent" && (!contact.created_at || new Date(contact.created_at).getTime() < recentSince)) return false;
      }
      if (!term) return true;
      return [fullName(contact), contact.email, contact.job_title, contact.company?.name, contact.mobile, contact.phone]
        .some((value) => value?.toLowerCase().includes(term));
    });

    const factor = sort.direction === "asc" ? 1 : -1;
    return rows.sort((a, b) => {
      if (sort.key === "created_at") {
        return factor * ((new Date(a.created_at ?? 0).getTime() || 0) - (new Date(b.created_at ?? 0).getTime() || 0));
      }
      const left = sort.key === "name" ? fullName(a) : cellValue(a, sort.key);
      const right = sort.key === "name" ? fullName(b) : cellValue(b, sort.key);
      if (!left && right) return 1;
      if (left && !right) return -1;
      return factor * left.localeCompare(right, undefined, { sensitivity: "base" });
    });
  }, [contacts, view, companyFilter, quickFilters, search, sort, recentSince]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const allOnPageSelected = pageRows.length > 0 && pageRows.every((contact) => selected.has(contact.id));
  const columns = COLUMNS.filter((column) => visibleColumns.includes(column.key));
  const counts = {
    all: contacts.length,
    primary: contacts.filter((contact) => contact.is_primary).length,
    secondary: contacts.filter((contact) => !contact.is_primary).length,
  };

  function toggleSort(key: ColumnKey | "name") {
    setSort((previous) =>
      previous.key === key ? { key, direction: previous.direction === "asc" ? "desc" : "asc" } : { key, direction: "asc" },
    );
  }

  function togglePageSelection() {
    setSelected((previous) => {
      const next = new Set(previous);
      if (allOnPageSelected) pageRows.forEach((contact) => next.delete(contact.id));
      else pageRows.forEach((contact) => next.add(contact.id));
      return next;
    });
  }

  function toggleOne(id: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function exportCsv(rows: Contact[]) {
    const header = ["Contact", ...COLUMNS.map((column) => column.label), "Notes"];
    const lines = [header, ...rows.map((contact) => [fullName(contact), ...COLUMNS.map((column) => cellValue(contact, column.key)), contact.notes ?? ""])];
    const csv = lines.map((line) => line.map(csvEscape).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `people-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function saveContact() {
    if (!editing) return;
    if (!editing.first_name.trim() || !editing.company_id) {
      setSaveError("First name and company are required.");
      return;
    }
    setSaving(true);
    setSaveError(null);
    const payload = {
      company_id: editing.company_id,
      first_name: editing.first_name.trim(),
      last_name: editing.last_name.trim(),
      email: editing.email?.trim() || null,
      phone: editing.phone?.trim() || null,
      mobile: editing.mobile?.trim() || null,
      job_title: editing.job_title?.trim() || null,
      is_primary: editing.is_primary,
      notes: editing.notes?.trim() || null,
    };
    const company = companies.find((item) => item.id === payload.company_id) ?? null;

    if (editing.id) {
      const { error } = await supabaseClient.from("contacts").update(payload).eq("id", editing.id);
      if (error) {
        setSaveError(error.message);
      } else {
        const id = editing.id;
        setContacts((previous) => previous.map((contact) => (contact.id === id ? { ...contact, ...payload, company } : contact)));
        setEditing(null);
      }
    } else {
      const { data, error } = await supabaseClient.from("contacts").insert(payload).select("id, created_at").single();
      if (error || !data) {
        setSaveError(error?.message ?? "Could not create the contact.");
      } else {
        setContacts((previous) => [{ ...payload, id: data.id as string, created_at: data.created_at as string, company }, ...previous]);
        setEditing(null);
      }
    }
    setSaving(false);
  }

  async function handleImportFile(file: File) {
    setImportError(null);
    setImportResult(null);
    const rows = parseCsv(await file.text());
    if (rows.length < 2) {
      setImportError("The file has no rows to import.");
      return;
    }
    const header = rows[0].map((cell) => HEADER_ALIASES[cell.trim().toLowerCase().replace(/^\ufeff/, "")] ?? null);
    if (!header.includes("first_name") && !header.includes("full_name")) {
      setImportError("Add a First name (or Name) column, plus Last name, Email, Mobile, Phone, Job title and Company.");
      return;
    }
    const companyByName = new Map(companies.map((company) => [company.name.trim().toLowerCase(), company.id]));
    const existingEmails = new Set(contacts.map((contact) => contact.email?.toLowerCase()).filter(Boolean));

    const parsed: ImportRow[] = rows.slice(1).map((cells) => {
      const record: Record<string, string> = {};
      header.forEach((key, index) => {
        if (key) record[key] = (cells[index] ?? "").trim();
      });
      let first = record.first_name ?? "";
      let last = record.last_name ?? "";
      if (!first && record.full_name) {
        const [head, ...rest] = record.full_name.split(/\s+/);
        first = head ?? "";
        last = last || rest.join(" ");
      }
      const email = record.email?.toLowerCase() || null;
      const companyName = record.company_name ?? "";
      return {
        first_name: first,
        last_name: last,
        email,
        phone: record.phone || null,
        mobile: record.mobile || null,
        job_title: record.job_title || null,
        notes: record.notes || null,
        company_name: companyName,
        company_id: companyName ? companyByName.get(companyName.toLowerCase()) ?? null : companyFilter || null,
        duplicate: Boolean(email && existingEmails.has(email)),
      };
    }).filter((row) => row.first_name);

    setImportRows(parsed);
  }

  async function runImport() {
    if (!importRows) return;
    const ready = importRows.filter((row) => row.company_id && !row.duplicate);
    if (ready.length === 0) return;
    setImporting(true);
    setImportError(null);
    const inserted: Contact[] = [];
    for (let start = 0; start < ready.length; start += 200) {
      const batch = ready.slice(start, start + 200).map((row) => ({
        company_id: row.company_id as string,
        first_name: row.first_name,
        last_name: row.last_name,
        email: row.email,
        phone: row.phone,
        mobile: row.mobile,
        job_title: row.job_title,
        notes: row.notes,
        is_primary: false,
      }));
      const { data, error } = await supabaseClient
        .from("contacts")
        .insert(batch)
        .select("id, company_id, first_name, last_name, email, phone, mobile, job_title, is_primary, notes, created_at");
      if (error) {
        setImportError(`Stopped after ${inserted.length} contacts: ${error.message}`);
        break;
      }
      for (const row of (data ?? []) as Contact[]) {
        inserted.push({ ...row, company: companies.find((company) => company.id === row.company_id) ?? null });
      }
    }
    setContacts((previous) => [...inserted, ...previous]);
    const skipped = importRows.length - inserted.length;
    setImportResult(`Imported ${inserted.length} contact${inserted.length === 1 ? "" : "s"}${skipped ? `, skipped ${skipped}` : ""}.`);
    setImportRows(null);
    setImporting(false);
  }

  const importSummary = importRows
    ? {
        ready: importRows.filter((row) => row.company_id && !row.duplicate).length,
        duplicates: importRows.filter((row) => row.duplicate).length,
        unmatched: importRows.filter((row) => !row.company_id && !row.duplicate),
      }
    : null;

  const sortIndicator = (key: ColumnKey | "name") => (sort.key === key ? (sort.direction === "asc" ? " ↑" : " ↓") : "");

  return (
    <RequireAdmin>
      <div className="space-y-4">
        {/* Title */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <h1 className="text-2xl font-semibold text-slate-900">People</h1>
            <span className="text-lg text-slate-400">{loading ? "" : contacts.length.toLocaleString("en-GB")}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSaveError(null);
                setEditing({ ...EMPTY_CONTACT, company_id: companyFilter });
              }}
              className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50"
            >
              Create a contact
            </button>
            <button
              type="button"
              onClick={() => {
                setImportOpen(true);
                setImportRows(null);
                setImportError(null);
                setImportResult(null);
              }}
              className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
            >
              Import contacts
            </button>
          </div>
        </div>

        {/* View tabs */}
        <div className="flex gap-1 border-b border-slate-200">
          {([
            ["all", "All people"],
            ["primary", "Primary"],
            ["secondary", "Secondary"],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setView(key);
                resetPaging();
              }}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${
                view === key ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {label} <span className="text-slate-400">{counts[key]}</span>
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={companyFilter}
            onChange={(event) => {
              setCompanyFilter(event.target.value);
              resetPaging();
            }}
            className="h-9 max-w-64 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900"
            aria-label="Filter by company"
          >
            <option value="">All companies</option>
            {companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name}
              </option>
            ))}
          </select>
          <div className="relative">
            <button
              type="button"
              onClick={() => setFilterMenuOpen((open) => !open)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 hover:bg-slate-50"
            >
              Add filter ▾
            </button>
            {filterMenuOpen && (
              <div className="absolute left-0 top-10 z-20 w-60 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
                {QUICK_FILTERS.map((filter) => {
                  const active = quickFilters.includes(filter.key);
                  return (
                    <button
                      key={filter.key}
                      type="button"
                      onClick={() => {
                        if (filter.key === "recent" && !active) setRecentSince(Date.now() - RECENT_MS);
                        setQuickFilters((previous) => (active ? previous.filter((key) => key !== filter.key) : [...previous, filter.key]));
                        resetPaging();
                        setFilterMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                    >
                      {filter.label}
                      {active && <span className="text-brand-olive">✓</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {quickFilters.map((key) => (
            <span key={key} className="inline-flex items-center gap-1 rounded-full bg-brand-olive-tint px-3 py-1 text-xs font-medium text-brand-brown">
              {QUICK_FILTERS.find((filter) => filter.key === key)?.label}
              <button
                type="button"
                aria-label="Remove filter"
                onClick={() => {
                  setQuickFilters((previous) => previous.filter((value) => value !== key));
                  resetPaging();
                }}
                className="ml-1 text-brand-muted hover:text-brand-brown"
              >
                ×
              </button>
            </span>
          ))}
        </div>

        {/* Count, columns, search */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-sm text-slate-500">
            {selected.size > 0 ? (
              <>
                <span className="font-medium text-slate-900">{selected.size} selected</span>
                <button
                  type="button"
                  onClick={() => exportCsv(contacts.filter((contact) => selected.has(contact.id)))}
                  className="font-semibold text-brand-olive hover:underline"
                >
                  Export CSV
                </button>
                <button type="button" onClick={() => setSelected(new Set())} className="hover:underline">
                  Clear
                </button>
              </>
            ) : (
              <>
                <span>
                  {filtered.length.toLocaleString("en-GB")} {filtered.length === 1 ? "contact" : "contacts"}
                </span>
                {filtered.length > 0 && (
                  <button type="button" onClick={() => exportCsv(filtered)} className="font-semibold text-brand-olive hover:underline">
                    Export CSV
                  </button>
                )}
              </>
            )}
          </div>
          <div className="flex items-center gap-3">
            <div className="relative">
              <button
                type="button"
                onClick={() => setColumnsMenuOpen((open) => !open)}
                className="text-sm font-semibold text-brand-olive hover:underline"
              >
                Customise columns
              </button>
              {columnsMenuOpen && (
                <div className="absolute right-0 top-7 z-20 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                  {COLUMNS.map((column) => (
                    <label key={column.key} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                      <input
                        type="checkbox"
                        checked={visibleColumns.includes(column.key)}
                        onChange={(event) =>
                          persistColumns(
                            event.target.checked
                              ? COLUMNS.map((item) => item.key).filter((key) => key === column.key || visibleColumns.includes(key))
                              : visibleColumns.filter((key) => key !== column.key),
                          )
                        }
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      {column.label}
                    </label>
                  ))}
                </div>
              )}
            </div>
            <div className="relative">
              <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.35-4.35" />
              </svg>
              <input
                type="search"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  resetPaging();
                }}
                placeholder="Search"
                className="h-9 w-64 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-olive focus:outline-none"
              />
            </div>
          </div>
        </div>

        {loadError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{loadError}</p>}

        {/* Table */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <DualScrollX>
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 border-b border-r border-slate-200 bg-white px-4 py-3 text-left">
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={allOnPageSelected}
                        onChange={togglePageSelection}
                        aria-label="Select all on this page"
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      <button type="button" onClick={() => toggleSort("name")} className="text-xs font-semibold uppercase tracking-wide text-slate-900">
                        Contact{sortIndicator("name")}
                      </button>
                    </div>
                  </th>
                  {columns.map((column) => (
                    <th key={column.key} className={`${column.width} border-b border-slate-200 px-4 py-3 text-left`}>
                      <button
                        type="button"
                        onClick={() => toggleSort(column.key)}
                        className="whitespace-nowrap text-xs font-semibold uppercase tracking-wide text-slate-500 hover:text-slate-900"
                      >
                        {column.label}
                        {sortIndicator(column.key)}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 8 }, (_, index) => (
                    <tr key={index}>
                      <td colSpan={columns.length + 1} className="border-b border-slate-100 px-4 py-3">
                        <div className="h-5 animate-pulse rounded bg-slate-100" />
                      </td>
                    </tr>
                  ))
                ) : pageRows.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length + 1} className="px-4 py-12 text-center text-sm text-slate-500">
                      No contacts match. Try clearing the search or filters.
                    </td>
                  </tr>
                ) : (
                  pageRows.map((contact) => {
                    const isSelected = selected.has(contact.id);
                    return (
                      <tr key={contact.id} className={`group ${isSelected ? "bg-brand-cream/60" : "hover:bg-slate-50"}`}>
                        <td className={`sticky left-0 z-10 min-w-[240px] border-b border-r border-slate-200 px-4 py-3 ${isSelected ? "bg-brand-cream" : "bg-white group-hover:bg-slate-50"}`}>
                          <div className="flex items-center gap-3">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleOne(contact.id)}
                              aria-label={`Select ${fullName(contact)}`}
                              className="h-4 w-4 rounded border-slate-300"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setSaveError(null);
                                setEditing({ ...contact });
                              }}
                              className="truncate text-left font-medium text-slate-900 underline decoration-slate-300 underline-offset-2 hover:decoration-slate-900"
                            >
                              {fullName(contact)}
                            </button>
                          </div>
                        </td>
                        {columns.map((column) => (
                          <td key={column.key} className="max-w-[260px] truncate border-b border-slate-100 px-4 py-3 text-slate-700">
                            {column.key === "company" && contact.company ? (
                              <Link href={`/companies/${contact.company.id}`} className="hover:text-brand-olive hover:underline">
                                {contact.company.name}
                              </Link>
                            ) : column.key === "email" && contact.email ? (
                              <a href={`mailto:${contact.email}`} className="hover:text-brand-olive hover:underline">
                                {contact.email}
                              </a>
                            ) : column.key === "is_primary" ? (
                              contact.is_primary ? (
                                <span className="rounded-full bg-brand-olive-tint px-2 py-0.5 text-xs font-semibold text-brand-brown">Primary</span>
                              ) : null
                            ) : (
                              cellValue(contact, column.key)
                            )}
                          </td>
                        ))}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </DualScrollX>

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
            <label className="flex items-center gap-2">
              Rows per page
              <select
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  resetPaging();
                }}
                className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900"
              >
                {PAGE_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-center gap-3">
              <span>
                {filtered.length === 0
                  ? "0"
                  : `${((currentPage - 1) * pageSize + 1).toLocaleString("en-GB")}–${Math.min(currentPage * pageSize, filtered.length).toLocaleString("en-GB")}`}{" "}
                of {filtered.length.toLocaleString("en-GB")}
              </span>
              <button
                type="button"
                onClick={() => setPage(currentPage - 1)}
                disabled={currentPage <= 1}
                className="rounded-lg border border-slate-300 px-3 py-1 font-medium hover:bg-slate-50 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setPage(currentPage + 1)}
                disabled={currentPage >= totalPages}
                className="rounded-lg border border-slate-300 px-3 py-1 font-medium hover:bg-slate-50 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Create / edit contact (portalled so it sits above the app header) */}
      {editing && createPortal(
        <div className="fixed inset-0 z-[99999] flex justify-end bg-black/30" onClick={(event) => event.target === event.currentTarget && setEditing(null)}>
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-lg font-semibold text-slate-900">{editing.id ? fullName(editing) : "Create a contact"}</h2>
              <button type="button" onClick={() => setEditing(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close">
                ×
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              <div className="grid grid-cols-2 gap-3">
                <Field label="First name *" value={editing.first_name} onChange={(value) => setEditing({ ...editing, first_name: value })} />
                <Field label="Last name" value={editing.last_name} onChange={(value) => setEditing({ ...editing, last_name: value })} />
              </div>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">Company *</span>
                <select
                  value={editing.company_id}
                  onChange={(event) => setEditing({ ...editing, company_id: event.target.value })}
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
              <Field label="Job title" value={editing.job_title ?? ""} onChange={(value) => setEditing({ ...editing, job_title: value })} />
              <Field label="Email" type="email" value={editing.email ?? ""} onChange={(value) => setEditing({ ...editing, email: value })} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Mobile" type="tel" value={editing.mobile ?? ""} onChange={(value) => setEditing({ ...editing, mobile: value })} />
                <Field label="Phone" type="tel" value={editing.phone ?? ""} onChange={(value) => setEditing({ ...editing, phone: value })} />
              </div>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">Notes</span>
                <textarea
                  value={editing.notes ?? ""}
                  onChange={(event) => setEditing({ ...editing, notes: event.target.value })}
                  rows={4}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
                />
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={editing.is_primary}
                  onChange={(event) => setEditing({ ...editing, is_primary: event.target.checked })}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Primary contact for this company
              </label>
              {editing.created_at && <p className="text-xs text-slate-400">Added {formatDate(editing.created_at)}</p>}
              {saveError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{saveError}</p>}
            </div>
            <div className="flex flex-row-reverse justify-end gap-2 border-t border-slate-200 px-6 py-4">
              <button type="button" onClick={() => setEditing(null)} className="rounded-full px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void saveContact()}
                disabled={saving}
                className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {saving ? "Saving…" : editing.id ? "Save" : "Create contact"}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Import */}
      {importOpen && createPortal(
        <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">Import contacts</h2>
              <button type="button" onClick={() => setImportOpen(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close">
                ×
              </button>
            </div>
            <p className="text-sm text-slate-600">
              Upload a CSV with these columns: First name, Last name, Email, Mobile, Phone, Job title, Company. The company must match an
              existing company name in Cream. Contacts whose email is already in Cream are skipped.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void handleImportFile(file);
                event.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 w-full rounded-xl border-2 border-dashed border-slate-300 px-4 py-6 text-sm font-semibold text-slate-700 hover:border-brand-olive hover:text-brand-olive"
            >
              Choose a CSV file
            </button>

            {importSummary && (
              <div className="mt-4 space-y-2 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
                <p>
                  <strong>{importSummary.ready}</strong> ready to import
                  {importSummary.duplicates > 0 && <> · {importSummary.duplicates} already in Cream (skipped)</>}
                </p>
                {importSummary.unmatched.length > 0 && (
                  <p className="text-amber-700">
                    {importSummary.unmatched.length} with no matching company (skipped):{" "}
                    {[...new Set(importSummary.unmatched.map((row) => row.company_name || "no company"))].slice(0, 6).join(", ")}
                    {importSummary.unmatched.length > 6 ? "…" : ""}
                  </p>
                )}
              </div>
            )}
            {importError && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{importError}</p>}
            {importResult && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{importResult}</p>}

            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setImportOpen(false)} className="rounded-full px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
                {importResult ? "Done" : "Cancel"}
              </button>
              {importSummary && importSummary.ready > 0 && (
                <button
                  type="button"
                  onClick={() => void runImport()}
                  disabled={importing}
                  className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  {importing ? "Importing…" : `Import ${importSummary.ready}`}
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </RequireAdmin>
  );
}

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
