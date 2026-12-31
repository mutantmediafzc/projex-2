"use client";

import { useUrlParam } from "@/lib/useUrlParam";
import TypePicker from "@/components/TypePicker";

import { BoardSkeleton } from "@/components/PageSkeleton";
import DualScrollX from "@/components/DualScrollX";
import ContactDrawer from "@/components/ContactDrawer";
import CreateTaskDrawer from "@/components/CreateTaskDrawer";
import Breadcrumbs from "@/components/Breadcrumbs";
import { formatTaskDateTime } from "@/lib/taskDates";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import LMSTaskEditModal from "@/components/LMSTaskEditModal";
import FollowUpTaskForm from "@/components/FollowUpTaskForm";
import { supabaseClient } from "@/lib/supabaseClient";
import { PIPELINE_STAGES, type PipelineStageKey } from "@/lib/brandTheme";
import { formatMoney as sharedFormatMoney } from "@/lib/money";
import { DEAL_STAGES, LOST_REASONS, type DealStage } from "@/lib/dealStages";
import ActionLabel, { PHONE_ICON_BUTTON } from "@/components/ActionLabel";

const COLUMNS = DEAL_STAGES;
/** Closed columns list only their newest deals until expanded. */
const CLOSED_LIMIT = 10;
const CLOSED_LIMIT_STAGES: string[] = ["won", "lost"];
type LeadStatus = DealStage;
// Brand stage colour for each deal column (Mutant Leads pipeline stages).
// Bond-style pipeline: each column sits on its own soft tint.
const COLUMN_TINTS = ["#F7F4FB", "#FBF5FB", "#FCF7E6", "#FCF4F1", "#EFF2FB", "#F2F8EA", "#F6F5F2"];
const columnTint = (index: number) => COLUMN_TINTS[index % COLUMN_TINTS.length];
const COLUMN_STAGE: Record<LeadStatus, PipelineStageKey> = {
  discovery: "discovery",
  for_audit: "for_audit",
  qualified: "qualified",
  call_booked: "qualified",
  commercial_proposal: "qualified",
  proposal_sent: "qualified",
  sign_off: "qualified",
  for_invoicing: "qualified",
  reconnect: "reconnect",
  won: "won",
  lost: "lost",
};
type Answer = {
  id: string;
  question: string;
  answer: string | number | string[] | null;
};
type CRMUser = { id: string; full_name: string | null; email: string };
type LmsPayload = { leads: Lead[]; users: CRMUser[]; contacts: CRMContact[]; companies: CRMCompany[] };
/** Last deals list, kept for the session so moving between the board and a deal is instant. */
let lmsCache: LmsPayload | null = null;
type CRMContact = {
  id: string;
  company_id: string | null;
  /** Main company first, then the other companies the person works with. */
  company_ids?: string[];
  first_name: string;
  last_name: string;
  email: string | null;
};
type CRMCompany = { id: string; name: string; legal_name?: string | null };
const worksAt = (contact: CRMContact, companyId: string) => contact.company_id === companyId || (contact.company_ids ?? []).includes(companyId);
type History = {
  id: string;
  submission_id: string;
  from_status: LeadStatus | null;
  to_status: LeadStatus;
  event_type?: string;
  assigned_user_name?: string | null;
  changed_by_email: string | null;
  changed_at: string;
};
type TaskHistory = {
  id: string;
  task_id: string;
  action_type: string;
  field_name: string | null;
  old_value: string | null;
  new_value: string | null;
  changed_by_name: string | null;
  created_at: string;
};
type LeadTask = {
  id: string;
  lead_submission_id: string;
  name: string;
  content: string | null;
  content_saved_at?: string | null;
  completed_at?: string | null;
  updated_at?: string | null;
  updated_by_name?: string | null;
  status: "not_started" | "in_progress" | "completed";
  priority: "low" | "medium" | "high";
  type: string;
  activity_date: string | null;
  reminder_enabled: boolean;
  created_at: string;
  created_by_name: string | null;
  assigned_user_id: string | null;
  assigned_user_name: string | null;
  history: TaskHistory[];
};
type ContactDetails = {
  name: string;
  email: string;
  phone: string;
  website: string;
};
type Lead = {
  id: string;
  form_slug: string;
  website: string;
  email: string;
  questionnaire: Answer[];
  created_at: string;
  lead_status: LeadStatus;
  assigned_user_id: string | null;
  status_history: History[];
  tasks: LeadTask[];
  lead_name: string | null;
  contact_id: string | null;
  company_id: string | null;
  pipeline: string;
  amount: number;
  close_date: string | null;
  lost_reason: string | null;
  notes: DealNote[];
  contact?: ContactDetails;
};
type DealNote = { id: string; submission_id: string; body: string; author_name: string | null; created_at: string };

const taskLabels: Record<string, string> = {
  todo: "To do",
  email: "Email",
  call: "Call",
  whatsapp: "WhatsApp",
  online_meeting: "Online Meeting",
  in_person_meeting: "In-person Meeting",
  lunch: "Lunch",
  deadline: "Deadline",
};
const statusLabel = (status: LeadStatus | null) =>
  COLUMNS.find(([value]) => value === status)?.[1] || "Campaign Leads";
function sourceLabel(source: string) {
  if (source === "mm26-aeo") return "AEO";
  if (source === "mm26-pm") return "PM";
  if (source === "manual") return "Manual";
  return source
    .replace(/^mm\d+-/i, "")
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ") || "Unknown";
}
const textAnswer = (lead: Lead, ids: string[], match: string) => {
  const item = lead.questionnaire.find(
    (entry) =>
      ids.includes(entry.id) ||
      String(entry.question ?? "").toLowerCase().includes(match),
  );
  return Array.isArray(item?.answer)
    ? item.answer.join(", ")
    : item?.answer == null
      ? ""
      : String(item.answer);
};
const isContactAnswer = (item: Answer) =>
  [
    "firstName",
    "lastName",
    "fullName",
    "email",
    "phoneCountryCode",
    "countryCode",
    "mobile",
    "mobileNumber",
    "phone",
    "phoneNumber",
  ].includes(item.id) ||
  /first name|last name|full name|email|country calling code|mobile number|phone/i.test(
    String(item.question ?? ""),
  );
function getContact(lead: Lead): ContactDetails {
  if (lead.contact) return lead.contact;
  const first = textAnswer(lead, ["firstName"], "first name");
  const last = textAnswer(lead, ["lastName"], "last name");
  const code = textAnswer(
    lead,
    ["phoneCountryCode", "countryCode"],
    "country calling code",
  );
  const mobile = textAnswer(
    lead,
    ["mobile", "mobileNumber", "phone", "phoneNumber"],
    "mobile number",
  );
  return {
    name:
      textAnswer(lead, ["fullName"], "full name") ||
      [first, last].filter(Boolean).join(" "),
    email: textAnswer(lead, ["email"], "email") || lead.email,
    phone: [code, mobile].filter(Boolean).join(" "),
    website: lead.website,
  };
}
function leadName(lead: Lead) {
  return lead.lead_name || getContact(lead).name || lead.email;
}
function pipelineLabel(lead: Lead) {
  return lead.pipeline || "Mutant Leads";
}
function formatAmount(amount: number) {
  return sharedFormatMoney(amount, "AED", 2);
}
/** Deal amounts are entered before VAT; the board shows them with 5% VAT added. */
const withDealVat = (amount: number) => Math.round(amount * 1.05 * 100) / 100;
function relativeDue(date: string | null) {
  if (!date) return "No due date";
  const dueDate = new Date(date);
  if (Number.isNaN(dueDate.getTime())) return "No due date";
  const today = new Date();
  const dueDay = Date.UTC(
    dueDate.getFullYear(),
    dueDate.getMonth(),
    dueDate.getDate(),
  );
  const currentDay = Date.UTC(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  const days = Math.round((dueDay - currentDay) / 86400000);
  if (days === 0) return "due today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  if (days > 1) return `in ${days} days`;
  return `${Math.abs(days)} days overdue`;
}

function isOverdue(date: string | null) {
  if (!date) return false;
  const due = new Date(date);
  if (Number.isNaN(due.getTime())) return false;
  const today = new Date();
  return Date.UTC(due.getFullYear(), due.getMonth(), due.getDate()) < Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
}

function ownerName(users: CRMUser[], id: string | null) {
  if (!id) return null;
  const user = users.find((item) => item.id === id);
  return user ? user.full_name || user.email : null;
}

export default function DealsWorkspace({ dealId }: { dealId?: string }) {
  const router = useRouter();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [users, setUsers] = useState<CRMUser[]>([]);
  const [contacts, setContacts] = useState<CRMContact[]>([]);
  const [companies, setCompanies] = useState<CRMCompany[]>([]);
  const [selected, setSelected] = useState<Lead | null>(null);
  const [followUpFor, setFollowUpFor] = useState<LeadTask | null>(null);
  const [taskDetailId, setTaskDetailId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [answersExpanded, setAnswersExpanded] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [lostPrompt, setLostPrompt] = useState<{ id: string; reason: string } | null>(null);
  // The owner tab is in the address (?owner=), so Back and shared links keep it.
  const [assigneeFilter, setAssigneeFilter] = useUrlParam<string>("owner", "all");
  const [sourceFilter, setSourceFilter] = useState("all");
  // One pipeline: every deal lives in All Deals.
  const pipelineFilter = "all";
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [boardView, setBoardView] = useState<"cards" | "list">("cards");
  // Won and Lost columns show their first 10 deals until "+N more" is clicked.
  const [expandedStages, setExpandedStages] = useState<Set<string>>(new Set());
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "amount" | "close_date" | "name">("newest");
  const [dealSearch, setDealSearch] = useState("");
  const [createLeadOpen, setCreateLeadOpen] = useState(false);
  const [createLeadSaving, setCreateLeadSaving] = useState(false);
  const [createLeadError, setCreateLeadError] = useState("");
  const [newLeadName, setNewLeadName] = useState("");
  const [newContactId, setNewContactId] = useState("");
  const [newContactFirstName, setNewContactFirstName] = useState("");
  const [newContactLastName, setNewContactLastName] = useState("");
  const [newContactEmail, setNewContactEmail] = useState("");
  const [newCompanyId, setNewCompanyId] = useState("");
  const [newCompanyName, setNewCompanyName] = useState("");
  const [newOwnerId, setNewOwnerId] = useState("");
  // The lead name follows the company (its legal name, else its name) until someone types their own.
  const autoLeadName = useRef("");
  const fillLeadName = (next: string) => {
    setNewLeadName((current) => (!current.trim() || current === autoLeadName.current ? next : current));
    autoLeadName.current = next;
  };
  const [newPipeline, setNewPipeline] = useState("Mutant Leads");
  const [newLeadStatus, setNewLeadStatus] =
    useState<LeadStatus>("discovery");
  const [newAmount, setNewAmount] = useState("");
  const [newCloseDate, setNewCloseDate] = useState("");
  const [newCreateTask, setNewCreateTask] = useState(false);
  const [editContactId, setEditContactId] = useState<string | null>(null);
  const [taskFormOpen, setTaskFormOpen] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("task") === "new",
  );
  const [detailTab, setDetailTab] = useState<"overview" | "history">("overview");

  const authFetch = useCallback(async (url: string, init?: RequestInit) => {
    const { data } = await supabaseClient.auth.getSession();
    if (!data.session?.access_token)
      throw new Error("You need to be signed in.");
    return fetch(url, {
      ...init,
      headers: {
        ...init?.headers,
        Authorization: `Bearer ${data.session.access_token}`,
      },
    });
  }, []);
  const applyResult = useCallback(
    (result: LmsPayload, full: boolean) => {
      const normalized = result.leads.map((lead: Lead) => ({
        ...lead,
        contact: getContact(lead),
        questionnaire: lead.questionnaire.filter((item) => !isContactAnswer(item)),
      }));
      if (full) {
        setLeads(normalized);
        lmsCache = { ...result, leads: normalized };
      } else {
        // A single deal: merge it into whatever list we already have.
        setLeads((items) => {
          const found = normalized[0];
          if (!found) return items;
          return items.some((lead) => lead.id === found.id) ? items.map((lead) => (lead.id === found.id ? found : lead)) : [found, ...items];
        });
      }
      setUsers(result.users);
      setContacts(result.contacts);
      setCompanies(result.companies);
      setSelected((current) => {
        const wanted = dealId ?? current?.id;
        if (!wanted) return null;
        return normalized.find((lead: Lead) => lead.id === wanted) || (full ? current : current ?? null);
      });
    },
    [dealId],
  );
  const fetchLms = useCallback(
    async (id?: string) => {
      const response = await authFetch(id ? `/api/lms?id=${encodeURIComponent(id)}` : "/api/lms");
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load deals.");
      return result as LmsPayload;
    },
    [authFetch],
  );
  const loadLeads = useCallback(async () => {
    applyResult(await fetchLms(), true);
  }, [applyResult, fetchLms]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Show what we already have straight away (from the last visit), then refresh in the background.
      if (lmsCache) {
        applyResult(lmsCache, true);
        setLoading(false);
      } else if (dealId) {
        // Opening one deal: load just that deal first, the rest of the list follows.
        try {
          const single = await fetchLms(dealId);
          if (!cancelled) {
            applyResult(single, false);
            setLoading(false);
          }
        } catch {
          /* fall through to the full load */
        }
      }
      try {
        const full = await fetchLms();
        if (!cancelled) applyResult(full, true);
      } catch (reason) {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "Unable to load deals.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applyResult, fetchLms, dealId]);
  const filteredLeads = useMemo(() => {
    const term = dealSearch.trim().toLowerCase();
    const rows = leads.filter(
      (lead) =>
        (assigneeFilter === "all" ||
          (assigneeFilter === "unassigned"
            ? !lead.assigned_user_id
            : lead.assigned_user_id === assigneeFilter)) &&
        (sourceFilter === "all" || lead.form_slug === sourceFilter) &&
        (pipelineFilter === "all" || pipelineLabel(lead) === pipelineFilter) &&
        (!overdueOnly || lead.tasks.some((task) => task.status !== "completed" && isOverdue(task.activity_date))) &&
        (!term ||
          [leadName(lead), lead.email, lead.website, lead.contact?.name]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(term))),
    );
    const byDate = (lead: Lead) => new Date(lead.created_at).getTime() || 0;
    return rows.sort((a, b) => {
      switch (sortBy) {
        case "oldest":
          return byDate(a) - byDate(b);
        case "amount":
          return Number(b.amount || 0) - Number(a.amount || 0);
        case "close_date":
          return (a.close_date ? new Date(a.close_date).getTime() : Infinity) - (b.close_date ? new Date(b.close_date).getTime() : Infinity);
        case "name":
          return leadName(a).localeCompare(leadName(b), undefined, { sensitivity: "base" });
        default:
          return byDate(b) - byDate(a);
      }
    });
  }, [assigneeFilter, dealSearch, leads, overdueOnly, pipelineFilter, sortBy, sourceFilter]);
  const ownerTabs = useMemo(() => {
    const counts = new Map<string, number>();
    for (const lead of leads) {
      if (pipelineFilter !== "all" && pipelineLabel(lead) !== pipelineFilter) continue;
      const key = lead.assigned_user_id || "unassigned";
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const named = users
      .filter((user) => counts.has(user.id))
      .map((user) => ({ id: user.id, label: (user.full_name || user.email).split(" ")[0], count: counts.get(user.id) ?? 0 }))
      .sort((a, b) => b.count - a.count);
    return counts.has("unassigned") ? [...named, { id: "unassigned", label: "Unassigned", count: counts.get("unassigned") ?? 0 }] : named;
  }, [leads, pipelineFilter, users]);
  const sourceOptions = useMemo(
    () =>
      Array.from(new Set(leads.map((lead) => lead.form_slug))).sort((a, b) =>
        sourceLabel(a).localeCompare(sourceLabel(b)),
      ),
    [leads],
  );
  const taskToEdit = useMemo(
    () =>
      taskDetailId
        ? leads.flatMap((lead) => lead.tasks).find((task) => task.id === taskDetailId) || null
        : null,
    [leads, taskDetailId],
  );
  const grouped = useMemo(
    () =>
      Object.fromEntries(
        COLUMNS.map(([status]) => [
          status,
          filteredLeads.filter((lead) => lead.lead_status === status),
        ]),
      ),
    [filteredLeads],
  );
  async function addNote(id: string, body: string) {
    const response = await authFetch("/api/lms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add_note", leadId: id, notes: body }),
    });
    const result = await response.json();
    if (!response.ok || !result.note) throw new Error(result.error || "Unable to add the note.");
    const note = result.note as DealNote;
    setLeads((items) => items.map((lead) => (lead.id === id ? { ...lead, notes: [note, ...(lead.notes ?? [])] } : lead)));
    setSelected((lead) => (lead?.id === id ? { ...lead, notes: [note, ...(lead.notes ?? [])] } : lead));
  }

  async function deleteNote(id: string, noteId: string) {
    const response = await authFetch("/api/lms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_note", noteId }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Unable to delete the note.");
    const drop = (lead: Lead) => (lead.id === id ? { ...lead, notes: (lead.notes ?? []).filter((note) => note.id !== noteId) } : lead);
    setLeads((items) => items.map(drop));
    setSelected((lead) => (lead ? drop(lead) : lead));
  }

  async function changeLostReason(id: string, lostReason: string) {
    setLeads((items) => items.map((lead) => (lead.id === id ? { ...lead, lost_reason: lostReason } : lead)));
    setSelected((lead) => (lead?.id === id ? { ...lead, lost_reason: lostReason } : lead));
    const response = await authFetch("/api/lms", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, lostReason }),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      setError(result.error || "Unable to save the lost reason.");
    }
  }

  async function moveLead(id: string, status: LeadStatus, lostReason?: string) {
    // Moving to Lost needs a reason first (Meta only counts some lost reasons as qualified leads).
    if (status === "lost" && !lostReason) {
      setDraggedId(null);
      setLostPrompt({ id, reason: "" });
      return;
    }
    const previous = leads;
    const previousSelected = selected;
    setLeads((items) =>
      items.map((lead) =>
        lead.id === id ? { ...lead, lead_status: status, lost_reason: lostReason ?? null } : lead,
      ),
    );
    setSelected((lead) =>
      lead?.id === id ? { ...lead, lead_status: status, lost_reason: lostReason ?? null } : lead,
    );
    setDraggedId(null);

    try {
      const response = await authFetch("/api/lms", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status, ...(lostReason ? { lostReason } : {}) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to move deal.");
      if (result.history) {
        setLeads((items) =>
          items.map((lead) =>
            lead.id === id
              ? {
                  ...lead,
                  status_history: [result.history, ...lead.status_history],
                }
              : lead,
          ),
        );
        setSelected((lead) =>
          lead?.id === id
            ? {
                ...lead,
                status_history: [result.history, ...lead.status_history],
              }
            : lead,
        );
      }
    } catch (reason) {
      setLeads(previous);
      setSelected((lead) => (lead?.id === id ? previousSelected : lead));
      setError(
        reason instanceof Error ? reason.message : "Unable to move deal.",
      );
    }
  }
  async function assignLead(lead: Lead, assignedUserId: string | null) {
    const previous = lead.assigned_user_id;
    setLeads((items) =>
      items.map((item) =>
        item.id === lead.id
          ? { ...item, assigned_user_id: assignedUserId }
          : item,
      ),
    );
    setSelected((item) =>
      item?.id === lead.id
        ? { ...item, assigned_user_id: assignedUserId }
        : item,
    );
    try {
      const response = await authFetch("/api/lms", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: lead.id, assignedUserId }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Unable to assign deal.");
      if (result.history) {
        setLeads((items) =>
          items.map((item) =>
            item.id === lead.id
              ? {
                  ...item,
                  status_history: [result.history, ...item.status_history],
                }
              : item,
          ),
        );
        setSelected((item) =>
          item?.id === lead.id
            ? {
                ...item,
                status_history: [result.history, ...item.status_history],
              }
            : item,
        );
      }
    } catch (reason) {
      setLeads((items) =>
        items.map((item) =>
          item.id === lead.id ? { ...item, assigned_user_id: previous } : item,
        ),
      );
      setSelected((item) =>
        item?.id === lead.id ? { ...item, assigned_user_id: previous } : item,
      );
      setError(
        reason instanceof Error ? reason.message : "Unable to assign deal.",
      );
    }
  }

  async function completeTask(task: LeadTask) {
    // Record when it was marked done and by whom: the deal history shows that, not the due date.
    const now = new Date().toISOString();
    const { data: authData } = await supabaseClient.auth.getUser();
    const authUser = authData.user;
    const meta = (authUser?.user_metadata ?? {}) as Record<string, unknown>;
    const doneBy =
      [meta.first_name, meta.last_name].filter((value): value is string => typeof value === "string" && Boolean(value)).join(" ") ||
      (typeof meta.full_name === "string" ? meta.full_name : "") ||
      authUser?.email ||
      null;
    const updateTask = (lead: Lead) => ({
      ...lead,
      tasks: lead.tasks.map((item) =>
        item.id === task.id ? { ...item, status: "completed" as const, completed_at: now, updated_at: now, updated_by_name: doneBy } : item,
      ),
    });
    setLeads((items) => items.map((lead) => updateTask(lead)));
    setSelected((lead) => (lead ? updateTask(lead) : lead));

    const { error: completeError } = await supabaseClient
      .from("tasks")
      .update({ status: "completed", completed_at: now, updated_at: now, updated_by_user_id: authUser?.id ?? null, updated_by_name: doneBy })
      .eq("id", task.id);

    if (completeError) {
      setLeads((items) =>
        items.map((lead) => ({
          ...lead,
          tasks: lead.tasks.map((item) =>
            item.id === task.id ? task : item,
          ),
        })),
      );
      setSelected((lead) =>
        lead
          ? {
              ...lead,
              tasks: lead.tasks.map((item) =>
                item.id === task.id ? task : item,
              ),
            }
          : lead,
      );
      setError(completeError.message || "Unable to complete task.");
      return;
    }
    setFollowUpFor(task);
  }
  async function updateDealDetails(
    lead: Lead,
    changes: {
      amount?: number;
      companyId?: string | null;
      closeDate?: string | null;
    },
  ) {
    try {
      const response = await authFetch("/api/lms", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: lead.id, ...changes }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Unable to update deal details.");
      }
      setLeads((items) =>
        items.map((item) =>
          item.id === lead.id ? { ...item, ...result.lead } : item,
        ),
      );
      setSelected((item) =>
        item?.id === lead.id ? { ...item, ...result.lead } : item,
      );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to update deal details.",
      );
    }
  }
  function toggleTaskForm() {
    setTaskFormOpen((open) => !open);
  }


  async function createLead(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateLeadSaving(true);
    setCreateLeadError("");
    try {
      const response = await authFetch("/api/lms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_lead",
          leadName: newLeadName,
          contactId:
            newContactId && newContactId !== "__create_new__"
              ? newContactId
              : null,
          newContactFirstName:
            newContactId === "__create_new__" ? newContactFirstName : null,
          newContactLastName:
            newContactId === "__create_new__" ? newContactLastName : null,
          newContactEmail:
            newContactId === "__create_new__" ? newContactEmail : null,
          createNewContact: newContactId === "__create_new__",
          companyId:
            newCompanyId && newCompanyId !== "__create_new__"
              ? newCompanyId
              : null,
          newCompanyName:
            newCompanyId === "__create_new__" ? newCompanyName : null,
          assignedUserId: newOwnerId,
          pipeline: newPipeline,
          leadStatus: newLeadStatus,
          amount: newAmount || 0,
          closeDate: newCloseDate || null,
          createTask: newCreateTask,
        }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Unable to create deal.");
      setCreateLeadOpen(false);
      setNewLeadName("");
      autoLeadName.current = "";
      setNewContactId("");
      setNewContactFirstName("");
      setNewContactLastName("");
      setNewContactEmail("");
      setNewCompanyId("");
      setNewCompanyName("");
      setNewOwnerId("");
      setNewPipeline("Mutant Leads");
      setNewLeadStatus("discovery");
      setNewAmount("");
      setNewCloseDate("");
      setNewCreateTask(false);
      await loadLeads();
    } catch (reason) {
      setCreateLeadError(
        reason instanceof Error ? reason.message : "Unable to create deal.",
      );
    } finally {
      setCreateLeadSaving(false);
    }
  }

  return (
    <main className="min-h-full">
      {!dealId && (
      <>
      <div className="mb-4 space-y-4">
        {/* Title: pipeline + create */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold text-slate-900">All Deals</h1>
          <button
            type="button"
            onClick={() => {
              setCreateLeadError("");
              // The owner starts as whoever is creating the deal; they can type another name.
              void supabaseClient.auth.getUser().then(({ data }) => {
                if (data.user) setNewOwnerId((current) => current || data.user!.id);
              });
              setCreateLeadOpen(true);
            }}
            aria-label="Create a deal" title="Create a deal" className={`${PHONE_ICON_BUTTON} rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90`}
          >
            <ActionLabel icon="plus" label="Create a deal" />
          </button>
        </div>

        {/* Owner tabs */}
        <div className="flex gap-1 overflow-x-auto border-b border-slate-200 scrollbar-hide overflow-y-hidden">
          {[{ id: "all", label: "All deals", count: pipelineFilter === "all" ? leads.length : leads.filter((lead) => pipelineLabel(lead) === pipelineFilter).length }, ...ownerTabs].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setAssigneeFilter(tab.id)}
              className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${
                assigneeFilter === tab.id ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {tab.label} <span className="text-slate-400">{tab.count}</span>
            </button>
          ))}
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex rounded-full border border-[#ECEAE4] bg-white p-1">
              {(["cards", "list"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setBoardView(mode)}
                  className={`rounded-full px-4 py-1.5 text-sm font-medium ${boardView === mode ? "bg-[#111111] text-white" : "text-[#6B6A65] hover:text-[#111111]"}`}
                >
                  {mode === "cards" ? "Cards" : "List"}
                </button>
              ))}
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-sm font-medium text-slate-700">
              {filteredLeads.length.toLocaleString("en-GB")} {filteredLeads.length === 1 ? "deal" : "deals"}
            </span>
            {(sourceFilter !== "all" || overdueOnly) && (
              <button
                type="button"
                onClick={() => {
                  setSourceFilter("all");
                  setOverdueOnly(false);
                }}
                className="text-sm text-slate-500 hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-sm font-semibold text-brand-olive">
              Sort
              <select
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value as typeof sortBy)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm font-normal text-slate-900"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="amount">Highest amount</option>
                <option value="close_date">Close date</option>
                <option value="name">Deal name</option>
              </select>
            </label>
            <div className="relative">
              <button
                type="button"
                onClick={() => setFilterMenuOpen((open) => !open)}
                className="text-sm font-semibold text-brand-olive hover:underline"
              >
                Filter{sourceFilter !== "all" || overdueOnly ? " •" : ""}
              </button>
              {filterMenuOpen && (
                <div className="absolute right-0 top-7 z-30 w-72 space-y-3 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
                  <label className="block text-xs font-semibold text-slate-600">
                    Source
                    <select
                      value={sourceFilter}
                      onChange={(event) => setSourceFilter(event.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm font-normal text-slate-900"
                    >
                      <option value="all">All sources</option>
                      {sourceOptions.map((source) => (
                        <option key={source} value={source}>
                          {sourceLabel(source)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" checked={overdueOnly} onChange={(event) => setOverdueOnly(event.target.checked)} className="h-4 w-4 rounded border-slate-300" />
                    Only deals with an overdue task
                  </label>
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
                value={dealSearch}
                onChange={(event) => setDealSearch(event.target.value)}
                placeholder="Deal name"
                className="h-9 w-56 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-olive focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>
      {error && (
        <div className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}
      {loading ? (
        boardView === "list" ? (
          <div className="space-y-2">
            {Array.from({ length: 8 }, (_, index) => (
              <div key={index} className="h-12 animate-pulse rounded-xl border border-[#ECEAE4] bg-white/60" />
            ))}
          </div>
        ) : (
          <BoardSkeleton />
        )
      ) : boardView === "list" ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr className="text-left">
                  {["Deal", "Stage", "Contact", "Amount", "Owner", "Next task", "Close date", "Source", "Created"].map((heading, index) => (
                    <th
                      key={heading}
                      className={`whitespace-nowrap border-b border-slate-200 bg-white px-4 py-3 font-semibold text-slate-900 ${index === 0 ? "sticky left-0 z-10 min-w-[240px] border-r" : ""}`}
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredLeads.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-12 text-center text-slate-500">
                      No deals match. Try another tab, filter or search.
                    </td>
                  </tr>
                ) : (
                  filteredLeads.map((lead) => {
                    const nextTask = lead.tasks.filter((task) => task.status !== "completed").sort((x, y) => (x.activity_date ?? "9").localeCompare(y.activity_date ?? "9"))[0];
                    return (
                      <tr
                        key={lead.id}
                        onClick={() => router.push(`/lms/${lead.id}`)}
                        className="group cursor-pointer hover:bg-slate-50"
                      >
                        <td className="sticky left-0 z-10 border-b border-r border-slate-200 bg-white px-4 py-3 font-medium text-slate-900 group-hover:bg-slate-50">
                          <span className="underline decoration-slate-300 underline-offset-2">{leadName(lead)}</span>
                        </td>
                        <td className="whitespace-nowrap border-b border-slate-100 px-4 py-3 text-slate-700">{statusLabel(lead.lead_status)}</td>
                        <td className="whitespace-nowrap border-b border-slate-100 px-4 py-3 text-slate-700">{lead.contact?.name || <span className="text-slate-400">--</span>}</td>
                        <td className="whitespace-nowrap border-b border-slate-100 px-4 py-3 text-slate-700">{formatAmount(withDealVat(Number(lead.amount || 0)))}</td>
                        <td className="whitespace-nowrap border-b border-slate-100 px-4 py-3 text-slate-700">{ownerName(users, lead.assigned_user_id) || <span className="text-slate-400">Unassigned</span>}</td>
                        <td className="whitespace-nowrap border-b border-slate-100 px-4 py-3">
                          {nextTask ? (
                            <span className={isOverdue(nextTask.activity_date) ? "text-orange-600" : "text-slate-700"}>
                              {taskLabels[nextTask.type] || nextTask.type} · {relativeDue(nextTask.activity_date)}
                            </span>
                          ) : (
                            <span className="text-slate-400">--</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap border-b border-slate-100 px-4 py-3 text-slate-700">
                          {lead.close_date ? new Date(lead.close_date).toLocaleDateString("en-GB") : <span className="text-slate-400">--</span>}
                        </td>
                        <td className="whitespace-nowrap border-b border-slate-100 px-4 py-3 text-slate-700">{sourceLabel(lead.form_slug)}</td>
                        <td className="whitespace-nowrap border-b border-slate-100 px-4 py-3 text-slate-500">{new Date(lead.created_at).toLocaleDateString("en-GB")}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        // One scroll area for the stage headers and their cards, so swiping can't pull them apart; a scrollbar sits
        // above and below the board for mouse users.
        <DualScrollX className="deals-board">
          <div className="min-w-max" aria-label="Deal stages">
            <div className="flex gap-3">
              {COLUMNS.map(([status, label], columnIndex) => (
                <header key={status} className="w-72 shrink-0 rounded-t-[24px] border border-b-0 border-dashed border-[#E4E1DA] px-4 pb-2 pt-4" style={{ backgroundColor: columnTint(columnIndex) }}>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="flex min-w-0 items-center gap-2 text-[15px] font-semibold text-[#111111]">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: PIPELINE_STAGES[COLUMN_STAGE[status]].background }}
                      />
                      <span className="truncate">{label}</span>
                    </h2>
                    <span className="text-sm text-slate-500">{grouped[status].length}</span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
                    <span>Est. revenue</span>
                    <span className="font-medium text-slate-700">
                      {formatAmount(withDealVat(grouped[status].reduce((total, lead) => total + Number(lead.amount || 0), 0)))}
                    </span>
                  </div>
                </header>
              ))}
            </div>
            <div className="flex items-stretch gap-3">
              {COLUMNS.map(([status, label], columnIndex) => (
                <section
                  key={status}
                  aria-label={label}
                  className="w-72 shrink-0 rounded-b-[24px] border border-t-0 border-dashed border-[#E4E1DA] p-3"
                  style={{ backgroundColor: columnTint(columnIndex) }}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => draggedId && moveLead(draggedId, status)}
                >
                  <div className="min-h-32 space-y-3">
                    {(CLOSED_LIMIT_STAGES.includes(status) && !expandedStages.has(status) ? grouped[status].slice(0, CLOSED_LIMIT) : grouped[status]).map((lead) => {
                      const openTasks = lead.tasks
                        .filter((task) => task.status !== "completed")
                        .sort((x, y) => (x.activity_date ?? "9").localeCompare(y.activity_date ?? "9"));
                      const nextTask = openTasks[0];
                      const owner = ownerName(users, lead.assigned_user_id);
                      const openDeal = () => router.push(`/lms/${lead.id}`);
                      return (
                        <div
                          key={lead.id}
                          role="button"
                          tabIndex={0}
                          draggable
                          onDragStart={() => setDraggedId(lead.id)}
                          onClick={openDeal}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              openDeal();
                            }
                          }}
                          className="block w-full cursor-grab overflow-hidden rounded-[18px] border border-[#EFEDE8] bg-white text-left shadow-[0_1px_2px_rgba(17,17,17,0.04)] transition-shadow hover:shadow-[0_10px_28px_rgba(17,17,17,0.08)]"
                        >
                          <div className="space-y-1.5 p-3.5">
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-[14px] font-semibold leading-snug text-[#111111]">{leadName(lead)}</span>
                              <span
                                title={lead.form_slug}
                                className="inline-flex max-w-24 shrink-0 items-center rounded-full border border-brand-hairline px-1.5 py-0.5 text-[10px] font-medium uppercase text-brand-muted"
                              >
                                <span className="truncate">{sourceLabel(lead.form_slug)}</span>
                              </span>
                            </div>
                            {lead.contact?.name && (
                              <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-brand-olive-tint/70 px-2 py-0.5 text-xs text-brand-brown">
                                <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
                                  <circle cx="12" cy="12" r="10" />
                                  <circle cx="12" cy="10" r="3" />
                                  <path d="M6.2 18.4a7 7 0 0 1 11.6 0" />
                                </svg>
                                <span className="truncate">{lead.contact.name}</span>
                              </span>
                            )}
                            <p className="pt-1 text-[20px] font-semibold tracking-[-0.03em] text-[#111111]" title={`${formatAmount(Number(lead.amount || 0))} before VAT`}>{formatAmount(withDealVat(Number(lead.amount || 0)))}</p>
                            {owner && <p className="truncate text-xs text-slate-500">{owner}</p>}
                            {lead.close_date && (
                              <p className="text-xs text-slate-400">Close date: {new Date(lead.close_date).toLocaleDateString("en-GB")}</p>
                            )}
                          </div>
                          <div className="border-t border-slate-100 px-3.5 py-2">
                            {nextTask ? (
                              <div className="flex items-center gap-2 text-xs">
                                {isOverdue(nextTask.activity_date) ? (
                                  <svg className="h-4 w-4 shrink-0 text-orange-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                                    <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
                                    <path d="M12 9v4M12 17h.01" />
                                  </svg>
                                ) : (
                                  <svg className="h-4 w-4 shrink-0 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                                    <circle cx="12" cy="12" r="9" />
                                    <path d="M12 7v5l3 2" />
                                  </svg>
                                )}
                                <span className="min-w-0 flex-1 truncate font-medium text-slate-700">{taskLabels[nextTask.type] || nextTask.type}</span>
                                <span className={isOverdue(nextTask.activity_date) ? "shrink-0 text-orange-600" : "shrink-0 text-slate-400"}>
                                  {relativeDue(nextTask.activity_date)}
                                </span>
                                <button
                                  type="button"
                                  title="Mark as done"
                                  aria-label="Mark task as done"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    void completeTask(nextTask);
                                  }}
                                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-emerald-600 hover:bg-emerald-50"
                                >
                                  <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="m5 12 4 4L19 6" />
                                  </svg>
                                </button>
                                <button
                                  type="button"
                                  title="Edit task"
                                  aria-label="Edit task"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setTaskDetailId(nextTask.id);
                                  }}
                                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
                                >
                                  <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 20h9" />
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
                                  </svg>
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  router.push(`/lms/${lead.id}?task=new`);
                                }}
                                className="w-full py-0.5 text-center text-xs font-semibold text-brand-olive hover:underline"
                              >
                                Choose action ▾
                              </button>
                            )}
                            {openTasks.length > 1 && (
                              <p className="mt-1 text-[11px] text-slate-400">+{openTasks.length - 1} more open task{openTasks.length > 2 ? "s" : ""}</p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {CLOSED_LIMIT_STAGES.includes(status) && grouped[status].length > CLOSED_LIMIT && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedStages((current) => {
                            const next = new Set(current);
                            if (next.has(status)) next.delete(status);
                            else next.add(status);
                            return next;
                          })
                        }
                        className="block w-full px-1 py-1 text-left text-sm font-semibold text-[#111111] hover:underline"
                      >
                        {expandedStages.has(status) ? "Show less" : `+${grouped[status].length - CLOSED_LIMIT} more`}
                      </button>
                    )}
                  </div>
                </section>
              ))}
            </div>
          </div>
        </DualScrollX>
      )}
      </>
      )}
      {createLeadOpen && (
        <div
          className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 p-2 sm:p-6"
          onMouseDown={(event) =>
            event.target === event.currentTarget && setCreateLeadOpen(false)
          }
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-lead-title"
            className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-5 py-3.5">
              <h2
                id="create-lead-title"
                className="text-lg font-semibold text-slate-900"
              >
                Create a deal
              </h2>
              <button
                type="button"
                onClick={() => setCreateLeadOpen(false)}
                aria-label="Close create deal form"
                className="rounded-lg p-2 text-xl leading-none text-slate-500 hover:bg-slate-100"
              >
                ×
              </button>
            </div>
            <form
              onSubmit={createLead}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
                <div className="block text-xs font-medium text-slate-600">
                  Associate deal with a company
                  <TypePicker
                    ariaLabel="Company"
                    required={newContactId === "__create_new__"}
                    value={newCompanyId}
                    placeholder="Type a company name"
                    actions={[{ value: "__create_new__", label: "+ Create new company" }]}
                    options={companies.map((company) => ({ value: company.id, label: company.name }))}
                    onChange={(companyId) => {
                      setNewCompanyId(companyId);
                      if (companyId !== "__create_new__") setNewCompanyName("");
                      const company = companies.find((item) => item.id === companyId);
                      fillLeadName(company ? (company.legal_name || "").trim() || company.name : "");
                      // A contact from another company no longer fits.
                      const contact = contacts.find((item) => item.id === newContactId);
                      if (contact && !worksAt(contact, companyId)) setNewContactId("");
                    }}
                  />
                </div>
                {newCompanyId === "__create_new__" && (
                  <label className="block text-xs font-medium text-slate-600">
                    New company name <span className="text-rose-500">*</span>
                    <input
                      required
                      autoFocus
                      value={newCompanyName}
                      onChange={(event) => {
                        setNewCompanyName(event.target.value);
                        fillLeadName(event.target.value);
                      }}
                      placeholder="Enter company name"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900"
                    />
                  </label>
                )}
                <div className="block text-xs font-medium text-slate-600">
                  Associate deal with a contact
                  <TypePicker
                    ariaLabel="Contact"
                    value={newContactId}
                    placeholder={newCompanyId && newCompanyId !== "__create_new__" ? "Type a contact at this company" : "Type a contact name"}
                    actions={[{ value: "__create_new__", label: "+ Create new contact" }]}
                    options={contacts
                      .filter((contact) => !newCompanyId || newCompanyId === "__create_new__" || worksAt(contact, newCompanyId))
                      .map((contact) => ({
                        value: contact.id,
                        label: [contact.first_name, contact.last_name].filter(Boolean).join(" ") || contact.email || "Unnamed contact",
                        hint: newCompanyId ? contact.email ?? undefined : companies.find((company) => company.id === contact.company_id)?.name,
                      }))}
                    onChange={(contactId) => {
                      setNewContactId(contactId);
                      if (contactId !== "__create_new__") {
                        setNewContactFirstName("");
                        setNewContactLastName("");
                        setNewContactEmail("");
                      }
                      const contact = contacts.find((item) => item.id === contactId);
                      if (contact?.company_id && !worksAt(contact, newCompanyId)) {
                        setNewCompanyId(contact.company_id);
                        const company = companies.find((item) => item.id === contact.company_id);
                        if (company) fillLeadName((company.legal_name || "").trim() || company.name);
                      }
                    }}
                  />
                </div>
                {newContactId === "__create_new__" && (
                  <div className="grid gap-3 rounded-xl border border-brand-olive-tint bg-brand-olive-tint/50 p-3 sm:grid-cols-2">
                    <label className="block text-xs font-medium text-slate-600">
                      First name <span className="text-rose-500">*</span>
                      <input
                        required
                        autoFocus
                        value={newContactFirstName}
                        onChange={(event) =>
                          setNewContactFirstName(event.target.value)
                        }
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900"
                      />
                    </label>
                    <label className="block text-xs font-medium text-slate-600">
                      Last name <span className="text-rose-500">*</span>
                      <input
                        required
                        value={newContactLastName}
                        onChange={(event) =>
                          setNewContactLastName(event.target.value)
                        }
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900"
                      />
                    </label>
                    <label className="block text-xs font-medium text-slate-600 sm:col-span-2">
                      Email
                      <input
                        type="email"
                        value={newContactEmail}
                        onChange={(event) =>
                          setNewContactEmail(event.target.value)
                        }
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900"
                      />
                    </label>
                    <p className="text-xs text-slate-500 sm:col-span-2">
                      The contact is saved under the company above.
                    </p>
                  </div>
                )}
                <label className="block text-xs font-medium text-slate-600">
                  Lead name <span className="text-rose-500">*</span>
                  <input
                    required
                    value={newLeadName}
                    onChange={(event) => setNewLeadName(event.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900"
                  />
                </label>
                <div className="block text-xs font-medium text-slate-600">
                  Lead owner <span className="text-rose-500">*</span>
                  <TypePicker
                    ariaLabel="Lead owner"
                    required
                    value={newOwnerId}
                    placeholder="Type a name"
                    options={users.map((user) => ({ value: user.id, label: user.full_name || user.email }))}
                    onChange={setNewOwnerId}
                  />
                </div>
                <label className="block text-xs font-medium text-slate-600">
                  Deal stage <span className="text-rose-500">*</span>
                  <select
                    required
                    value={newLeadStatus}
                    onChange={(event) =>
                      setNewLeadStatus(event.target.value as LeadStatus)
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900"
                  >
                    {COLUMNS.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-medium text-slate-600">
                  Amount before VAT (⃃)
                  <div className="relative mt-1.5">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={newAmount}
                      onChange={(event) => setNewAmount(event.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 pr-14 text-sm font-normal text-slate-900"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500">
                      ⃃
                    </span>
                  </div>
                </label>
                <label className="block text-xs font-medium text-slate-600">
                  Close date
                  <input
                    type="date"
                    value={newCloseDate}
                    onChange={(event) => setNewCloseDate(event.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900"
                  />
                </label>
                <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={newCreateTask}
                    onChange={(event) => setNewCreateTask(event.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-brand-olive"
                  />
                  Create a task to follow up on this lead
                </label>
                {createLeadError && (
                  <p
                    role="alert"
                    className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700"
                  >
                    {createLeadError}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
                <button
                  type="button"
                  onClick={() => setCreateLeadOpen(false)}
                  className="rounded-full border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  disabled={createLeadSaving}
                  className="rounded-full bg-brand-brown px-6 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  {createLeadSaving ? "Creating…" : "Create"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {taskToEdit && (
        <LMSTaskEditModal
          task={taskToEdit}
          users={users}
          onClose={() => setTaskDetailId(null)}
          onSave={loadLeads}
        />
      )}
      {followUpFor && (
        <FollowUpTaskForm
          variant="modal"
          task={{
            id: followUpFor.id,
            name: followUpFor.name,
            priority: followUpFor.priority,
            type: followUpFor.type,
            source: "operations",
            project_id: null,
            lead_submission_id: followUpFor.lead_submission_id,
            assigned_user_id: followUpFor.assigned_user_id,
          }}
          onSkip={() => setFollowUpFor(null)}
          onCreated={() => {
            setFollowUpFor(null);
            void loadLeads();
          }}
        />
      )}
      {dealId && (
        <DealDetailView
          deal={selected}
          loading={loading}
          error={error}
          leads={leads}
          users={users}
          companies={companies}
          detailTab={detailTab}
          setDetailTab={setDetailTab}
          answersExpanded={answersExpanded}
          setAnswersExpanded={setAnswersExpanded}
          onBack={() => router.push("/lms")}
          onMove={(status) => selected && moveLead(selected.id, status)}
          onLostReason={(reason) => selected && changeLostReason(selected.id, reason)}
          onAddNote={(body) => (selected ? addNote(selected.id, body) : Promise.resolve())}
          onDeleteNote={(noteId) => (selected ? deleteNote(selected.id, noteId) : Promise.resolve())}
          onAssign={(userId) => selected && assignLead(selected, userId)}
          onUpdate={(changes) => selected && updateDealDetails(selected, changes)}
          onCompleteTask={completeTask}
          onEditTask={setTaskDetailId}
          taskFormOpen={taskFormOpen}
          onToggleTaskForm={toggleTaskForm}
          taskForm={null}
          onEditContact={setEditContactId}
        />
      )}

      {lostPrompt && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 p-4" onClick={(event) => event.target === event.currentTarget && setLostPrompt(null)}>
          <div role="dialog" aria-label="Why was this deal lost?" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
            <h2 className="text-lg font-semibold text-slate-900">Why was this deal lost?</h2>
            <div className="mt-4 space-y-2">
              {LOST_REASONS.map((reason) => (
                <label key={reason} className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 hover:bg-slate-50">
                  <input type="radio" name="lost-reason" checked={lostPrompt.reason === reason} onChange={() => setLostPrompt({ ...lostPrompt, reason })} />
                  {reason}
                </label>
              ))}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setLostPrompt(null)} className="rounded-full px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
                Cancel
              </button>
              <button
                type="button"
                disabled={!lostPrompt.reason}
                onClick={() => {
                  const { id, reason } = lostPrompt;
                  setLostPrompt(null);
                  void moveLead(id, "lost", reason);
                }}
                className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                Mark as Lost
              </button>
            </div>
          </div>
        </div>
      )}

      {editContactId && (
        <ContactDrawer
          contactId={editContactId}
          onClose={() => setEditContactId(null)}
          onSaved={() => {
            setEditContactId(null);
            void loadLeads();
          }}
          onDeleted={() => void loadLeads()}
        />
      )}

      {taskFormOpen && selected && (
        <CreateTaskDrawer
          users={users.map((user) => ({ id: user.id, name: user.full_name || user.email }))}
          defaultAssigneeId={selected.assigned_user_id || null}
          submit={async (draft) => {
            try {
              const response = await authFetch("/api/lms", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  leadId: selected.id,
                  taskType: draft.type,
                  status: "in_progress",
                  name: draft.name,
                  dueDate: draft.dueDate,
                  dueTime: draft.dueTime,
                  priority: draft.priority,
                  notes: draft.notes,
                  assignedUserId: draft.assigneeId,
                  reminder: draft.reminder,
                }),
              });
              const result = await response.json();
              if (!response.ok) return result.error || "Unable to create task.";
              // Show the new task straight away; the full reload takes several seconds.
              const created = result.task as LeadTask | undefined;
              if (created) {
                const addTask = (lead: Lead) =>
                  lead.id === created.lead_submission_id ? { ...lead, tasks: [...lead.tasks, created] } : lead;
                setLeads((items) => items.map(addTask));
                setSelected((current) => (current ? addTask(current) : current));
              }
              void loadLeads().catch(() => null);
              return null;
            } catch (reason) {
              return reason instanceof Error ? reason.message : "Unable to create task.";
            }
          }}
          onClose={() => setTaskFormOpen(false)}
          onCreated={() => setTaskFormOpen(false)}
        />
      )}
    </main>
  );
}

function daysSince(date: string | null | undefined) {
  if (!date) return 0;
  const then = new Date(date);
  if (Number.isNaN(then.getTime())) return 0;
  return Math.max(0, Math.floor((new Date().getTime() - then.getTime()) / 86400000));
}

function dayLabel(days: number) {
  return days === 1 ? "1 day" : `${days} days`;
}

function formatDateTime(date: string | null) {
  return formatTaskDateTime(date, "No date");
}

const TASK_ICON_PATHS: Record<string, string[]> = {
  call: ["M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8.1 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"],
  email: ["M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z", "M22 6l-10 7L2 6"],
  whatsapp: ["M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.5A8.4 8.4 0 1 1 21 11.5z"],
  online_meeting: ["M15 10l5-3v10l-5-3", "M3 7h12v10H3z"],
  in_person_meeting: ["M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"],
  lunch: ["M3 2v7c0 1.1.9 2 2 2h2a2 2 0 0 0 2-2V2", "M7 2v20", "M21 15V2a5 5 0 0 0-5 5v6h5z"],
  deadline: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M12 6v6l4 2"],
  todo: ["M9 11l3 3 8-8", "M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"],
};

function TaskIcon({ type, className = "h-4 w-4" }: { type: string; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {(TASK_ICON_PATHS[type] ?? TASK_ICON_PATHS.todo).map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

type DealDetailViewProps = {
  deal: Lead | null;
  loading: boolean;
  error: string;
  leads: Lead[];
  users: CRMUser[];
  companies: CRMCompany[];
  detailTab: "overview" | "history";
  setDetailTab: (tab: "overview" | "history") => void;
  answersExpanded: boolean;
  setAnswersExpanded: (update: (value: boolean) => boolean) => void;
  onBack: () => void;
  onMove: (status: LeadStatus) => void;
  onAssign: (userId: string | null) => void;
  onUpdate: (changes: { amount?: number; companyId?: string | null; closeDate?: string | null }) => void;
  onCompleteTask: (task: LeadTask) => void;
  onEditTask: (id: string) => void;
  taskFormOpen: boolean;
  onToggleTaskForm: () => void;
  taskForm: React.ReactNode;
  onEditContact: (contactId: string) => void;
  onLostReason: (reason: string) => void;
  onAddNote: (body: string) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
};

function DealDetailView({
  deal,
  loading,
  error,
  leads,
  users,
  companies,
  detailTab,
  setDetailTab,
  answersExpanded,
  setAnswersExpanded,
  onBack,
  onMove,
  onAssign,
  onUpdate,
  onCompleteTask,
  onEditTask,
  taskFormOpen,
  onToggleTaskForm,
  taskForm,
  onEditContact,
  onLostReason,
  onAddNote,
  onDeleteNote,
}: DealDetailViewProps) {
  if (loading) {
    return <div className="py-20 text-center text-sm text-slate-500">Loading deal…</div>;
  }
  if (!deal) {
    return (
      <div className="py-20 text-center">
        <p className="text-sm text-slate-600">{error || "This deal could not be found. It may have been deleted."}</p>
        <button type="button" onClick={onBack} className="mt-4 rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white">
          Back to Deals
        </button>
      </div>
    );
  }

  const contact = getContact(deal);
  const siblings = leads
    .filter((lead) => lead.lead_status === deal.lead_status)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const position = siblings.findIndex((lead) => lead.id === deal.id);
  const previous = position > 0 ? siblings[position - 1] : null;
  const next = position >= 0 && position < siblings.length - 1 ? siblings[position + 1] : null;
  const stageIndex = COLUMNS.findIndex(([value]) => value === deal.lead_status);
  const lastStageChange = deal.status_history.find((entry) => entry.event_type !== "assignment_changed" && entry.to_status === deal.lead_status);
  const daysInStage = daysSince(lastStageChange?.changed_at ?? deal.created_at);
  const daysOpen = daysSince(deal.created_at);
  const openTasks = deal.tasks
    .filter((task) => task.status !== "completed")
    .sort((a, b) => (a.activity_date ?? "9").localeCompare(b.activity_date ?? "9"));
  const doneTasks = deal.tasks.filter((task) => task.status === "completed");
  const company = companies.find((item) => item.id === deal.company_id) ?? null;
  const phoneDigits = contact.phone.replace(/[^\d]/g, "");
  const timeline = [
    ...deal.status_history.map((entry) => ({
      id: entry.id,
      at: entry.changed_at,
      title: "Deal activity",
      text:
        entry.event_type === "assignment_changed"
          ? `Deal assigned to ${entry.assigned_user_name || "nobody"}`
          : entry.from_status
            ? `Deal stage moved from '${statusLabel(entry.from_status)}' to '${statusLabel(entry.to_status)}'`
            : `Deal stage set to '${statusLabel(entry.to_status)}'`,
      by: entry.changed_by_email,
    })),
    ...doneTasks.map((task) => ({
      id: `task-${task.id}`,
      // When it was marked done (older tasks only have their last save), not the due date.
      at: task.completed_at ?? task.updated_at ?? task.activity_date ?? task.created_at,
      title: "Task completed",
      text: `${taskLabels[task.type] || task.type}: ${task.name}`,
      note: task.content?.trim() || null,
      noteSavedAt: task.content_saved_at ?? null,
      inlineNote: true,
      by: (task.completed_at && task.updated_by_name) || task.assigned_user_name,
    })),
    { id: "created", at: deal.created_at, title: "Deal created", text: `Created from ${sourceLabel(deal.form_slug)}`, by: null },
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

  const actionButton = "flex flex-col items-center gap-1 text-xs font-medium text-brand-olive hover:text-brand-brown disabled:cursor-not-allowed disabled:opacity-40";
  const card = "rounded-2xl border border-slate-200 bg-white p-5";

  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "Deals", onClick: onBack }, { label: leadName(deal) }]} />
      {/* Title row */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-olive-tint text-lg font-semibold text-brand-olive">$</span>
          <h1 className="truncate text-2xl font-semibold text-slate-900">{leadName(deal)}</h1>
        </div>
        <div className="flex flex-col items-end gap-3">
          {position >= 0 && (
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <span>
                {position + 1} of {siblings.length}
              </span>
              {previous ? (
                <Link href={`/lms/${previous.id}`} aria-label="Previous deal" className="rounded p-1 text-brand-olive hover:bg-brand-olive-tint">←</Link>
              ) : (
                <span className="p-1 text-slate-300">←</span>
              )}
              {next ? (
                <Link href={`/lms/${next.id}`} aria-label="Next deal" className="rounded p-1 text-brand-olive hover:bg-brand-olive-tint">→</Link>
              ) : (
                <span className="p-1 text-slate-300">→</span>
              )}
            </div>
          )}
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => { setDetailTab("overview"); if (!taskFormOpen) onToggleTaskForm(); }} className={actionButton}>
              <TaskIcon type="todo" className="h-5 w-5" />
              Task
            </button>
            <a href={contact.email ? `mailto:${contact.email}` : undefined} aria-disabled={!contact.email} className={`${actionButton} ${contact.email ? "" : "pointer-events-none opacity-40"}`}>
              <TaskIcon type="email" className="h-5 w-5" />
              Email
            </a>
            <a href={phoneDigits ? `tel:+${phoneDigits}` : undefined} aria-disabled={!phoneDigits} className={`${actionButton} ${phoneDigits ? "" : "pointer-events-none opacity-40"}`}>
              <TaskIcon type="call" className="h-5 w-5" />
              Call
            </a>
            <a href={phoneDigits ? `https://wa.me/${phoneDigits}` : undefined} target="_blank" rel="noopener noreferrer" aria-disabled={!phoneDigits} className={`${actionButton} ${phoneDigits ? "" : "pointer-events-none opacity-40"}`}>
              <TaskIcon type="whatsapp" className="h-5 w-5" />
              WhatsApp
            </a>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-slate-200">
        {(["overview", "history"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setDetailTab(tab)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${detailTab === tab ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"}`}
          >
            {tab === "overview" ? "Overview" : "History"}
          </button>
        ))}
      </div>

      {error && <div className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      {detailTab === "history" ? (
        <div className={`${card} max-w-3xl`}>
          <h2 className="font-semibold text-slate-900">Deal history</h2>
          <Timeline items={timeline} />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)_280px]">
          {/* Left: information */}
          <div className="space-y-4">
            <section className={card}>
              <h2 className="font-semibold text-slate-900">Information</h2>
              <div className="mt-4 space-y-4 text-sm">
                <label className="block">
                  <span className="text-xs text-slate-500">Deal owner</span>
                  <select
                    value={deal.assigned_user_id || ""}
                    onChange={(event) => onAssign(event.target.value || null)}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900"
                  >
                    <option value="">Unassigned</option>
                    {users.map((user) => (
                      <option key={user.id} value={user.id}>
                        {user.full_name || user.email}
                      </option>
                    ))}
                  </select>
                </label>
                <div>
                  <span className="text-xs text-slate-500">Name</span>
                  <p className="mt-1 text-slate-900">{leadName(deal)}</p>
                </div>
                <label className="block">
                  <span className="text-xs text-slate-500">Amount before VAT (⃃)</span>
                  <input
                    key={`${deal.id}-${deal.amount}`}
                    type="number"
                    min="0"
                    step="0.01"
                    defaultValue={deal.amount || 0}
                    onBlur={(event) => {
                      const amount = Number(event.target.value || 0);
                      if (amount !== Number(deal.amount || 0)) onUpdate({ amount });
                    }}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm text-slate-900"
                  />
                </label>
                <label className="block">
                  <span className="text-xs text-slate-500">Close date</span>
                  <input
                    type="date"
                    value={deal.close_date || ""}
                    onChange={(event) => onUpdate({ closeDate: event.target.value || null })}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm text-slate-900"
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-xs text-slate-500">Pipeline</span>
                    <p className="mt-1 text-slate-900">{pipelineLabel(deal)}</p>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">Source</span>
                    <p className="mt-1 text-slate-900">{sourceLabel(deal.form_slug)}</p>
                  </div>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Created at</span>
                  <p className="mt-1 text-slate-900">{new Date(deal.created_at).toLocaleDateString("en-GB")}</p>
                </div>
              </div>
            </section>

            {deal.questionnaire.length > 0 && (
              <section className={card}>
                <button type="button" onClick={() => setAnswersExpanded((value) => !value)} className="flex w-full items-center justify-between text-left">
                  <span>
                    <span className="block font-semibold text-slate-900">Form answers</span>
                    <span className="text-xs text-slate-500">{deal.questionnaire.length} submitted answers</span>
                  </span>
                  <span className="text-slate-500">{answersExpanded ? "▴" : "▾"}</span>
                </button>
                {answersExpanded && (
                  <div className="mt-4 space-y-3">
                    {deal.questionnaire.map((item) => (
                      <div key={item.id}>
                        <p className="text-xs text-slate-500">{item.question}</p>
                        <p className="mt-0.5 text-sm text-slate-900">{Array.isArray(item.answer) ? item.answer.join(", ") : String(item.answer ?? "--")}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Middle: stage, activities, history */}
          <div className="space-y-4">
            <section className={card}>
              <h2 className="font-semibold text-slate-900">Current stage</h2>
              <div className="mt-3 flex items-center gap-3">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: PIPELINE_STAGES[COLUMN_STAGE[deal.lead_status]].background }} />
                <span className="font-medium text-slate-900">
                  {stageIndex + 1}/{COLUMNS.length} - {statusLabel(deal.lead_status)}
                </span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-brand-olive"
                  style={{
                    width: `${((stageIndex + 1) / COLUMNS.length) * 100}%`,
                    ...(deal.lead_status === "won" || deal.lead_status === "lost"
                      ? { backgroundColor: PIPELINE_STAGES[deal.lead_status].background }
                      : {}),
                  }}
                />
              </div>
              <p className="mt-2 text-xs text-slate-500">
                In the current stage for <strong className="text-slate-700">{dayLabel(daysInStage)}</strong> and open for <strong className="text-slate-700">{dayLabel(daysOpen)}</strong>.
              </p>
              <p className="text-xs text-slate-500">Estimated revenue: {formatAmount(withDealVat(Number(deal.amount || 0)))} with VAT</p>
              <label className="mt-3 inline-flex items-center gap-2 text-sm text-slate-700">
                Change stage
                <select
                  value={deal.lead_status}
                  onChange={(event) => onMove(event.target.value as LeadStatus)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900"
                >
                  {COLUMNS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {deal.lead_status === "lost" && (
                <label className="mt-3 flex items-center gap-2 text-sm text-slate-700">
                  Lost reason
                  <select
                    value={deal.lost_reason ?? ""}
                    onChange={(event) => event.target.value && onLostReason(event.target.value)}
                    className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900"
                  >
                    <option value="">Not set</option>
                    {LOST_REASONS.map((reason) => (
                      <option key={reason} value={reason}>
                        {reason}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </section>

            <DealNotes key={deal.id} notes={deal.notes ?? []} onAdd={onAddNote} onDelete={onDeleteNote} />

            <section className={card}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-semibold text-slate-900">Upcoming activities</h2>
                <button type="button" onClick={() => { if (!taskFormOpen) onToggleTaskForm(); }} className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                  + Add task
                </button>
              </div>
              {taskFormOpen && <div className="mt-4">{taskForm}</div>}
              {openTasks.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">No upcoming activities. Add a task to plan the next step.</p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100">
                  {openTasks.map((task) => {
                    const overdue = isOverdue(task.activity_date);
                    return (
                      <li key={task.id} className="flex items-start gap-3 py-3">
                        <span className={`mt-0.5 ${overdue ? "text-orange-500" : "text-slate-500"}`}>
                          <TaskIcon type={task.type} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-slate-900">{task.name}</p>
                          <p className={`text-xs ${overdue ? "text-orange-600" : "text-slate-500"}`}>
                            {taskLabels[task.type] || task.type} · {formatDateTime(task.activity_date)} · {relativeDue(task.activity_date)}
                            {task.assigned_user_name ? ` · ${task.assigned_user_name}` : ""}
                          </p>
                          {task.content?.trim() && <TaskNote text={task.content} savedAt={task.content_saved_at} overdue={overdue} />}
                        </div>
                        <button type="button" onClick={() => onCompleteTask(task)} className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                          Done
                        </button>
                        <button type="button" onClick={() => onEditTask(task.id)} aria-label="Edit task" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100">
                          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 20h9" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
                          </svg>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className={card}>
              <h2 className="font-semibold text-slate-900">Recent history</h2>
              <Timeline items={timeline.slice(0, 6)} />
              {timeline.length > 6 && (
                <button type="button" onClick={() => setDetailTab("history")} className="mt-3 text-sm font-semibold text-brand-olive hover:underline">
                  See all history
                </button>
              )}
            </section>
          </div>

          {/* Right: company and contact */}
          <div className="space-y-4">
            <section className={card}>
              <h2 className="font-semibold text-slate-900">Company</h2>
              {company ? (
                <Link href={`/companies/${company.id}`} className="mt-3 block font-medium text-slate-900 hover:text-brand-olive hover:underline">
                  {company.name}
                </Link>
              ) : (
                <p className="mt-3 text-sm text-slate-500">No company linked.</p>
              )}
              {contact.website && (
                <a href={/^https?:\/\//i.test(contact.website) ? contact.website : `https://${contact.website}`} target="_blank" rel="noopener noreferrer" className="mt-1 block truncate text-sm text-slate-600 underline">
                  {contact.website}
                </a>
              )}
              <select
                aria-label="Link a company"
                value={deal.company_id || ""}
                onChange={(event) => onUpdate({ companyId: event.target.value || null })}
                className="mt-3 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900"
              >
                <option value="">No company</option>
                {companies.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </section>
            <section className={card}>
              <h2 className="font-semibold text-slate-900">Contact</h2>
              {contact.name || contact.email || contact.phone ? (
                <div className="mt-3 space-y-1 text-sm">
                  {contact.name &&
                    (deal.contact_id ? (
                      <button type="button" onClick={() => onEditContact(deal.contact_id!)} title="Edit contact" className="block text-left font-medium text-slate-900 hover:text-brand-olive hover:underline">
                        {contact.name}
                      </button>
                    ) : (
                      <p className="font-medium text-slate-900">{contact.name}</p>
                    ))}
                  {contact.email && (
                    <a href={`mailto:${contact.email}`} className="block truncate text-slate-600 hover:text-brand-olive hover:underline">
                      {contact.email}
                    </a>
                  )}
                  {contact.phone && (
                    <a href={`tel:${contact.phone}`} className="block text-slate-600 hover:text-brand-olive hover:underline">
                      {contact.phone}
                    </a>
                  )}
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500">No contact details.</p>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

/** A task's notes, headed by when they were saved ("29 Dec 2026, 09:33 AM:") in the small date-line style. */
function TaskNote({ text, savedAt, overdue = false }: { text: string; savedAt?: string | null; overdue?: boolean }) {
  return (
    <div className="mt-2">
      {savedAt && <p className={`text-xs ${overdue ? "text-orange-600" : "text-slate-500"}`}>{`${formatDateTime(savedAt)}:`}</p>}
      <p className="whitespace-pre-line break-words text-sm text-slate-600">{text.trim()}</p>
    </div>
  );
}

function Timeline({ items }: { items: { id: string; at: string; title: string; text: string; note?: string | null; noteSavedAt?: string | null; inlineNote?: boolean; by: string | null }[] }) {
  return (
    <ol className="mt-4 space-y-4 border-l border-slate-200 pl-5">
      {items.map((item) => (
        <li key={item.id} className="relative">
          <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full bg-slate-300" />
          <p className="text-sm font-semibold text-slate-900">{item.title}</p>
          <p className="text-sm text-slate-700">{item.text}</p>
          {item.note &&
            (item.inlineNote ? (
              <p className="whitespace-pre-line break-words text-sm text-slate-600">
                <span className="text-slate-500">{item.noteSavedAt ? `Notes on ${formatDateTime(item.noteSavedAt)}: ` : "Notes: "}</span>
                {item.note}
              </p>
            ) : (
              <TaskNote text={item.note} savedAt={item.noteSavedAt} />
            ))}
          <p className="text-xs text-slate-500">
            {new Date(item.at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", hour12: true, minute: "2-digit" }).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase())}
            {item.by ? ` · ${item.by}` : ""}
          </p>
        </li>
      ))}
    </ol>
  );
}

function DealNotes({ notes, onAdd, onDelete }: { notes: DealNote[]; onAdd: (body: string) => Promise<void>; onDelete: (noteId: string) => Promise<void> }) {
  const [draft, setDraft] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  async function remove(noteId: string) {
    setDeleting(noteId);
    setError(null);
    try {
      await onDelete(noteId);
      setConfirming(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to delete the note.");
    }
    setDeleting(null);
  }
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? notes : notes.slice(0, 5);

  async function save() {
    const body = draft.trim();
    if (!body) return;
    setSaving(true);
    setError(null);
    try {
      await onAdd(body);
      setDraft("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to add the note.");
    }
    setSaving(false);
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="font-semibold text-slate-900">Notes</h2>
      <textarea
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        rows={3}
        placeholder="Add a note"
        className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
      />
      {error && <p className="mt-2 text-sm text-rose-700">{error}</p>}
      <div className="mt-2 flex justify-end">
        <button type="button" onClick={() => void save()} disabled={saving || !draft.trim()} className="rounded-full bg-brand-brown px-4 py-1.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
          {saving ? "Saving…" : "Add note"}
        </button>
      </div>
      {notes.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">No notes yet.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {shown.map((note) => (
            <li key={note.id} className="border-t border-slate-100 pt-3">
              <p className="whitespace-pre-line text-sm text-slate-800">{note.body}</p>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
                <p className="text-slate-500">
                  {[note.author_name, new Date(note.created_at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", hour12: true, minute: "2-digit" }).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase())].filter(Boolean).join(" · ")}
                </p>
                {confirming === note.id ? (
                  <span className="flex items-center gap-3">
                    <span className="text-slate-600">Delete this note?</span>
                    <button type="button" disabled={deleting === note.id} onClick={() => void remove(note.id)} className="font-semibold text-rose-600 hover:underline disabled:opacity-50">
                      {deleting === note.id ? "Deleting…" : "Delete"}
                    </button>
                    <button type="button" onClick={() => setConfirming(null)} className="font-semibold text-slate-600 hover:underline">
                      Keep
                    </button>
                  </span>
                ) : (
                  <button type="button" onClick={() => setConfirming(note.id)} className="font-semibold text-slate-500 hover:text-rose-600">
                    Delete
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {notes.length > 5 && (
        <button type="button" onClick={() => setShowAll((value) => !value)} className="mt-3 text-sm font-semibold text-brand-olive hover:underline">
          {showAll ? "Show fewer" : `Show all ${notes.length} notes`}
        </button>
      )}
    </section>
  );
}
