"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { supabaseClient } from "@/lib/supabaseClient";
import SearchSelect from "@/components/SearchSelect";
import DropboxChooseButton from "@/components/DropboxChooseButton";
import { projectTypeList } from "@/lib/projectTypes";
import {
  BRIEF_SECTIONS,
  CREATIVE_PROJECT_TYPES,
  GUIDELINE_STRICTNESS,
  REQUEST_TABLE,
  REQUEST_TYPES,
  SPEC_FORMATS,
  specsText,
  creativeStatusMeta,
  creativeTypeMeta,
  creativeTypesForProject,
  type CreativeBrief,
  type CreativeItem,
  type CreativeType,
  type RequestStatus,
} from "@/lib/creatives";

type ProjectOption = { id: string; name: string; companyId: string; companyName: string; types: CreativeType[] };
type UserOption = { id: string; name: string };

type Props = {
  /** An ad creative or branding request to edit; null adds a new request. */
  request: CreativeItem | null;
  /** Preselects the client (client calendar, project page). */
  companyId?: string | null;
  /** Preselects the project (project page). */
  projectId?: string | null;
  /** Preselects the final deadline (a calendar day's +). */
  date?: string | null;
  /** Preselects the Performance Marketing campaign (campaign page). */
  campaignId?: string | null;
  /** Preselects the request type (e.g. Performance Marketing from its campaign page). */
  defaultType?: CreativeType | null;
  onClose: () => void;
  onSaved: () => void;
};

/** Brief fields typed as plain text (links and specs have their own inputs). */
const BRIEF_TEXT_KEYS = BRIEF_SECTIONS.flatMap((section) => section.fields.filter((field) => !field.kind || field.kind === "text").map((field) => field.key));

function clean(value: string | null | undefined) {
  const trimmed = (value ?? "").trim();
  return trimmed ? trimmed : null;
}

/**
 * Add a creative request, or open one.
 * Performance Marketing requests go to ad_creatives; Branding, Website Assets and App Assets to branding_requests.
 * A submitted request is Open: only the requestor can change it, until it is approved or rejected. Its approvers
 * (Content Creation for Performance Marketing, the Creative Team Lead for the rest) approve it, choosing who creates
 * it, or reject it. Approved requests then move to In Progress and Completed.
 */
export default function CreativeRequestDrawer({ request, companyId = null, projectId = null, date = null, campaignId = null, defaultType = null, onClose, onSaved }: Props) {
  const editing = request && request.kind !== "social" ? request : null;
  const raw = (editing?.raw ?? {}) as Record<string, unknown>;
  const initialBrief: CreativeBrief = editing?.brief ?? {};

  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [meId, setMeId] = useState<string | null>(null);

  const [company, setCompany] = useState<string>(editing?.companyId ?? companyId ?? "");
  const [project, setProject] = useState<string>(editing?.projectId ?? projectId ?? "");
  const [type, setType] = useState<CreativeType | "">(editing ? editing.type : defaultType && defaultType !== "social_media" ? defaultType : "");
  const [status, setStatus] = useState<RequestStatus>((editing?.status as RequestStatus | undefined) ?? "open");
  const requestorId = (raw.created_by as string | null) ?? null;
  const [decision, setDecision] = useState<{ canDecide: boolean; approvers: string[]; role: string; defaultAssigned: string[] } | null>(null);
  const [approving, setApproving] = useState(false);
  const [assigned, setAssigned] = useState<string[]>(() => (raw.assigned_ids as string[] | null) ?? []);
  const [rejecting, setRejecting] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const [title, setTitle] = useState(editing?.title ?? "");
  const [campaign, setCampaign] = useState<string>((raw.campaign_id as string | null) ?? campaignId ?? "");
  const [campaigns, setCampaigns] = useState<{ id: string; name: string }[]>([]);
  const [specItems, setSpecItems] = useState<{ format: string; quantity: number }[]>(() => initialBrief.spec_items ?? []);
  const [links, setLinks] = useState<string[]>(() => {
    const saved = initialBrief.inspiration_links?.filter(Boolean) ?? [];
    if (saved.length) return saved;
    return initialBrief.inspiration ? [initialBrief.inspiration] : [""];
  });
  const [draftDue, setDraftDue] = useState((raw.draft_due as string | null) ?? "");
  const [finalDue, setFinalDue] = useState((raw.final_due as string | null) ?? date ?? "");
  const [owner, setOwner] = useState<string>(editing?.ownerId ?? "");
  const [hasGuidelines, setHasGuidelines] = useState<"yes" | "no" | null>(initialBrief.has_guidelines ?? null);
  const [guidelinesLink, setGuidelinesLink] = useState(initialBrief.guidelines_link ?? "");
  const [strictness, setStrictness] = useState<"strict" | "some" | "free" | null>(initialBrief.guideline_strictness ?? null);
  const [brief, setBrief] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    BRIEF_TEXT_KEYS.forEach((key) => {
      initial[key] = (initialBrief[key] as string | null | undefined) ?? "";
    });
    return initial;
  });

  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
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
    async function load() {
      const [projectsRes, usersRes, auth] = await Promise.all([
        supabaseClient.from("projects").select("id, name, project_type, project_types, is_archived, company_id, company:companies(id, name)").eq("is_archived", false).order("name"),
        supabaseClient.from("users").select("id, full_name, email").or("is_active.is.null,is_active.eq.true").order("full_name"),
        supabaseClient.auth.getUser(),
      ]);
      if (!alive) return;
      const options: ProjectOption[] = [];
      ((projectsRes.data ?? []) as Record<string, unknown>[]).forEach((row) => {
        const types = projectTypeList(row as { project_types?: string[] | null; project_type?: string | null });
        if (!types.some((value) => CREATIVE_PROJECT_TYPES.includes(value))) return;
        const companyRow = (Array.isArray(row.company) ? row.company[0] : row.company) as { id: string; name: string } | null;
        if (!companyRow) return;
        options.push({ id: row.id as string, name: row.name as string, companyId: companyRow.id, companyName: companyRow.name, types: creativeTypesForProject(types) });
      });
      setProjects(options);
      setUsers(((usersRes.data ?? []) as { id: string; full_name: string | null; email: string | null }[]).map((user) => ({ id: user.id, name: user.full_name || user.email || "Unknown" })));
      const id = auth.data.user?.id ?? null;
      setMeId(id);
      if (!editing && id) setOwner((current) => current || id);
    }
    void load();
    return () => {
      alive = false;
    };
  }, [editing]);

  const companies = useMemo(() => {
    const map = new Map<string, string>();
    projects.forEach((option) => map.set(option.companyId, option.companyName));
    if (editing?.companyId && !map.has(editing.companyId)) map.set(editing.companyId, editing.companyName);
    return [...map.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [projects, editing]);

  const companyProjects = useMemo(() => projects.filter((option) => option.companyId === company), [projects, company]);
  const chosenProject = projects.find((option) => option.id === project) ?? null;
  const allowedTypes = editing
    ? REQUEST_TYPES.filter((option) => option.value === type)
    : chosenProject
      ? REQUEST_TYPES.filter((option) => chosenProject.types.includes(option.value))
      : REQUEST_TYPES;
  // Only the requestor changes the brief, and only while it is Open (waiting for approval).
  const canEdit = !editing || (status === "open" && Boolean(meId) && meId === requestorId);
  const isAssignee = Boolean(meId) && assigned.includes(meId ?? "");
  const canMove = Boolean(editing) && (isAssignee || meId === requestorId || Boolean(decision?.canDecide));

  // Pick the only project for a client, and the only type for a project.
  useEffect(() => {
    if (editing || !company || project || companyProjects.length !== 1) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProject(companyProjects[0].id);
  }, [editing, company, project, companyProjects]);

  useEffect(() => {
    if (editing || !chosenProject) return;
    const requestable: CreativeType[] = chosenProject.types.filter((value) => value !== "social_media");
    if (type && requestable.includes(type)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setType(requestable.length === 1 ? requestable[0] : "");
  }, [editing, chosenProject, type]);

  // Campaigns of the chosen project, for Performance Marketing requests.
  useEffect(() => {
    if (!project) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCampaigns([]);
      return;
    }
    let alive = true;
    supabaseClient
      .from("marketing_campaigns")
      .select("id, name")
      .eq("project_id", project)
      .order("start_date", { ascending: false, nullsFirst: false })
      .then(({ data }) => {
        if (alive) setCampaigns((data ?? []) as { id: string; name: string }[]);
      });
    return () => {
      alive = false;
    };
  }, [project]);

  const companyName = companies.find((option) => option.id === company)?.name ?? null;
  const nameOf = (id: string | null | undefined) => (id ? users.find((user) => user.id === id)?.name ?? null : null);

  // Who approves an open request, and who is assigned by default when it is approved.
  useEffect(() => {
    if (!editing) return;
    let alive = true;
    void (async () => {
      const { data: session } = await supabaseClient.auth.getSession();
      const res = await fetch(`/api/creatives/decide?kind=${editing.kind}&id=${editing.id}`, { headers: { Authorization: `Bearer ${session.session?.access_token ?? ""}` } });
      const body = res.ok ? await res.json().catch(() => null) : null;
      if (alive && body) setDecision(body);
    })();
    return () => {
      alive = false;
    };
  }, [editing]);

  async function decide(action: "approve" | "reject") {
    if (!editing) return;
    if (action === "approve" && !assigned.length) {
      setError("Choose who will create it.");
      return;
    }
    setDeciding(true);
    setError(null);
    const { data: session } = await supabaseClient.auth.getSession();
    const res = await fetch("/api/creatives/decide", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.session?.access_token ?? ""}` },
      body: JSON.stringify({ kind: editing.kind, id: editing.id, action, assigned }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    setDeciding(false);
    if (!res.ok) {
      setError(body.error ?? "Could not save the decision.");
      return;
    }
    onSaved();
  }

  async function moveTo(next: RequestStatus) {
    if (!editing) return;
    setDeciding(true);
    setError(null);
    const { error: moveError } = await supabaseClient.from(REQUEST_TABLE[editing.kind as "ad" | "branding"]).update({ status: next, updated_at: new Date().toISOString() }).eq("id", editing.id);
    setDeciding(false);
    if (moveError) {
      setError(moveError.message);
      return;
    }
    setStatus(next);
    onSaved();
  }

  function briefPayload(): CreativeBrief {
    const payload: CreativeBrief = {
      has_guidelines: hasGuidelines,
      guidelines_link: clean(guidelinesLink),
      guideline_strictness: strictness,
    };
    BRIEF_TEXT_KEYS.forEach((key) => {
      (payload as Record<string, unknown>)[key] = clean(brief[key]);
    });
    const cleanLinks = links.map((link) => link.trim()).filter(Boolean);
    payload.inspiration_links = cleanLinks;
    payload.inspiration = cleanLinks.length ? cleanLinks.join("\n") : null;
    payload.spec_items = specItems;
    payload.specs = specsText(specItems) || null;
    return payload;
  }

  async function notifyNew(kind: "ad" | "branding", id: string) {
    // A client taken off Creatives comes back when a new request is added for it.
    void supabaseClient.from("creative_clients").update({ status: "active", updated_at: new Date().toISOString() }).eq("company_id", company).eq("status", "removed").then(() => undefined);
    const { data: session } = await supabaseClient.auth.getSession();
    void fetch("/api/creatives/notify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.session?.access_token ?? ""}` },
      body: JSON.stringify({ kind, id }),
    }).catch(() => undefined);
  }

  async function save() {
    const missing = [
      !company && "client",
      !project && "project",
      !type && "type",
      !title.trim() && "what we are creating",
      !finalDue && "final deadline",
      !owner && "request owner",
    ].filter(Boolean);
    if (missing.length) {
      setError(`Fill in the ${missing.join(", ")}.`);
      return;
    }
    if (draftDue && draftDue > finalDue) {
      setError("The first draft is due after the final deadline.");
      return;
    }
    setSaving(true);
    setError(null);

    const kind = type === "performance_marketing" ? "ad" : "branding";
    const payload: Record<string, unknown> = {
      company_id: company,
      project_id: project,
      title: title.trim(),
      brief: briefPayload(),
      draft_due: draftDue || null,
      final_due: finalDue,
      owner_id: owner,
      updated_at: new Date().toISOString(),
    };
    if (kind === "ad") payload.campaign_id = campaign || null;
    else payload.request_type = type;
    const table = REQUEST_TABLE[kind];
    const result = editing
      ? await supabaseClient.from(table).update(payload).eq("id", editing.id).select("id").single()
      : await supabaseClient.from(table).insert({ ...payload, status: "open", created_by: meId }).select("id").single();
    setSaving(false);
    if (result.error || !result.data) {
      setError(result.error?.message ?? "Could not save the request.");
      return;
    }
    if (!editing) void notifyNew(kind, result.data.id as string);
    onSaved();
  }

  async function remove() {
    if (!editing) return;
    setSaving(true);
    const { error: deleteError } = await supabaseClient.from(REQUEST_TABLE[editing.kind as "ad" | "branding"]).delete().eq("id", editing.id);
    setSaving(false);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    onSaved();
  }

  const label = "mb-1.5 block text-sm font-semibold text-slate-900";
  const hint = "mb-1.5 block text-xs text-slate-500";
  const field = "h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none disabled:bg-[#F7F6F3] disabled:text-[#3A3A36]";
  const area = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none disabled:bg-[#F7F6F3] disabled:text-[#3A3A36]";
  const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-sm font-medium ${on ? "border-brand-olive bg-brand-olive-tint text-brand-brown" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`;
  const required = <span className="text-rose-600">*</span>;

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex justify-end bg-black/30" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div role="dialog" aria-label={editing ? "Creative request" : "Add a creative request"} className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl sm:rounded-l-2xl">
        <div className="flex items-start justify-between gap-3 bg-brand-olive-tint px-6 py-5 sm:rounded-tl-2xl">
          <div className="min-w-0">
            <h2 className="text-xl font-semibold text-slate-900">{editing ? editing.title : "Add a creative request"}</h2>
            {editing && (
              <p className="mt-0.5 text-xs text-slate-600">
                {editing.reference} · {editing.companyName}
                {editing.projectName ? ` · ${editing.projectName}` : ""}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-600 hover:bg-white/60">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-6">
          {editing && (
            <section className="space-y-3 rounded-[20px] border border-[#ECEAE4] bg-[#F7F6F3] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${creativeStatusMeta(status).pill}`}>{creativeStatusMeta(status).label}</span>
                <span className="text-xs text-[#6B6A65]">{creativeTypeMeta(type || "branding").label}</span>
              </div>
              {status === "open" && (
                <p className="text-sm text-[#3A3A36]">
                  Waiting for approval{decision ? (decision.approvers.length ? ` by ${decision.approvers.join(", ")} (${decision.role})` : `: nobody is set as ${decision.role} on this project in Team Management`) : ""}.
                </p>
              )}
              {status === "rejected" && <p className="text-sm text-[#3A3A36]">Rejected{nameOf(raw.decided_by as string | null) ? ` by ${nameOf(raw.decided_by as string | null)}` : ""}{raw.decided_at ? ` on ${new Date(raw.decided_at as string).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : ""}.</p>}
              {status !== "open" && status !== "rejected" && (
                <p className="text-sm text-[#3A3A36]">
                  Approved{nameOf(raw.decided_by as string | null) ? ` by ${nameOf(raw.decided_by as string | null)}` : ""}. Created by <strong className="font-semibold text-[#111111]">{assigned.map(nameOf).filter(Boolean).join(", ") || "nobody yet"}</strong>.
                </p>
              )}

              {status === "open" && decision?.canDecide && !approving && !rejecting && (
                <div className="flex gap-2">
                  <button type="button" onClick={() => (setApproving(true), setAssigned((current) => (current.length ? current : decision.defaultAssigned)))} className="flex-1 rounded-full bg-[#111111] py-2.5 text-sm font-semibold text-white hover:opacity-90">
                    Approve
                  </button>
                  <button type="button" onClick={() => setRejecting(true)} className="flex-1 rounded-full border border-[#ECEAE4] bg-white py-2.5 text-sm font-semibold text-[#111111] hover:bg-[#F1F0EC]">
                    Reject
                  </button>
                </div>
              )}
              {approving && (
                <div className="space-y-3 rounded-2xl bg-white p-3">
                  <p className="text-sm font-semibold text-[#111111]">Who will create or edit it?</p>
                  <p className="-mt-2 text-xs text-[#6B6A65]">The project&apos;s Creative people are picked for you. Change it if needed.</p>
                  <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto">
                    {users.map((user) => {
                      const on = assigned.includes(user.id);
                      return (
                        <button key={user.id} type="button" onClick={() => setAssigned((current) => (on ? current.filter((id) => id !== user.id) : [...current, user.id]))} className={chip(on)}>
                          {user.name}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex gap-2">
                    <button type="button" disabled={deciding} onClick={() => setApproving(false)} className="flex-1 rounded-full border border-[#ECEAE4] py-2 text-sm font-semibold text-[#111111] hover:bg-[#F7F6F3]">
                      Cancel
                    </button>
                    <button type="button" disabled={deciding || !assigned.length} onClick={() => void decide("approve")} className="flex-1 rounded-full bg-[#111111] py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
                      {deciding ? "Approving…" : "Approve request"}
                    </button>
                  </div>
                </div>
              )}
              {rejecting && (
                <div className="space-y-3 rounded-2xl bg-white p-3">
                  <p className="text-sm font-semibold text-[#111111]">Reject this request?</p>
                  <p className="-mt-2 text-xs text-[#6B6A65]">The requestor and Traffic are told it was rejected.</p>
                  <div className="flex gap-2">
                    <button type="button" disabled={deciding} onClick={() => setRejecting(false)} className="flex-1 rounded-full border border-[#ECEAE4] py-2 text-sm font-semibold text-[#111111] hover:bg-[#F7F6F3]">
                      Cancel
                    </button>
                    <button type="button" disabled={deciding} onClick={() => void decide("reject")} className="flex-1 rounded-full bg-rose-600 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50">
                      {deciding ? "Rejecting…" : "Reject request"}
                    </button>
                  </div>
                </div>
              )}
              {canMove && status === "approved" && (
                <button type="button" disabled={deciding} onClick={() => void moveTo("in_progress")} className="w-full rounded-full bg-[#111111] py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
                  Start: move to In Progress
                </button>
              )}
              {canMove && status === "in_progress" && (
                <button type="button" disabled={deciding} onClick={() => void moveTo("completed")} className="w-full rounded-full bg-[#111111] py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
                  Mark as completed
                </button>
              )}
              {!canEdit && <p className="text-xs text-[#8F8D87]">{status === "open" ? "Only the person who made the request can change it." : "The brief can no longer be changed."}</p>}
            </section>
          )}

          <fieldset disabled={!canEdit} className="contents">
          {!editing && (
            <>
              <div>
                <span className={label}>Client {required}</span>
                <SearchSelect
                  value={companyName}
                  options={companies.map((option) => option.name)}
                  allowCustom={false}
                  placeholder="Search clients"
                  emptyLabel="Choose a client"
                  ariaLabel="Client"
                  className={`${field} pr-8`}
                  onChange={(name) => {
                    const match = companies.find((option) => option.name === name);
                    setCompany(match?.id ?? "");
                    setProject("");
                  }}
                />
              </div>

              <label className="block">
                <span className={label}>Project {required}</span>
                <select value={project} onChange={(event) => setProject(event.target.value)} disabled={!company} className={`${field} disabled:bg-slate-50`}>
                  <option value="">{company ? "Choose a project" : "Choose a client first"}</option>
                  {companyProjects.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}

          <div>
            <span className={label}>Type {required}</span>
            <div className="flex flex-wrap gap-2">
              {allowedTypes.map((option) => (
                <button key={option.value} type="button" disabled={Boolean(editing)} onClick={() => setType(option.value)} className={chip(type === option.value)}>
                  <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${option.dot}`} />
                  {option.label}
                </button>
              ))}
            </div>
            {type && !editing && (
              <span className="mt-1.5 block text-xs text-slate-500">
                Goes to the project&apos;s {type === "performance_marketing" ? "Content Creation" : "Creative Team Lead"} people to approve. Once approved, it is added to the client&apos;s creative calendar.
              </span>
            )}
          </div>

          <label className="block">
            <span className={label}>What are we creating? {required}</span>
            <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Open day flyer, speaker ads, loop video" className={field} />
          </label>

          {type === "performance_marketing" && (
            <label className="block">
              <span className={label}>Campaign</span>
              <select value={campaign} onChange={(event) => setCampaign(event.target.value)} disabled={!project} className={`${field} disabled:bg-slate-50`}>
                <option value="">{campaigns.length ? "Not in a campaign yet" : "No campaigns for this project yet"}</option>
                {campaigns.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </select>
            </label>
          )}



          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={label}>First draft due</span>
              <input type="date" value={draftDue} onChange={(event) => setDraftDue(event.target.value)} className={field} />
            </label>
            <label className="block">
              <span className={label}>
                Final due {required}
              </span>
              <input type="date" value={finalDue} onChange={(event) => setFinalDue(event.target.value)} className={field} />
            </label>
          </div>

          <label className="block">
            <span className={label}>Request owner {required}</span>
            <span className={hint}>Who should Creative go back to for questions?</span>
            <select value={owner} onChange={(event) => setOwner(event.target.value)} className={field}>
              <option value="">Choose a person</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
            </select>
          </label>

          <section className="space-y-4 border-t border-slate-200 pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-brand-olive">Brand</h3>
            <div>
              <span className={label}>Existing brand guidelines?</span>
              <span className={hint}>Are there approved guidelines Creative should follow?</span>
              <div className="flex gap-2">
                {(["yes", "no"] as const).map((value) => (
                  <button key={value} type="button" onClick={() => setHasGuidelines(hasGuidelines === value ? null : value)} className={chip(hasGuidelines === value)}>
                    {value === "yes" ? "Yes" : "No"}
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className={label}>Brand guidelines / Assets</span>
              <span className={hint}>Choose the guidelines, logos, fonts, brand folder, brochure or existing assets from Dropbox, or paste a link.</span>
              <input value={guidelinesLink} onChange={(event) => setGuidelinesLink(event.target.value)} placeholder="https://" className={field} />
            </label>
            <div className="-mt-2 grid grid-cols-2 gap-2">
              <DropboxChooseButton label="Choose a file from Dropbox" onChoose={(file) => setGuidelinesLink(file.link)} />
              <DropboxChooseButton label="Choose a folder from Dropbox" folderselect onChoose={(file) => setGuidelinesLink(file.link)} />
            </div>
            <div>
              <span className={label}>How strict are they?</span>
              <span className={hint}>How closely should Creative follow the existing brand system?</span>
              <div className="flex flex-wrap gap-2">
                {GUIDELINE_STRICTNESS.map((option) => (
                  <button key={option.value} type="button" onClick={() => setStrictness(strictness === option.value ? null : option.value)} className={chip(strictness === option.value)}>
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {BRIEF_SECTIONS.map((section) => (
            <section key={section.title} className="space-y-4 border-t border-slate-200 pt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-brand-olive">{section.title}</h3>
              {section.fields.map((briefField) =>
                briefField.kind === "links" ? (
                  <div key={briefField.key}>
                    <span className={label}>{briefField.label}</span>
                    <span className={hint}>{briefField.hint}</span>
                    <div className="space-y-2">
                      {links.map((link, index) => (
                        <div key={index} className="flex gap-2">
                          <input
                            type="url"
                            value={link}
                            onChange={(event) => setLinks((current) => current.map((value, position) => (position === index ? event.target.value : value)))}
                            placeholder="https://"
                            aria-label={`Reference link ${index + 1}`}
                            className={field}
                          />
                          {links.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setLinks((current) => current.filter((_, position) => position !== index))}
                              aria-label={`Remove reference link ${index + 1}`}
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 text-slate-500 hover:bg-slate-50 hover:text-rose-600"
                            >
                              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                                <path d="M18 6 6 18M6 6l12 12" />
                              </svg>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    <button type="button" onClick={() => setLinks((current) => [...current, ""])} className="mt-2 text-sm font-semibold text-brand-olive hover:underline">
                      + Add another link
                    </button>
                  </div>
                ) : briefField.kind === "specs" ? (
                  <div key={briefField.key}>
                    <span className={label}>{briefField.label}</span>
                    <span className={hint}>{briefField.hint}</span>
                    <div className="divide-y divide-slate-100 rounded-lg border border-slate-300">
                      {SPEC_FORMATS.map((formatName) => {
                        const item = specItems.find((entry) => entry.format === formatName);
                        return (
                          <div key={formatName} className={`flex items-center gap-3 px-3 py-2 ${item ? "bg-brand-olive-tint/60" : ""}`}>
                            <label className="flex flex-1 cursor-pointer items-center gap-3 text-sm text-slate-800">
                              <input
                                type="checkbox"
                                checked={Boolean(item)}
                                onChange={() =>
                                  setSpecItems((current) =>
                                    item ? current.filter((entry) => entry.format !== formatName) : [...current, { format: formatName, quantity: 1 }],
                                  )
                                }
                                className="h-4 w-4 rounded border-slate-300 accent-brand-olive"
                              />
                              {formatName}
                            </label>
                            {item && (
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs text-slate-500">Qty</span>
                                <input
                                  type="number"
                                  min={1}
                                  value={item.quantity}
                                  onChange={(event) => {
                                    const quantity = Math.max(1, Number.parseInt(event.target.value, 10) || 1);
                                    setSpecItems((current) => current.map((entry) => (entry.format === formatName ? { ...entry, quantity } : entry)));
                                  }}
                                  aria-label={`How many ${formatName}`}
                                  className="h-8 w-16 rounded-md border border-slate-300 px-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <label key={briefField.key} className="block">
                    <span className={label}>{briefField.label}</span>
                    <span className={hint}>{briefField.hint}</span>
                    <textarea
                      value={brief[briefField.key] ?? ""}
                      onChange={(event) => setBrief((current) => ({ ...current, [briefField.key]: event.target.value }))}
                      rows={3}
                      className={area}
                    />
                  </label>
                ),
              )}
            </section>
          ))}

          {canEdit && <p className="rounded-lg bg-brand-cream/60 px-3 py-2 text-xs text-slate-600">Fill in as much as you can, to prevent multiple revisions later.</p>}
          </fieldset>

          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-6 py-4">
          {editing && canEdit ? (
            confirmDelete ? (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-slate-700">Delete this request?</span>
                <button type="button" onClick={() => void remove()} disabled={saving} className="rounded-full bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700">
                  Delete
                </button>
                <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-full px-3 py-1.5 font-semibold text-slate-600 hover:bg-slate-100">
                  Keep
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="rounded-full px-4 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50">
                Delete
              </button>
            )
          ) : (
            <button type="button" onClick={onClose} className="rounded-full px-4 py-2 text-sm font-semibold text-[#111111] hover:bg-[#F7F6F3]">
              {editing ? "Close" : "Cancel"}
            </button>
          )}
          {canEdit && (
            <button type="button" onClick={() => void save()} disabled={saving} className="rounded-full bg-brand-brown px-6 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">
              {saving ? "Saving..." : editing ? "Save changes" : "Submit request"}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
