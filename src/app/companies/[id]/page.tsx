"use client";

import { useUrlParam } from "@/lib/useUrlParam";
import SearchSelect from "@/components/SearchSelect";
import { syncToBrevo } from "@/lib/brevoSyncClient";
import { INDUSTRIES } from "@/lib/industries";
import { COUNTRY_NAMES } from "@/lib/countries";
import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import { companyContactsFilter, linkedCompaniesByContact } from "@/lib/contactCompanies";
import { formatTaskDateTime } from "@/lib/taskDates";
import { normaliseProjectStatus, projectStatusPill } from "@/lib/projectStatus";
import { projectTypeList, projectTypeMeta } from "@/lib/projectTypes";
import TaskPanel from "@/components/TaskPanel";
import Breadcrumbs from "@/components/Breadcrumbs";
import UserAvatar, { useUserAvatars } from "@/components/UserAvatar";
import CreateTaskDrawer from "@/components/CreateTaskDrawer";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import { LogoUploadCard, type Contact, type Project as FormProject } from "./CompanyForms";
import BrandProfile from "./BrandProfile";
import ClientPortalCard from "./ClientPortalCard";
import ContactDrawer from "@/components/ContactDrawer";
import CreateDocumentDrawer from "@/components/documents/CreateDocumentDrawer";
import DocumentViewer from "@/components/documents/DocumentViewer";
import { DOCUMENT_LIST_FIELDS, STATUS_LABEL as DOC_STATUS_LABEL, STATUS_PILL as DOC_STATUS_PILL, docReference, docTypeMeta, contractPeriod, documentDate, projectNames, type CompanyDocument } from "@/lib/documents";
import NewProjectDrawer from "@/components/NewProjectDrawer";
import { formatMoney as sharedFormatMoney } from "@/lib/money";

type Company = {
  id: string;
  name: string;
  legal_name: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  industry: string | null;
  size: string | null;
  street_address: string | null;
  postal_code: string | null;
  trn: string | null;
  town: string | null;
  country: string | null;
  social_facebook: string | null;
  social_instagram: string | null;
  social_twitter: string | null;
  social_linkedin: string | null;
  social_youtube: string | null;
  social_tiktok: string | null;
  logo_url: string | null;
  created_by: string | null;
  created_at: string | null;
  updated_at: string | null;
  ai_summary: { headline: string; points: string[] } | null;
  ai_summary_at: string | null;
};

type Project = FormProject & { project_type?: string | null; project_types?: string[] | null; is_archived?: boolean | null };

type Note = { id: string; body: string; is_pinned: boolean; author_user_id: string | null; author_name: string | null; created_at: string };

type Task = {
  id: string;
  name: string;
  status: string;
  activity_date: string | null;
  assigned_user_id?: string | null;
  assigned_user_name: string | null;
  project_id: string | null;
  completed_at: string | null;
  created_at: string | null;
  created_by_name: string | null;
};

type Invoice = {
  id: string;
  project_id: string | null;
  invoice_number: string;
  invoice_type: "quote" | "invoice";
  status: string;
  issue_date: string;
  total: number;
  currency: string;
  created_by: string | null;
  created_at: string;
};

type View = "overview" | "brand" | "history";

const COMPANY_SELECT =
  "id, name, legal_name, website, email, phone, industry, size, street_address, postal_code, trn, town, country, social_facebook, social_instagram, social_twitter, social_linkedin, social_youtube, social_tiktok, logo_url, created_by, created_at, updated_at, ai_summary, ai_summary_at";
const SIZES = ["1-10", "11-50", "51-200", "201-500", "500+"];
const DAY_MS = 86_400_000;
const card = "rounded-2xl border border-slate-200 bg-white p-5";
const LIST_LIMIT = 5;
/** Company fields that are sent to Brevo. */
const BREVO_COMPANY_FIELDS = ["name", "website", "phone", "industry", "country", "social_linkedin"];

const fieldClass = "mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";
const actionButton = "flex min-h-11 flex-col items-center justify-start gap-1 text-xs font-medium text-brand-olive hover:text-brand-brown disabled:opacity-40";

function fullName(first: string | null, last: string | null) {
  return [first, last].filter(Boolean).join(" ").trim();
}

function dayKey(value: string | null) {
  if (!value) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function formatDay(value: string | null) {
  const day = dayKey(value);
  return day == null ? "—" : new Date(day).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** "paid" -> "Paid", "partially_paid" -> "Partially paid". */
function statusLabel(value: string | null) {
  if (!value) return "";
  const text = value.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function money(amount: number | null | undefined, currency = "AED") {
  return sharedFormatMoney(Math.round(amount ?? 0), currency, 0);
}

function dueText(value: string | null, today: number) {
  const day = dayKey(value);
  if (day == null) return { text: "No date", late: false };
  const days = Math.round((day - today) / DAY_MS);
  if (days < 0) return { text: `${-days} ${days === -1 ? "day" : "days"} overdue`, late: true };
  if (days === 0) return { text: "Due today", late: false };
  if (days === 1) return { text: "Due tomorrow", late: false };
  return { text: `Due in ${days} days`, late: false };
}

function Initials({ name, className }: { name: string; className: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
  return <span className={`flex shrink-0 items-center justify-center rounded-full border-2 border-white bg-brand-olive-tint font-bold text-brand-brown shadow-[0_0_0_1px_#E8E6E0] ${className}`}>{initials || "?"}</span>;
}

type TimelineItem = { id: string; at: string | null; title: string; text: string | null; meta: string; href?: string; onOpen?: () => void };

function Timeline({ items }: { items: TimelineItem[] }) {
  if (items.length === 0) return <p className="mt-3 text-sm text-slate-500">No activity yet.</p>;
  return (
    <ol className="mt-4 space-y-4 border-l border-slate-200 pl-5">
      {items.map((item) => (
        <li key={item.id} className="relative">
          <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full bg-slate-300" />
          <p className="text-sm font-semibold text-slate-900">{item.title}</p>
          {item.text &&
            (item.onOpen ? (
              <button type="button" onClick={item.onOpen} className="no-lift block text-left text-sm text-slate-700 hover:text-brand-olive hover:underline">
                {item.text}
              </button>
            ) : item.href ? (
              <Link href={item.href} className="no-lift block text-sm text-slate-700 hover:text-brand-olive hover:underline">
                {item.text}
              </Link>
            ) : (
              <p className="line-clamp-3 whitespace-pre-wrap text-sm text-slate-700">{item.text}</p>
            ))}
          <p className="text-xs text-slate-500">
            {formatTaskDateTime(item.at)}
            {item.meta ? ` · ${item.meta}` : ""}
          </p>
        </li>
      ))}
    </ol>
  );
}

function TextField({ label, value, onSave, type = "text", placeholder }: { label: string; value: string | null; onSave: (value: string | null) => void; type?: string; placeholder?: string }) {
  return (
    <label className="block">
      <span className="text-xs text-slate-500">{label}</span>
      <input
        key={`${label}-${value ?? ""}`}
        type={type}
        defaultValue={value ?? ""}
        placeholder={placeholder ?? label}
        onBlur={(event) => {
          const next = event.target.value.trim() || null;
          if (next !== (value ?? null)) onSave(next);
        }}
        className={fieldClass}
      />
    </label>
  );
}

function SelectField({ label, value, options, onSave }: { label: string; value: string | null; options: string[]; onSave: (value: string | null) => void }) {
  const all = value && !options.includes(value) ? [value, ...options] : options;
  return (
    <label className="block">
      <span className="text-xs text-slate-500">{label}</span>
      <select value={value ?? ""} onChange={(event) => onSave(event.target.value || null)} className={fieldClass}>
        <option value="">Not set</option>
        {all.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

function websiteHref(value: string | null) {
  if (!value) return null;
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

/** "+N more" under a list cut at LIST_LIMIT; opens the rest in the same box. */
function MoreToggle({ total, open, onToggle }: { total: number; open: boolean; onToggle: () => void }) {
  if (total <= LIST_LIMIT) return null;
  return (
    <button type="button" onClick={onToggle} className="no-lift mt-3 text-sm font-semibold text-brand-olive hover:underline">
      {open ? "Show less" : `+${total - LIST_LIMIT} more`}
    </button>
  );
}

export default function CompanyDetailPage() {
  const params = useParams<{ id: string }>();
  const companyId = params?.id as string;
  const { role } = useUserRole();
  // Invoices and quotations are admin-only.
  const isAdmin = role === "admin";

  const [company, setCompany] = useState<Company | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const avatars = useUserAvatars();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [siblings, setSiblings] = useState<{ id: string; name: string }[]>([]);
  const [users, setUsers] = useState<{ id: string; name: string }[]>([]);
  const [me, setMe] = useState<{ id: string; name: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savedHint, setSavedHint] = useState(false);
  const [view, setView] = useUrlParam<View>("tab", "overview", ["overview", "brand", "history"]);

  const [noteOpen, setNoteOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const [allNotes, setAllNotes] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [showContactModal, setShowContactModal] = useState(false);
  const [showAllProjects, setShowAllProjects] = useState(false);
  const [showAllInvoices, setShowAllInvoices] = useState(false);
  const [editContactId, setEditContactId] = useState<string | null>(null);
  const [documents, setDocuments] = useState<CompanyDocument[]>([]);
  const [createDocOpen, setCreateDocOpen] = useState(false);
  const [viewDocId, setViewDocId] = useState<string | null>(() =>
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("doc"),
  );
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [summaryBusy, setSummaryBusy] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  }, []);

  const loadTasks = useCallback(async (projectIds: string[]) => {
    const { data } = await supabaseClient
      .from("tasks")
      .select("id, name, status, activity_date, assigned_user_id, assigned_user_name, project_id, completed_at, created_at, created_by_name")
      .or(projectIds.length ? `company_id.eq.${companyId},project_id.in.(${projectIds.join(",")})` : `company_id.eq.${companyId}`)
      .order("activity_date", { ascending: true, nullsFirst: false })
      .limit(300);
    setTasks((data ?? []) as Task[]);
  }, [companyId]);

  const loadNotes = useCallback(async () => {
    const { data } = await supabaseClient
      .from("company_notes")
      .select("id, body, is_pinned, author_user_id, author_name, created_at")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false });
    setNotes((data ?? []) as Note[]);
  }, [companyId]);

  useEffect(() => {
    if (!companyId) return;
    let active = true;
    async function load() {
      setLoading(true);
      // People whose main company is this one, plus people linked to it as one of their companies.
      const contactsFilter = await companyContactsFilter(supabaseClient, companyId);
      const [companyRes, contactsRes, projectsRes, siblingsRes, usersRes, authRes] = await Promise.all([
        supabaseClient.from("companies").select(COMPANY_SELECT).eq("id", companyId).maybeSingle(),
        supabaseClient
          .from("contacts")
          .select("id, company_id, first_name, last_name, email, phone, mobile, job_title, is_primary, created_at")
          .or(contactsFilter)
          .order("is_primary", { ascending: false })
          .order("created_at", { ascending: true }),
        supabaseClient
          .from("projects")
          .select("id, company_id, primary_contact_id, name, description, status, processed_outcome, pipeline, project_type, project_types, value, start_date, due_date, created_at, is_archived")
          .eq("company_id", companyId)
          .order("created_at", { ascending: false }),
        supabaseClient.from("companies").select("id, name").order("name"),
        supabaseClient.from("users").select("id, full_name, email").or("is_active.is.null,is_active.eq.true").order("full_name"),
        supabaseClient.auth.getUser(),
      ]);
      if (!active) return;
      if (companyRes.error || !companyRes.data) {
        setError(companyRes.error?.message ?? "Company not found.");
        setLoading(false);
        return;
      }
      setCompany(companyRes.data as unknown as Company);
      setContacts((contactsRes.data ?? []) as Contact[]);
      const projectRows = (projectsRes.data ?? []) as Project[];
      setProjects(projectRows);
      setSiblings((siblingsRes.data ?? []) as { id: string; name: string }[]);
      const userRows = (usersRes.data ?? []).map((row) => ({ id: row.id as string, name: (row.full_name as string | null) || (row.email as string) }));
      setUsers(userRows);
      const authUser = authRes.data?.user;
      if (authUser) setMe({ id: authUser.id, name: userRows.find((user) => user.id === authUser.id)?.name || authUser.email || "Unknown" });
      setLoading(false);

      void loadNotes();
      void loadTasks(projectRows.map((project) => project.id));
      void supabaseClient
        .from("company_documents")
        .select(DOCUMENT_LIST_FIELDS)
        .eq("company_id", companyId)
        .order("created_at", { ascending: false })
        .then(({ data }) => {
          if (!active) return;
          setDocuments(
            ((data ?? []) as Record<string, unknown>[]).map((row) => ({ ...row, project: Array.isArray(row.project) ? row.project[0] ?? null : row.project }) as CompanyDocument),
          );
        });
    }
    void load();
    return () => {
      active = false;
    };
  }, [companyId, loadNotes, loadTasks]);

  const projectKey = projects.map((project) => project.id).join(",");
  useEffect(() => {
    if (!isAdmin || !projectKey) return;
    let active = true;
    supabaseClient
      .from("invoices")
      .select("id, project_id, invoice_number, invoice_type, status, issue_date, total, currency, created_by, created_at")
      .in("project_id", projectKey.split(","))
      .eq("invoice_type", "invoice")
      .order("issue_date", { ascending: false })
      .then(({ data }) => {
        if (active) setInvoices((data ?? []) as Invoice[]);
      });
    return () => {
      active = false;
    };
  }, [isAdmin, projectKey]);

  async function save(changes: Partial<Company>) {
    if (!company) return;
    const previous = company;
    setCompany({ ...company, ...changes });
    setError(null);
    const { error: updateError } = await supabaseClient.from("companies").update(changes).eq("id", company.id);
    if (updateError) {
      setCompany(previous);
      setError(updateError.message);
      return;
    }
    setSavedHint(true);
    window.setTimeout(() => setSavedHint(false), 1500);
    const keys = Object.keys(changes);
    if (keys.some((key) => BREVO_COMPANY_FIELDS.includes(key))) {
      // Name, industry and country also show on the company's people in Brevo, so they are re-sent too.
      void syncToBrevo({ companyId: company.id, withContacts: keys.some((key) => ["name", "industry", "country"].includes(key)) });
    }
  }

  async function addNote() {
    const body = noteDraft.trim();
    if (!body || !company) return;
    const { error: insertError } = await supabaseClient.from("company_notes").insert({
      company_id: company.id,
      body,
      is_pinned: false,
      author_user_id: me?.id ?? null,
      author_name: me?.name ?? null,
    });
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setNoteDraft("");
    setNoteOpen(false);
    void loadNotes();
  }

  async function togglePin(note: Note) {
    setNotes((items) => items.map((item) => (item.id === note.id ? { ...item, is_pinned: !note.is_pinned } : item)));
    const { error: updateError } = await supabaseClient.from("company_notes").update({ is_pinned: !note.is_pinned, updated_at: new Date().toISOString() }).eq("id", note.id);
    if (updateError) {
      setError(updateError.message);
      void loadNotes();
    }
  }

  async function deleteNote(note: Note) {
    setNotes((items) => items.filter((item) => item.id !== note.id));
    const { error: deleteError } = await supabaseClient.from("company_notes").delete().eq("id", note.id);
    if (deleteError) {
      setError(deleteError.message);
      void loadNotes();
    }
  }

  async function completeTask(task: Task) {
    const now = new Date().toISOString();
    setTasks((items) => items.map((item) => (item.id === task.id ? { ...item, status: "completed", completed_at: now } : item)));
    const { error: updateError } = await supabaseClient.from("tasks").update({ status: "completed", completed_at: now, updated_at: now }).eq("id", task.id);
    if (updateError) {
      setError(updateError.message);
      void loadTasks(projects.map((project) => project.id));
    }
  }

  async function generateSummary() {
    if (!company) return;
    setSummaryBusy(true);
    setSummaryError(null);
    const { data: session } = await supabaseClient.auth.getSession();
    try {
      const response = await fetch(`/api/companies/${company.id}/summary`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session.session?.access_token ?? ""}` },
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Could not write the summary.");
      setCompany((current) => (current ? { ...current, ai_summary: json.summary, ai_summary_at: json.at } : current));
    } catch (summaryFailure) {
      setSummaryError(summaryFailure instanceof Error ? summaryFailure.message : "Could not write the summary.");
    }
    setSummaryBusy(false);
  }

  const projectName = useMemo(() => new Map(projects.map((project) => [project.id, project.name])), [projects]);
  const userName = useMemo(() => new Map(users.map((user) => [user.id, user.name])), [users]);
  const openTasks = tasks.filter((task) => task.status !== "completed");
  const pinnedNotes = [...notes].sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned));
  const shownNotes = allNotes ? pinnedNotes : pinnedNotes.filter((note) => note.is_pinned).slice(0, 3);
  const primary = contacts.find((contact) => contact.is_primary) ?? contacts[0] ?? null;
  const email = company?.email || primary?.email || null;
  const phone = company?.phone || primary?.mobile || primary?.phone || null;
  const phoneDigits = phone?.replace(/\D/g, "") ?? "";
  const activeProjects = projects.filter((project) => !project.is_archived && ["New", "Ongoing"].includes(normaliseProjectStatus(project.status) ?? ""));
  const invoiced = invoices.filter((invoice) => invoice.invoice_type === "invoice");
  const paid = invoiced.filter((invoice) => invoice.status === "paid").reduce((sum, invoice) => sum + (invoice.total ?? 0), 0);
  const outstanding = invoiced
    .filter((invoice) => !["paid", "cancelled", "draft", "rejected"].includes(invoice.status))
    .reduce((sum, invoice) => sum + (invoice.total ?? 0), 0);

  const position = siblings.findIndex((item) => item.id === companyId);
  const previous = position > 0 ? siblings[position - 1] : null;
  const next = position >= 0 && position < siblings.length - 1 ? siblings[position + 1] : null;

  const timeline: TimelineItem[] = useMemo(() => {
    if (!company) return [];
    const items: TimelineItem[] = [
      { id: "created", at: company.created_at, title: "Company created", text: company.name, meta: company.created_by ?? "" },
      ...contacts.map((contact) => ({
        id: `contact-${contact.id}`,
        at: contact.created_at,
        title: "Contact added",
        text: [fullName(contact.first_name, contact.last_name), contact.job_title].filter(Boolean).join(", "),
        meta: "",
      })),
      ...projects.map((project) => ({
        id: `project-${project.id}`,
        at: project.created_at,
        title: "Project created",
        text: project.name,
        meta: normaliseProjectStatus(project.status) ?? "",
        href: `/projects/${project.id}`,
      })),
      ...notes.map((note) => ({ id: `note-${note.id}`, at: note.created_at, title: "Note", text: note.body, meta: note.author_name ?? "" })),
      ...tasks.map((task) => ({
        id: `task-${task.id}`,
        at: task.status === "completed" ? task.completed_at ?? task.created_at : task.created_at,
        title: task.status === "completed" ? "Task completed" : "Task created",
        text: task.name,
        meta: [task.assigned_user_name, task.project_id ? projectName.get(task.project_id) : null].filter(Boolean).join(" · "),
        onOpen: () => setSelectedTaskId(task.id),
      })),
      ...documents.flatMap((doc) => [
        {
          id: `doc-${doc.id}`,
          at: doc.created_at,
          title: `${docTypeMeta(doc.doc_type).title} created`,
          text: `${docReference(doc)} · for ${doc.client_signatory_name}`,
          meta: doc.requested_by_name ?? "",
          onOpen: () => setViewDocId(doc.id),
        },
        ...(doc.client_signed_at
          ? [{ id: `docsigned-${doc.id}`, at: doc.client_signed_at, title: `${docTypeMeta(doc.doc_type).title} signed`, text: `${docReference(doc)} · by ${doc.client_signatory_name}`, meta: "", onOpen: () => setViewDocId(doc.id) }]
          : []),
      ]),
      ...(isAdmin ? invoices : []).map((invoice) => ({
        id: `invoice-${invoice.id}`,
        at: invoice.created_at,
        title: invoice.invoice_type === "quote" ? "Quotation created" : "Invoice created",
        text: `${invoice.invoice_number} · ${money(invoice.total, invoice.currency)}`,
        meta: [invoice.created_by ? userName.get(invoice.created_by) : null, statusLabel(invoice.status)].filter(Boolean).join(" · "),
        href: invoice.project_id ? `/projects/${invoice.project_id}?mode=admin` : undefined,
      })),
    ];
    return items.filter((item) => item.at).sort((a, b) => (dayKey(b.at) ?? 0) - (dayKey(a.at) ?? 0) || String(b.at).localeCompare(String(a.at)));
  }, [company, contacts, projects, notes, tasks, invoices, projectName, isAdmin, userName, documents]);

  if (loading) {
    return <div className="p-6 text-sm text-slate-500">Loading company...</div>;
  }

  if (!company) {
    return (
      <div className="space-y-3 p-6">
        <p className="text-sm text-rose-700">{error ?? "Company not found."}</p>
        <Link href="/companies" className="no-lift text-sm font-semibold text-brand-olive hover:underline">
          Back to Companies
        </Link>
      </div>
    );
  }

  const location = [company.town, company.country].filter(Boolean).join(", ");
  const site = websiteHref(company.website);

  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "Companies", href: "/companies" }, { label: company.name }]} />
      {/* Title row */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          {company.logo_url ? (
            <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] bg-white">
              <Image src={company.logo_url} alt={company.name} fill sizes="40px" className="object-cover" />
            </span>
          ) : (
            <Initials name={company.name} className="h-10 w-10 text-sm" />
          )}
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold text-slate-900">{company.name}</h1>
            {/* Phones: the industry, then the city, country and size on the line under it. */}
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600 max-sm:flex-col max-sm:items-start max-sm:gap-1">
              {company.industry && <span className="rounded-md bg-brand-cream px-2 py-0.5 font-medium text-brand-brown">{company.industry}</span>}
              {(location || company.size || savedHint) && (
                <span className="flex flex-wrap items-center gap-2">
                  {location && <span>{location}</span>}
                  {company.size && <span>{company.size} people</span>}
                  {savedHint && <span className="font-medium text-green-700">Saved</span>}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-col items-end gap-3 max-sm:w-full">
          {position >= 0 && siblings.length > 1 && (
            <div className="flex items-center gap-2 text-sm text-slate-600 max-sm:hidden">
              <span>
                {position + 1} of {siblings.length}
              </span>
              {previous ? (
                <Link href={`/companies/${previous.id}`} aria-label={`Previous company: ${previous.name}`} className="rounded p-1 text-brand-olive hover:bg-brand-olive-tint">
                  ←
                </Link>
              ) : (
                <span className="p-1 text-slate-300">←</span>
              )}
              {next ? (
                <Link href={`/companies/${next.id}`} aria-label={`Next company: ${next.name}`} className="rounded p-1 text-brand-olive hover:bg-brand-olive-tint">
                  →
                </Link>
              ) : (
                <span className="p-1 text-slate-300">→</span>
              )}
            </div>
          )}
          {/* Phones: Note to WhatsApp spread evenly across the full width. */}
          <div className="flex items-start gap-5 max-sm:w-full max-sm:justify-between max-sm:gap-0">
            <button
              type="button"
              onClick={() => {
                setView("overview");
                setNoteOpen(true);
              }}
              className={actionButton}
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
              Note
            </button>
            <button
              type="button"
              onClick={() => setTaskOpen(true)}
              className={actionButton}
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <rect x="4" y="4" width="16" height="16" rx="3" />
                <path d="m8.5 12 2.5 2.5 4.5-5" />
              </svg>
              Task
            </button>
            <button type="button" onClick={() => setShowProjectModal(true)} className={actionButton}>
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
                <path d="M12 11v5M9.5 13.5h5" />
              </svg>
              Project
            </button>
            <a href={email ? `mailto:${email}` : undefined} className={`${actionButton} ${email ? "" : "pointer-events-none opacity-40"}`}>
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="m3 7 9 6 9-6" />
              </svg>
              Email
            </a>
            <a href={phoneDigits ? `tel:+${phoneDigits}` : undefined} className={`${actionButton} ${phoneDigits ? "" : "pointer-events-none opacity-40"}`}>
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z" />
              </svg>
              Call
            </a>
            <a
              href={phoneDigits ? `https://wa.me/${phoneDigits}` : undefined}
              target="_blank"
              rel="noreferrer"
              className={`${actionButton} ${phoneDigits ? "" : "pointer-events-none opacity-40"}`}
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M3 21l1.7-5A8.5 8.5 0 1 1 8 19.4Z" />
              </svg>
              WhatsApp
            </a>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 scrollbar-hide">
        {(
          [
            ["overview", "Overview"],
            ["brand", "Brand profile"],
            ["history", "History"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setView(key)}
            className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${
              view === key ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <div className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      {view === "brand" && <BrandProfile companyId={company.id} />}

      {view === "history" && (
        <div className={`${card} max-w-3xl`}>
          <h2 className="font-semibold text-slate-900">Company history</h2>
          <Timeline items={timeline} />
        </div>
      )}

      {view === "overview" && (
        <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)_300px]">
          {/* Left: summary and information */}
          <div className="space-y-4">
            <section className={`${card} border-brand-olive/40`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold text-slate-900">Company summary</h2>
                <button type="button" onClick={() => void generateSummary()} disabled={summaryBusy} className="no-lift text-xs font-semibold text-brand-olive hover:underline disabled:opacity-50">
                  {summaryBusy ? "Writing..." : company.ai_summary ? "Refresh" : "Generate"}
                </button>
              </div>
              {company.ai_summary ? (
                <div className="mt-3 space-y-2 text-sm">
                  <p className="font-semibold text-slate-900">{company.ai_summary.headline}</p>
                  <ul className="list-disc space-y-1.5 pl-4 text-slate-700">
                    {company.ai_summary.points.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                  <p className="text-xs text-slate-500">Generated {formatDay(company.ai_summary_at)}</p>
                </div>
              ) : (
                <p className="mt-2 text-sm text-slate-500">{summaryBusy ? "Claude is reading the record..." : "Let Claude summarise this account from its projects, notes and tasks."}</p>
              )}
              {summaryError && <p className="mt-2 text-xs text-rose-700">{summaryError}</p>}
            </section>

            <LogoUploadCard
              companyId={company.id}
              logoUrl={company.logo_url}
              companyName={company.name}
              onLogoUpdated={(url) => setCompany((current) => (current ? { ...current, logo_url: url } : current))}
            />

            <section className={card}>
              <h2 className="font-semibold text-slate-900">Information</h2>
              <div className="mt-4 space-y-4 text-sm">
                <TextField label="Company name" value={company.name} onSave={(value) => value && void save({ name: value })} />
                <TextField label="Legal name" value={company.legal_name} onSave={(value) => void save({ legal_name: value })} />
                <div>
                  <span className="text-xs text-slate-500">Industry</span>
                  <div className="mt-1">
                    <SearchSelect value={company.industry} options={INDUSTRIES} onChange={(value) => void save({ industry: value })} placeholder="Search industries" ariaLabel="Industry" className={`${fieldClass.replace("mt-1 ", "")} pr-8`} />
                  </div>
                </div>
                <SelectField label="Size" value={company.size} options={SIZES} onSave={(value) => void save({ size: value })} />
                <div>
                  <TextField label="Website" value={company.website} onSave={(value) => void save({ website: value })} placeholder="www.example.com" />
                  {site && (
                    <a href={site} target="_blank" rel="noreferrer" className="no-lift mt-1 inline-block text-xs font-medium text-brand-olive hover:underline">
                      Open website
                    </a>
                  )}
                </div>
                <TextField label="Email" type="email" value={company.email} onSave={(value) => void save({ email: value })} />
                <TextField label="Phone" type="tel" value={company.phone} onSave={(value) => void save({ phone: value })} />
                <TextField label="TRN" value={company.trn} onSave={(value) => void save({ trn: value })} />
                <TextField label="Street address" value={company.street_address} onSave={(value) => void save({ street_address: value })} />
                <div className="grid grid-cols-2 gap-2">
                  <TextField label="Town" value={company.town} onSave={(value) => void save({ town: value })} />
                  <TextField label="Postal code" value={company.postal_code} onSave={(value) => void save({ postal_code: value })} />
                </div>
                <div>
                  <span className="text-xs text-slate-500">Country</span>
                  <div className="mt-1">
                    <SearchSelect value={company.country} options={COUNTRY_NAMES} onChange={(value) => void save({ country: value })} placeholder="Search countries" ariaLabel="Country" allowCustom={false} className={`${fieldClass.replace("mt-1 ", "")} pr-8`} />
                  </div>
                </div>
              </div>
            </section>

            <details className={`${card} group`}>
              <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-slate-900">
                More information
                <svg className="h-4 w-4 text-slate-500 transition-transform group-open:rotate-180" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </summary>
              <div className="mt-4 space-y-4 text-sm">
                <TextField label="Instagram" value={company.social_instagram} onSave={(value) => void save({ social_instagram: value })} placeholder="handle" />
                <TextField label="Facebook" value={company.social_facebook} onSave={(value) => void save({ social_facebook: value })} placeholder="page" />
                <TextField label="LinkedIn" value={company.social_linkedin} onSave={(value) => void save({ social_linkedin: value })} placeholder="company page" />
                <TextField label="TikTok" value={company.social_tiktok} onSave={(value) => void save({ social_tiktok: value })} placeholder="handle" />
                <TextField label="X" value={company.social_twitter} onSave={(value) => void save({ social_twitter: value })} placeholder="handle" />
                <TextField label="YouTube" value={company.social_youtube} onSave={(value) => void save({ social_youtube: value })} placeholder="channel" />
                <div>
                  <span className="text-xs text-slate-500">Created</span>
                  <p className="mt-1 text-slate-900">
                    {formatDay(company.created_at)}
                    {company.created_by ? ` by ${company.created_by}` : ""}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Last updated</span>
                  <p className="mt-1 text-slate-900">{formatDay(company.updated_at)}</p>
                </div>
              </div>
            </details>
          </div>

          {/* Centre: notes, tasks, history */}
          <div className="min-w-0 space-y-4">
            <section className={card}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-semibold text-slate-900">
                  {allNotes ? "Notes" : "Pinned notes"} ({allNotes ? notes.length : notes.filter((note) => note.is_pinned).length})
                </h2>
                <button
                  type="button"
                  onClick={() => setNoteOpen((open) => !open)}
                  className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  {noteOpen ? "Cancel" : "+ Add note"}
                </button>
              </div>
              {noteOpen && (
                <div className="mt-4 space-y-2">
                  <textarea
                    value={noteDraft}
                    onChange={(event) => setNoteDraft(event.target.value)}
                    rows={4}
                    autoFocus
                    placeholder="Write a note about this company..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => void addNote()}
                      disabled={!noteDraft.trim()}
                      className="h-9 rounded-full bg-brand-brown px-4 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40"
                    >
                      Save note
                    </button>
                  </div>
                </div>
              )}
              {shownNotes.length === 0 ? (
                !noteOpen && <p className="mt-3 text-sm text-slate-500">{notes.length ? "No pinned notes." : "No notes yet."}</p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {shownNotes.map((note) => (
                    <li key={note.id} className="rounded-xl bg-brand-cream/60 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-xs text-slate-500">
                          {formatTaskDateTime(note.created_at)}
                          {note.author_name ? ` · ${note.author_name}` : ""}
                        </p>
                        <div className="flex shrink-0 items-center gap-3 text-xs font-semibold">
                          <button type="button" onClick={() => void togglePin(note)} className="no-lift text-brand-olive hover:underline">
                            {note.is_pinned ? "Unpin" : "Pin"}
                          </button>
                          <button type="button" onClick={() => void deleteNote(note)} className="no-lift text-rose-600 hover:underline">
                            Delete
                          </button>
                        </div>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">{note.body}</p>
                    </li>
                  ))}
                </ul>
              )}
              {notes.length > 0 && (
                <button type="button" onClick={() => setAllNotes((value) => !value)} className="no-lift mt-3 text-sm font-semibold text-brand-olive hover:underline">
                  {allNotes ? "Show pinned notes" : "Show all notes"}
                </button>
              )}
            </section>

            <section className={card}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-semibold text-slate-900">Open tasks ({openTasks.length})</h2>
                <button
                  type="button"
                  onClick={() => setTaskOpen(true)}
                  className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  + Add task
                </button>
              </div>
              {openTasks.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">No open tasks.</p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100">
                  {openTasks.slice(0, 8).map((task) => {
                    const due = dueText(task.activity_date, today);
                    return (
                      <li key={task.id} className="flex items-center gap-3 py-3">
                        <button
                          type="button"
                          onClick={() => void completeTask(task)}
                          aria-label={`Complete ${task.name}`}
                          className="h-5 w-5 shrink-0 rounded-full border-2 border-slate-300 hover:border-brand-olive"
                        />
                        <button type="button" onClick={() => setSelectedTaskId(task.id)} className="no-lift group min-w-0 flex-1 text-left">
                          <span className="no-lift block truncate text-sm font-medium text-slate-900 group-hover:text-brand-olive group-hover:underline">{task.name}</span>
                          <span className="block truncate text-xs text-slate-500">
                            <span className={due.late ? "font-semibold text-rose-600" : ""}>{due.text}</span>
                            {task.assigned_user_name ? (
                              <>
                                {" · "}
                                <UserAvatar name={task.assigned_user_name} url={task.assigned_user_id ? avatars[task.assigned_user_id] : null} size="mr-1 h-4 w-4 text-[8px]" />
                                {task.assigned_user_name}
                              </>
                            ) : null}
                            {task.project_id && projectName.get(task.project_id) ? ` · ${projectName.get(task.project_id)}` : ""}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className={card}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-semibold text-slate-900">Documents ({documents.length})</h2>
                <button
                  type="button"
                  onClick={() => setCreateDocOpen(true)}
                  className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  + Add document
                </button>
              </div>
              {documents.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">No documents yet. Add a Scope of Work, Memorandum of Agreement or Project Completion Agreement.</p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100">
                  {documents.map((doc) => (
                    <li key={doc.id}>
                      <button type="button" onClick={() => setViewDocId(doc.id)} className="no-lift group flex w-full items-center gap-3 py-3 text-left">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-olive-tint text-[10px] font-bold text-brand-brown">{docTypeMeta(doc.doc_type).short}</span>
                        <span className="min-w-0 flex-1">
                          <span className="no-lift block truncate text-sm font-medium text-slate-900 group-hover:text-brand-olive group-hover:underline">
                            {docTypeMeta(doc.doc_type).title} <span className="font-normal text-slate-500">· {docReference(doc)}</span>
                          </span>
                          <span className="block truncate text-xs text-slate-500">
                            {projectNames(doc) || "No project"} · For {doc.client_signatory_name} · Requested by {doc.requested_by_name ?? "unknown"} ·{" "}
                            {contractPeriod(doc) || formatDay(documentDate(doc))}
                          </span>
                        </span>
                        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${DOC_STATUS_PILL[doc.status]}`}>{DOC_STATUS_LABEL[doc.status]}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={card}>
              <h2 className="font-semibold text-slate-900">Recent history</h2>
              <Timeline items={timeline.slice(0, 8)} />
              {timeline.length > 8 && (
                <button type="button" onClick={() => setView("history")} className="no-lift mt-4 text-sm font-semibold text-brand-olive hover:underline">
                  See full history
                </button>
              )}
            </section>
          </div>

          {/* Right: contacts, projects, invoices */}
          <div className="flex flex-col gap-4">
            {/* Phones and tablets: the portal card goes last on the page once the columns stack. */}
            {isAdmin && company && <ClientPortalCard companyId={company.id} className={`${card} max-lg:order-last`} />}
            <section className={card}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold text-slate-900">Contacts ({contacts.length})</h2>
                <button type="button" onClick={() => setShowContactModal(true)} className="no-lift text-xs font-semibold text-brand-olive hover:underline">
                  + Add
                </button>
              </div>
              {contacts.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">No contacts yet.</p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100">
                  {contacts.map((contact) => {
                    const name = fullName(contact.first_name, contact.last_name) || "Unnamed contact";
                    const number = contact.mobile || contact.phone;
                    return (
                      <li key={contact.id} className="space-y-0.5 py-3 text-sm first:pt-0 last:pb-0">
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => setEditContactId(contact.id)} title="Edit contact" className="no-lift text-left font-semibold text-slate-900 hover:text-brand-olive hover:underline">
                            {name}
                          </button>
                          {contact.is_primary && <span className="rounded-full bg-brand-olive-tint px-2 py-0.5 text-[10px] font-semibold text-brand-brown">Primary</span>}
                        </div>
                        {contact.job_title && <p className="text-xs font-medium text-slate-600">{contact.job_title}</p>}
                        {contact.email && (
                          <a href={`mailto:${contact.email}`} className="no-lift block truncate text-slate-700 hover:text-brand-olive">
                            {contact.email}
                          </a>
                        )}
                        {number && (
                          <a href={`tel:${number.replace(/[^\d+]/g, "")}`} className="no-lift block text-slate-700 hover:text-brand-olive">
                            {number}
                          </a>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className={card}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold text-slate-900">Projects ({projects.length})</h2>
                <button type="button" onClick={() => setShowProjectModal(true)} className="no-lift text-xs font-semibold text-brand-olive hover:underline">
                  + Add
                </button>
              </div>
              {projects.length > 0 && (
                <p className="mt-1 text-xs text-slate-500">
                  {activeProjects.length} active
                </p>
              )}
              {projects.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">No projects with this company yet.</p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {(showAllProjects ? projects : projects.slice(0, LIST_LIMIT)).map((project) => {
                    const status = normaliseProjectStatus(project.status);
                    const types = projectTypeList(project)
                      .map((value) => projectTypeMeta(value)?.label)
                      .filter(Boolean);
                    return (
                      <li key={project.id}>
                        <Link href={`/projects/${project.id}`} className="block rounded-xl border border-slate-100 p-3 hover:border-brand-olive/50 hover:bg-brand-cream/40">
                          <span className="block text-sm font-semibold text-slate-900">{project.name}</span>
                          {types.length > 0 && <span className="mt-0.5 block text-xs text-slate-500">{types.join(", ")}</span>}
                          <span className="mt-2 flex items-center gap-2 text-xs">
                            <span className={`inline-flex rounded-full px-2 py-0.5 font-semibold ring-1 ring-inset ${projectStatusPill(project.status)}`}>
                              {project.is_archived ? "Archived" : status ?? "No status"}
                            </span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
              <MoreToggle total={projects.length} open={showAllProjects} onToggle={() => setShowAllProjects((open) => !open)} />
            </section>

            {isAdmin && (
              <section className={card}>
              <h2 className="font-semibold text-slate-900">Invoices ({invoices.length})</h2>
              {invoiced.length > 0 && (
                <p className="mt-1 text-xs text-slate-500">
                  {money(paid)} paid · <span className={outstanding > 0 ? "font-semibold text-rose-600" : ""}>{money(outstanding)} outstanding</span>
                </p>
              )}
              {invoices.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">No invoices yet.</p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100">
                  {(showAllInvoices ? invoices : invoices.slice(0, LIST_LIMIT)).map((invoice) => {
                    const row = (
                      <span className="flex items-center justify-between gap-2 py-2.5 text-sm">
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-slate-900">{invoice.invoice_number}</span>
                          <span className="block text-xs text-slate-500">
                            {formatDay(invoice.issue_date)} · {statusLabel(invoice.status)}
                          </span>
                        </span>
                        <span className="shrink-0 font-medium text-slate-800">{money(invoice.total, invoice.currency)}</span>
                      </span>
                    );
                    return (
                      <li key={invoice.id}>
                        {invoice.project_id ? (
                          <Link href={`/projects/${invoice.project_id}?mode=admin`} className="block hover:bg-brand-cream/40">
                            {row}
                          </Link>
                        ) : (
                          row
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              <MoreToggle total={invoices.length} open={showAllInvoices} onToggle={() => setShowAllInvoices((open) => !open)} />
              </section>
            )}
          </div>
        </div>
      )}

      {(showContactModal || editContactId) && (
        <ContactDrawer
          contactId={editContactId}
          companyId={company.id}
          onClose={() => {
            setShowContactModal(false);
            setEditContactId(null);
          }}
          onSaved={async (saved) => {
            // Still listed here when this is their main company or one of their other companies.
            const stillHere = saved.company_id === company.id || ((await linkedCompaniesByContact(supabaseClient, [saved.id])).get(saved.id) ?? []).includes(company.id);
            setContacts((current) => {
              const others = current.filter((item) => item.id !== saved.id);
              if (!stillHere) return others;
              return saved.is_primary ? [saved as Contact, ...others] : [...others, saved as Contact].sort((a, b) => Number(b.is_primary) - Number(a.is_primary));
            });
            setShowContactModal(false);
            setEditContactId(null);
          }}
          onDeleted={(id) => setContacts((current) => current.filter((item) => item.id !== id))}
        />
      )}

      {showProjectModal && (
        <NewProjectDrawer
          company={{ id: company.id, name: company.name }}
          contacts={contacts}
          onClose={() => setShowProjectModal(false)}
          onCreated={(project) => {
            setProjects((current) => [project as unknown as Project, ...current]);
            setShowProjectModal(false);
          }}
        />
      )}

      {taskOpen && (
        <CreateTaskDrawer
          companyId={company.id}
          projects={projects.map((project) => ({ id: project.id, name: project.name }))}
          users={users}
          onClose={() => setTaskOpen(false)}
          onCreated={() => {
            setTaskOpen(false);
            void loadTasks(projects.map((project) => project.id));
          }}
        />
      )}

      {createDocOpen && (
        <CreateDocumentDrawer
          companyId={company.id}
          projects={projects.map((project) => ({ id: project.id, name: project.name }))}
          contacts={contacts}
          onClose={() => setCreateDocOpen(false)}
          onCreated={(doc) => setDocuments((current) => [doc, ...current])}
        />
      )}

      {viewDocId && (
        <DocumentViewer
          documentId={viewDocId}
          onClose={() => {
            setViewDocId(null);
            if (window.location.search.includes("doc=")) window.history.replaceState(null, "", `/companies/${company.id}`);
          }}
        />
      )}

      {selectedTaskId && (
        <TaskPanel
          taskId={selectedTaskId}
          onClose={() => {
            setSelectedTaskId(null);
            void loadTasks(projects.map((project) => project.id));
          }}
        />
      )}
    </div>
  );
}
