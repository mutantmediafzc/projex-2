"use client";

import DualScrollX from "@/components/DualScrollX";
import SearchSelect from "@/components/SearchSelect";
import { syncToBrevo } from "@/lib/brevoSyncClient";
import { INDUSTRIES } from "@/lib/industries";
import { COUNTRY_NAMES } from "@/lib/countries";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import { supabaseClient } from "@/lib/supabaseClient";
import RequireAdmin from "@/components/RequireAdmin";
import MergeCompaniesModal from "@/components/MergeCompaniesModal";

type CompanyRow = {
  id: string;
  name: string;
  legal_name: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  industry: string | null;
  size: string | null;
  town: string | null;
  country: string | null;
  trn: string | null;
  created_at: string | null;
  logo_url: string | null;
};

type ContactLite = { id: string; company_id: string; first_name: string | null; last_name: string | null };

type ColumnKey = "phone" | "industry" | "domain" | "contacts" | "email" | "town" | "country" | "size" | "trn" | "created_at";

const COLUMNS: { key: ColumnKey; label: string; width: string; sortable: boolean }[] = [
  { key: "phone", label: "Phone number", width: "min-w-[160px]", sortable: true },
  { key: "industry", label: "Sector", width: "min-w-[150px]", sortable: true },
  { key: "domain", label: "Domain", width: "min-w-[190px]", sortable: true },
  { key: "contacts", label: "Associated contacts", width: "min-w-[340px]", sortable: true },
  { key: "email", label: "Email", width: "min-w-[220px]", sortable: true },
  { key: "town", label: "City", width: "min-w-[120px]", sortable: true },
  { key: "country", label: "Country", width: "min-w-[120px]", sortable: true },
  { key: "size", label: "Size", width: "min-w-[100px]", sortable: true },
  { key: "trn", label: "TRN", width: "min-w-[160px]", sortable: true },
  { key: "created_at", label: "Created", width: "min-w-[120px]", sortable: true },
];

const DEFAULT_COLUMNS: ColumnKey[] = ["phone", "industry", "domain", "contacts", "email", "town", "created_at"];

type QuickFilter = "has_website" | "no_website" | "has_phone" | "no_contacts" | "has_contacts" | "no_trn" | "recent";

const QUICK_FILTERS: { key: QuickFilter; label: string }[] = [
  { key: "has_contacts", label: "Has contacts" },
  { key: "no_contacts", label: "No contacts" },
  { key: "has_website", label: "Has a website" },
  { key: "no_website", label: "Missing website" },
  { key: "has_phone", label: "Has a phone number" },
  { key: "no_trn", label: "Missing TRN" },
  { key: "recent", label: "Created in the last 30 days" },
];

const SIZES = ["1-10", "11-50", "51-200", "201-500", "500+"];
const COLUMNS_STORAGE_KEY = "cream-companies-columns";
const PAGE_SIZES = [25, 50, 100];
const RECENT_MS = 30 * 24 * 60 * 60 * 1000;
const COMPANY_COLUMNS = "id, name, legal_name, website, email, phone, industry, size, town, country, trn, created_at, logo_url";

type CompanyDraft = {
  name: string;
  legal_name: string;
  website: string;
  email: string;
  phone: string;
  industry: string;
  size: string;
  town: string;
  country: string;
  street_address: string;
  postal_code: string;
  trn: string;
  notes: string;
};

const EMPTY_DRAFT: CompanyDraft = {
  name: "",
  legal_name: "",
  website: "",
  email: "",
  phone: "",
  industry: "",
  size: "",
  town: "",
  country: "",
  street_address: "",
  postal_code: "",
  trn: "",
  notes: "",
};

function domainOf(website: string | null) {
  if (!website) return "";
  const trimmed = website.trim();
  try {
    return new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`).hostname.replace(/^www\./, "");
  } catch {
    return trimmed;
  }
}

function formatDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function contactName(contact: ContactLite) {
  return [contact.first_name ?? "", contact.last_name ?? ""].join(" ").trim() || "Unnamed";
}

function readVisibleColumns(): ColumnKey[] {
  try {
    const raw = window.localStorage.getItem(COLUMNS_STORAGE_KEY);
    if (!raw) return DEFAULT_COLUMNS;
    const parsed = JSON.parse(raw);
    const valid = Array.isArray(parsed) ? parsed.filter((key) => COLUMNS.some((column) => column.key === key)) : [];
    return valid.length > 0 ? (valid as ColumnKey[]) : DEFAULT_COLUMNS;
  } catch {
    return DEFAULT_COLUMNS;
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

const HEADER_ALIASES: Record<string, keyof CompanyDraft> = {
  name: "name",
  company: "name",
  "company name": "name",
  "legal name": "legal_name",
  website: "website",
  domain: "website",
  url: "website",
  email: "email",
  phone: "phone",
  "phone number": "phone",
  industry: "industry",
  sector: "industry",
  size: "size",
  city: "town",
  town: "town",
  country: "country",
  address: "street_address",
  "street address": "street_address",
  "postal code": "postal_code",
  trn: "trn",
  notes: "notes",
};

export default function CompaniesPage() {
  // Exporting companies is for Owners only.
  const { isOwner } = useUserRole();
  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [contacts, setContacts] = useState<ContactLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [industryFilter, setIndustryFilter] = useState("");
  const [quickFilters, setQuickFilters] = useState<QuickFilter[]>([]);
  const [recentSince, setRecentSince] = useState(0);
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [columnsMenuOpen, setColumnsMenuOpen] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState<ColumnKey[]>(() =>
    typeof window === "undefined" ? DEFAULT_COLUMNS : readVisibleColumns(),
  );
  const [sort, setSort] = useState<{ key: ColumnKey | "name"; direction: "asc" | "desc" }>({ key: "created_at", direction: "desc" });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [showMergeModal, setShowMergeModal] = useState(false);

  const [draft, setDraft] = useState<CompanyDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<CompanyDraft[] | null>(null);
  const [importDuplicates, setImportDuplicates] = useState(0);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let mounted = true;
    async function load() {
      const [companiesRes, contactsRes] = await Promise.all([
        supabaseClient.from("companies").select(COMPANY_COLUMNS).order("created_at", { ascending: false }),
        supabaseClient.from("contacts").select("id, company_id, first_name, last_name").order("first_name"),
      ]);
      if (!mounted) return;
      if (companiesRes.error) setLoadError(companiesRes.error.message);
      setCompanies((companiesRes.data ?? []) as CompanyRow[]);
      setContacts((contactsRes.data ?? []) as ContactLite[]);
      setLoading(false);
    }
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  const contactsByCompany = useMemo(() => {
    const map = new Map<string, ContactLite[]>();
    for (const contact of contacts) {
      const list = map.get(contact.company_id) ?? [];
      list.push(contact);
      map.set(contact.company_id, list);
    }
    return map;
  }, [contacts]);

  const industries = useMemo(
    () => [...new Set(companies.map((company) => company.industry).filter((value): value is string => Boolean(value)))].sort(),
    [companies],
  );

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

  function sortValue(company: CompanyRow, key: ColumnKey | "name"): string | number {
    switch (key) {
      case "name":
        return company.name;
      case "domain":
        return domainOf(company.website);
      case "contacts":
        return contactsByCompany.get(company.id)?.length ?? 0;
      case "created_at":
        return new Date(company.created_at ?? 0).getTime() || 0;
      default:
        return (company[key] as string | null) ?? "";
    }
  }

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const rows = companies.filter((company) => {
      if (industryFilter && company.industry !== industryFilter) return false;
      const contactCount = contactsByCompany.get(company.id)?.length ?? 0;
      for (const filter of quickFilters) {
        if (filter === "has_website" && !company.website) return false;
        if (filter === "no_website" && company.website) return false;
        if (filter === "has_phone" && !company.phone) return false;
        if (filter === "has_contacts" && contactCount === 0) return false;
        if (filter === "no_contacts" && contactCount > 0) return false;
        if (filter === "no_trn" && company.trn) return false;
        if (filter === "recent" && (!company.created_at || new Date(company.created_at).getTime() < recentSince)) return false;
      }
      if (!term) return true;
      return [company.name, company.legal_name, company.website, company.email, company.industry, company.town, company.country]
        .some((value) => value?.toLowerCase().includes(term));
    });

    const factor = sort.direction === "asc" ? 1 : -1;
    return rows.sort((a, b) => {
      const left = sortValue(a, sort.key);
      const right = sortValue(b, sort.key);
      if (typeof left === "number" && typeof right === "number") return factor * (left - right);
      const l = String(left);
      const r = String(right);
      if (!l && r) return 1;
      if (l && !r) return -1;
      return factor * l.localeCompare(r, undefined, { sensitivity: "base" });
    });
    // sortValue only reads contactsByCompany, which is listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companies, contactsByCompany, industryFilter, quickFilters, recentSince, search, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const allOnPageSelected = pageRows.length > 0 && pageRows.every((company) => selected.has(company.id));
  const columns = COLUMNS.filter((column) => visibleColumns.includes(column.key));

  function toggleSort(key: ColumnKey | "name") {
    setSort((previous) =>
      previous.key === key ? { key, direction: previous.direction === "asc" ? "desc" : "asc" } : { key, direction: "asc" },
    );
  }

  function togglePageSelection() {
    setSelected((previous) => {
      const next = new Set(previous);
      if (allOnPageSelected) pageRows.forEach((company) => next.delete(company.id));
      else pageRows.forEach((company) => next.add(company.id));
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

  function exportCsv(rows: CompanyRow[]) {
    const header = ["Company name", "Legal name", "Phone", "Sector", "Website", "Email", "City", "Country", "Size", "TRN", "Contacts", "Created"];
    const lines = [
      header,
      ...rows.map((company) => [
        company.name,
        company.legal_name ?? "",
        company.phone ?? "",
        company.industry ?? "",
        company.website ?? "",
        company.email ?? "",
        company.town ?? "",
        company.country ?? "",
        company.size ?? "",
        company.trn ?? "",
        (contactsByCompany.get(company.id) ?? []).map(contactName).join("; "),
        formatDate(company.created_at),
      ]),
    ];
    const csv = lines.map((line) => line.map(csvEscape).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `companies-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function creator() {
    const { data } = await supabaseClient.auth.getUser();
    const user = data?.user ?? null;
    if (!user) return { created_by_user_id: null, created_by: null };
    const meta = (user.user_metadata || {}) as Record<string, unknown>;
    const full = [meta["first_name"], meta["last_name"]].filter(Boolean).join(" ").trim();
    return { created_by_user_id: user.id, created_by: full || user.email || null };
  }

  function toInsert(company: CompanyDraft) {
    const clean = (value: string) => value.trim() || null;
    return {
      name: company.name.trim(),
      legal_name: clean(company.legal_name),
      website: clean(company.website),
      email: clean(company.email),
      phone: clean(company.phone),
      industry: clean(company.industry),
      size: clean(company.size),
      town: clean(company.town),
      country: clean(company.country),
      street_address: clean(company.street_address),
      postal_code: clean(company.postal_code),
      trn: clean(company.trn),
      notes: clean(company.notes),
    };
  }

  async function createCompany() {
    if (!draft) return;
    if (!draft.name.trim()) {
      setSaveError("Company name is required.");
      return;
    }
    const duplicate = companies.find((company) => company.name.trim().toLowerCase() === draft.name.trim().toLowerCase());
    if (duplicate) {
      setSaveError(`"${duplicate.name}" already exists in Cream.`);
      return;
    }
    setSaving(true);
    setSaveError(null);
    const { data, error } = await supabaseClient
      .from("companies")
      .insert({ ...toInsert(draft), ...(await creator()) })
      .select(COMPANY_COLUMNS)
      .single();
    if (error || !data) {
      setSaveError(error?.message ?? "Could not create the company.");
    } else {
      setCompanies((previous) => [data as CompanyRow, ...previous]);
      setDraft(null);
      void syncToBrevo({ companyId: (data as CompanyRow).id });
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
    if (!header.includes("name")) {
      setImportError("Add a Company name column, plus any of Website, Email, Phone, Sector, City, Country, Size, TRN.");
      return;
    }
    const existing = new Set(companies.map((company) => company.name.trim().toLowerCase()));
    const seen = new Set<string>();
    let duplicates = 0;
    const parsed: CompanyDraft[] = [];
    for (const cells of rows.slice(1)) {
      const record: CompanyDraft = { ...EMPTY_DRAFT };
      header.forEach((key, index) => {
        if (key) record[key] = (cells[index] ?? "").trim();
      });
      const key = record.name.toLowerCase();
      if (!key) continue;
      if (existing.has(key) || seen.has(key)) {
        duplicates += 1;
        continue;
      }
      seen.add(key);
      parsed.push(record);
    }
    setImportDuplicates(duplicates);
    setImportRows(parsed);
  }

  async function runImport() {
    if (!importRows || importRows.length === 0) return;
    setImporting(true);
    setImportError(null);
    const by = await creator();
    const inserted: CompanyRow[] = [];
    for (let start = 0; start < importRows.length; start += 200) {
      const batch = importRows.slice(start, start + 200).map((row) => ({ ...toInsert(row), ...by }));
      const { data, error } = await supabaseClient.from("companies").insert(batch).select(COMPANY_COLUMNS);
      if (error) {
        setImportError(`Stopped after ${inserted.length} companies: ${error.message}`);
        break;
      }
      inserted.push(...((data ?? []) as CompanyRow[]));
    }
    setCompanies((previous) => [...inserted, ...previous]);
    void (async () => {
      for (const company of inserted) await syncToBrevo({ companyId: company.id });
    })();
    setImportResult(
      `Imported ${inserted.length} compan${inserted.length === 1 ? "y" : "ies"}${importDuplicates ? `, skipped ${importDuplicates} already in Cream` : ""}.`,
    );
    setImportRows(null);
    setImporting(false);
  }

  const sortIcon = (key: ColumnKey | "name") => (
    <svg className={`h-3.5 w-3.5 ${sort.key === key ? "text-brand-brown" : "text-slate-400"}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {sort.key !== key ? (
        <path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4" />
      ) : sort.direction === "asc" ? (
        <path d="M12 19V5M5 12l7-7 7 7" />
      ) : (
        <path d="M12 5v14M19 12l-7 7-7-7" />
      )}
    </svg>
  );

  const selectedCompanies = companies.filter((company) => selected.has(company.id));

  return (
    <RequireAdmin>
      <div className="space-y-4">
        {/* Title */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold text-slate-900">Companies</h1>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setImportOpen(true);
                setImportRows(null);
                setImportError(null);
                setImportResult(null);
              }}
              className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50"
            >
              Import companies
            </button>
            <button
              type="button"
              onClick={() => {
                setSaveError(null);
                setDraft({ ...EMPTY_DRAFT, industry: industryFilter });
              }}
              className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
            >
              Create company
            </button>
          </div>
        </div>

        {/* View tab */}
        <div className="flex gap-1 border-b border-slate-200">
          <span className="-mb-px border-b-2 border-brand-olive px-3 py-2 text-sm font-medium text-brand-olive">All companies</span>
        </div>

        {/* Filter bar */}
        <div className="rounded-xl bg-slate-100/80 p-2">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-2.5">
            <select
              value={industryFilter}
              onChange={(event) => {
                setIndustryFilter(event.target.value);
                resetPaging();
              }}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-sm font-medium text-slate-900"
              aria-label="Filter by sector"
            >
              <option value="">All sectors</option>
              {industries.map((industry) => (
                <option key={industry} value={industry}>
                  {industry}
                </option>
              ))}
            </select>
            <div className="relative">
              <button
                type="button"
                onClick={() => setFilterMenuOpen((open) => !open)}
                className="h-8 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 hover:bg-slate-50"
              >
                Add filter ▾
              </button>
              {filterMenuOpen && (
                <div className="absolute left-0 top-9 z-20 w-60 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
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
        </div>

        {/* Count, actions, columns, search */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-sm">
            {selected.size > 0 ? (
              <>
                <span className="rounded-full bg-brand-olive-tint px-2.5 py-0.5 font-medium text-brand-brown">{selected.size} selected</span>
                {selected.size >= 2 && (
                  <button type="button" onClick={() => setShowMergeModal(true)} className="font-semibold text-brand-olive hover:underline">
                    Merge
                  </button>
                )}
                {isOwner && (
                  <button type="button" onClick={() => exportCsv(selectedCompanies)} className="font-semibold text-brand-olive hover:underline">
                    Export CSV
                  </button>
                )}
                <button type="button" onClick={() => setSelected(new Set())} className="text-slate-500 hover:underline">
                  Clear
                </button>
              </>
            ) : (
              <>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700">
                  {loading ? "…" : `${filtered.length.toLocaleString("en-GB")} ${filtered.length === 1 ? "company" : "companies"}`}
                </span>
                {isOwner && filtered.length > 0 && (
                  <button type="button" onClick={() => exportCsv(filtered)} className="font-semibold text-brand-olive hover:underline">
                    Export CSV
                  </button>
                )}
              </>
            )}
          </div>
          <div className="flex items-center gap-3">
            <div className="relative">
              <button type="button" onClick={() => setColumnsMenuOpen((open) => !open)} className="text-sm font-semibold text-brand-olive hover:underline">
                Customise columns
              </button>
              {columnsMenuOpen && (
                <div className="absolute right-0 top-7 z-20 w-60 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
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
                placeholder="Company name, domain"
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
                  <th className="sticky left-0 z-10 min-w-[260px] border-b border-r border-slate-200 bg-white px-4 py-3 text-left">
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={allOnPageSelected}
                        onChange={togglePageSelection}
                        aria-label="Select all on this page"
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      <button type="button" onClick={() => toggleSort("name")} className="flex flex-1 items-center justify-between gap-2 font-semibold text-slate-900">
                        Company name {sortIcon("name")}
                      </button>
                    </div>
                  </th>
                  {columns.map((column) => (
                    <th key={column.key} className={`${column.width} border-b border-slate-200 px-4 py-3 text-left`}>
                      <button
                        type="button"
                        onClick={() => toggleSort(column.key)}
                        className="flex w-full items-center justify-between gap-2 whitespace-nowrap font-semibold text-slate-900"
                      >
                        {column.label} {sortIcon(column.key)}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 8 }, (_, index) => (
                    <tr key={index}>
                      <td colSpan={columns.length + 1} className="border-b border-slate-100 px-4 py-3.5">
                        <div className="h-5 animate-pulse rounded bg-slate-100" />
                      </td>
                    </tr>
                  ))
                ) : pageRows.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length + 1} className="px-4 py-12 text-center text-sm text-slate-500">
                      No companies match. Try clearing the search or filters.
                    </td>
                  </tr>
                ) : (
                  pageRows.map((company) => {
                    const isSelected = selected.has(company.id);
                    const companyContacts = contactsByCompany.get(company.id) ?? [];
                    return (
                      <tr key={company.id} className={`group ${isSelected ? "bg-brand-cream/60" : "hover:bg-slate-50"}`}>
                        <td className={`sticky left-0 z-10 border-b border-r border-slate-200 px-4 py-3 ${isSelected ? "bg-brand-cream" : "bg-white group-hover:bg-slate-50"}`}>
                          <div className="flex items-center gap-3">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleOne(company.id)}
                              aria-label={`Select ${company.name}`}
                              className="h-4 w-4 rounded border-slate-300"
                            />
                            <Link href={`/companies/${company.id}`} className="truncate font-semibold text-slate-900 hover:text-brand-olive hover:underline">
                              {company.name}
                            </Link>
                          </div>
                        </td>
                        {columns.map((column) => (
                          <td key={column.key} className="max-w-[340px] border-b border-slate-100 px-4 py-3 text-slate-700">
                            <CompanyCell column={column.key} company={company} companyContacts={companyContacts} />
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

      {/* Merge */}
      {showMergeModal && selectedCompanies.length >= 2 &&
        createPortal(
          <MergeCompaniesModal
            companies={selectedCompanies}
            onClose={() => setShowMergeModal(false)}
            onMergeComplete={() => {
              setShowMergeModal(false);
              window.location.reload();
            }}
          />,
          document.body,
        )}

      {/* Create company */}
      {draft &&
        createPortal(
          <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 sm:p-6" onClick={(event) => event.target === event.currentTarget && setDraft(null)}>
            <div className="flex h-full w-full max-w-md flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[92vh] sm:rounded-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
                <h2 className="text-lg font-semibold text-slate-900">Create company</h2>
                <button type="button" onClick={() => setDraft(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close">
                  ×
                </button>
              </div>
              <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
                <Field label="Company name *" value={draft.name} onChange={(value) => setDraft({ ...draft, name: value })} />
                <Field label="Legal name" value={draft.legal_name} onChange={(value) => setDraft({ ...draft, legal_name: value })} />
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-slate-600">Industry</span>
                    <SearchSelect
                      value={draft.industry || null}
                      options={[...new Set([...INDUSTRIES, ...industries])].sort((a, b) => a.localeCompare(b))}
                      onChange={(value) => setDraft({ ...draft, industry: value ?? "" })}
                      placeholder="Search industries"
                      ariaLabel="Industry"
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 pr-8 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
                    />
                  </div>
                  <SelectField label="Size" value={draft.size} options={SIZES} onChange={(value) => setDraft({ ...draft, size: value })} />
                </div>
                <Field label="Website" type="url" value={draft.website} onChange={(value) => setDraft({ ...draft, website: value })} />
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Email" type="email" value={draft.email} onChange={(value) => setDraft({ ...draft, email: value })} />
                  <Field label="Phone number" type="tel" value={draft.phone} onChange={(value) => setDraft({ ...draft, phone: value })} />
                </div>
                <Field label="Street address" value={draft.street_address} onChange={(value) => setDraft({ ...draft, street_address: value })} />
                <div className="grid grid-cols-3 gap-3">
                  <Field label="City" value={draft.town} onChange={(value) => setDraft({ ...draft, town: value })} />
                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-slate-600">Country</span>
                    <SearchSelect
                      value={draft.country || null}
                      options={COUNTRY_NAMES}
                      onChange={(value) => setDraft({ ...draft, country: value ?? "" })}
                      placeholder="Search countries"
                      ariaLabel="Country"
                      allowCustom={false}
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 pr-8 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
                    />
                  </div>
                  <Field label="Postal code" value={draft.postal_code} onChange={(value) => setDraft({ ...draft, postal_code: value })} />
                </div>
                <Field label="TRN" value={draft.trn} onChange={(value) => setDraft({ ...draft, trn: value })} />
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-600">Notes</span>
                  <textarea
                    value={draft.notes}
                    onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
                    rows={3}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
                  />
                </label>
                {saveError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{saveError}</p>}
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
                <button type="button" onClick={() => setDraft(null)} className="rounded-full px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void createCompany()}
                  disabled={saving}
                  className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  {saving ? "Creating…" : "Create company"}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Import */}
      {importOpen &&
        createPortal(
          <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 p-4">
            <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-semibold text-slate-900">Import companies</h2>
                <button type="button" onClick={() => setImportOpen(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close">
                  ×
                </button>
              </div>
              <p className="text-sm text-slate-600">
                Upload a CSV with a Company name column, plus any of Legal name, Website, Email, Phone, Sector, Size, City, Country,
                Address, Postal code, TRN and Notes. Companies already in Cream (same name) are skipped.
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
              {importRows && (
                <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
                  <strong>{importRows.length}</strong> ready to import
                  {importDuplicates > 0 && <> · {importDuplicates} already in Cream or repeated in the file (skipped)</>}
                </p>
              )}
              {importError && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{importError}</p>}
              {importResult && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{importResult}</p>}
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setImportOpen(false)} className="rounded-full px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
                  {importResult ? "Done" : "Cancel"}
                </button>
                {importRows && importRows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void runImport()}
                    disabled={importing}
                    className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {importing ? "Importing…" : `Import ${importRows.length}`}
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

function CompanyCell({ column, company, companyContacts }: { column: ColumnKey; company: CompanyRow; companyContacts: ContactLite[] }) {
  const empty = <span className="text-slate-400">--</span>;
  switch (column) {
    case "phone":
      return company.phone ? <a href={`tel:${company.phone}`} className="whitespace-nowrap hover:text-brand-olive hover:underline">{company.phone}</a> : empty;
    case "domain": {
      const domain = domainOf(company.website);
      if (!domain || !company.website) return empty;
      const href = /^https?:\/\//i.test(company.website) ? company.website : `https://${company.website}`;
      return (
        <a href={href} target="_blank" rel="noopener noreferrer" className="block truncate hover:text-brand-olive hover:underline">
          {domain}
        </a>
      );
    }
    case "email":
      return company.email ? <a href={`mailto:${company.email}`} className="block truncate hover:text-brand-olive hover:underline">{company.email}</a> : empty;
    case "contacts": {
      if (companyContacts.length === 0) return empty;
      const shown = companyContacts.slice(0, 2);
      return (
        <div className="flex flex-nowrap items-center gap-1.5">
          {shown.map((contact) => (
            <span key={contact.id} className="inline-flex max-w-[140px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-brand-olive-tint/70 px-2 py-0.5 text-xs text-brand-brown">
              <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
                <circle cx="12" cy="12" r="10" />
                <circle cx="12" cy="10" r="3" />
                <path d="M6.2 18.4a7 7 0 0 1 11.6 0" />
              </svg>
              <span className="truncate">{contactName(contact)}</span>
            </span>
          ))}
          {companyContacts.length > 2 && (
            <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">+{companyContacts.length - 2}</span>
          )}
        </div>
      );
    }
    case "created_at":
      return <span className="whitespace-nowrap">{formatDate(company.created_at) || "--"}</span>;
    default: {
      const value = company[column] as string | null;
      return value ? <span className="block truncate">{value}</span> : empty;
    }
  }
}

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

function SelectField({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (value: string) => void }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-slate-600">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
      >
        <option value="">Select</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}
