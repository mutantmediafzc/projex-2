"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { supabaseClient } from "@/lib/supabaseClient";
import SearchSelect from "@/components/SearchSelect";
import DropboxChooseButton from "@/components/DropboxChooseButton";
import { projectTypeList } from "@/lib/projectTypes";
import { normaliseProjectStatus } from "@/lib/projectStatus";
import {
  BRIEF_SECTIONS,
  GUIDELINE_STRICTNESS,
  REQUEST_TABLE,
  REQUEST_TYPES,
  SPEC_FORMATS,
  specsText,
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
  const [status] = useState<RequestStatus>((editing?.status as RequestStatus | undefined) ?? "open");
  const requestorId = (raw.created_by as string | null) ?? null;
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
        supabaseClient.from("projects").select("id, name, status, project_type, project_types, is_archived, company_id, company:companies(id, name)").eq("is_archived", false).order("name"),
        supabaseClient.from("users").select("id, full_name, email").or("is_active.is.null,is_active.eq.true").order("full_name"),
        supabaseClient.auth.getUser(),
      ]);
      if (!alive) return;
      const options: ProjectOption[] = [];
      ((projectsRes.data ?? []) as Record<string, unknown>[]).forEach((row) => {
        const types = projectTypeList(row as { project_types?: string[] | null; project_type?: string | null });
        const creativeTypes = creativeTypesForProject(types, normaliseProjectStatus(row.status as string | null));
        if (!creativeTypes.length) return;
        const companyRow = (Array.isArray(row.company) ? row.company[0] : row.company) as { id: string; name: string } | null;
        if (!companyRow) return;
        options.push({ id: row.id as string, name: row.name as string, companyId: companyRow.id, companyName: companyRow.name, types: creativeTypes });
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
    if (!editing) {
      void supabaseClient.from("creative_request_history").insert({ kind, request_id: result.data.id, actor_id: meId, actor_name: users.find((user) => user.id === meId)?.name ?? null, event: "submitted", detail: null }).then(() => undefined);
      void notifyNew(kind, result.data.id as string);
    }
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

  // The same look as the request window (RequestModal): wide pop-up, small grey labels, uppercase section titles.
  const label = "mb-1.5 block text-xs font-medium text-slate-600";
  const hint = "-mt-1 mb-1.5 block text-[11px] text-slate-400";
  const field = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none disabled:bg-[#F7F6F3] disabled:text-[#3A3A36]";
  const area = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none disabled:bg-[#F7F6F3] disabled:text-[#3A3A36]";
  const sectionTitle = "text-xs font-semibold uppercase tracking-wide text-slate-900";
  const chip = (on: boolean) => `inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm font-medium ${on ? "border-brand-olive bg-brand-olive-tint text-slate-900" : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"}`;
  const segment = (on: boolean) => `flex h-10 items-center justify-center px-2 text-center text-sm font-medium ${on ? "bg-brand-olive text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`;
  const required = <span className="text-rose-500">*</span>;
  const typeLabel = REQUEST_TYPES.find((option) => option.value === type)?.label ?? null;
  const detailFields = BRIEF_SECTIONS.flatMap((section) => section.fields).filter((f) => (!f.kind || f.kind === "text") && f.key !== "key_message" && f.key !== "cta");
  const textarea = (key: string, placeholder?: string) => (
    <textarea value={brief[key] ?? ""} onChange={(event) => setBrief((current) => ({ ...current, [key]: event.target.value }))} rows={3} placeholder={placeholder} className={area} />
  );

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 p-2 sm:p-6" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div role="dialog" aria-label={editing ? "Edit creative request" : "Add a creative request"} className="flex h-full max-h-[920px] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-olive text-sm font-bold text-white">{(companyName || "+")[0]}</span>
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold text-slate-900">{title.trim() || (editing ? editing.title : "New creative request")}</h2>
              <p className="truncate text-xs text-slate-500">
                {[companyName ?? "Choose a client", finalDue ? new Date(`${finalDue}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : null, typeLabel, editing?.reference].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-xl leading-none text-slate-500 hover:bg-slate-100">
            ×
          </button>
        </div>

        {/* Tabs, as in the request window */}
        <div className="flex shrink-0 gap-1 border-b border-slate-200 px-5">
          <span className="-mb-px border-b-2 border-brand-olive px-3 py-2.5 text-sm font-medium text-brand-olive">Brief</span>
        </div>

        <fieldset disabled={!canEdit} className="m-0 min-h-0 min-w-0 flex-1 space-y-6 overflow-y-auto border-0 px-5 py-5">
          {!editing && (
            <section className="space-y-3">
              <p className={sectionTitle}>Client and project</p>
              <div className="grid gap-3 sm:grid-cols-2">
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
                  <select value={project} onChange={(event) => setProject(event.target.value)} disabled={!company} className={field}>
                    <option value="">{company ? "Choose a project" : "Choose a client first"}</option>
                    {companyProjects.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </section>
          )}

          <section className="space-y-3">
            <p className={sectionTitle}>Schedule and format</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className={label}>Final due {required}</span>
                <input type="date" value={finalDue} onChange={(event) => setFinalDue(event.target.value)} className={field} />
              </label>
              <label className="block">
                <span className={label}>First draft due</span>
                <input type="date" value={draftDue} onChange={(event) => setDraftDue(event.target.value)} className={field} />
              </label>
              <div>
                <span className={label}>Type {required}</span>
                <div className="flex flex-wrap gap-2">
                  {allowedTypes.map((option) => (
                    <button key={option.value} type="button" disabled={Boolean(editing)} onClick={() => setType(option.value)} className={chip(type === option.value)}>
                      <span className={`inline-block h-2 w-2 rounded-full ${option.dot}`} />
                      {option.label}
                    </button>
                  ))}
                </div>
                {type && !editing && (
                  <span className="mt-1.5 block text-[11px] text-slate-500">
                    Goes to the project&apos;s {type === "performance_marketing" ? "Content Creation" : "Creative Team Lead"} people to approve.
                  </span>
                )}
              </div>
              <label className="block">
                <span className={label}>Request owner {required}</span>
                <select value={owner} onChange={(event) => setOwner(event.target.value)} className={field}>
                  <option value="">Choose a person</option>
                  {users.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-[11px] text-slate-400">Who Creative goes back to with questions.</span>
              </label>
              {type === "performance_marketing" && (
                <label className="block sm:col-span-2">
                  <span className={label}>Campaign</span>
                  <select value={campaign} onChange={(event) => setCampaign(event.target.value)} disabled={!project} className={field}>
                    <option value="">{campaigns.length ? "Not in a campaign yet" : "No campaigns for this project yet"}</option>
                    {campaigns.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </section>

          <section className="space-y-3">
            <p className={sectionTitle}>Specs / Platform</p>
            <div className="flex flex-wrap gap-2">
              {SPEC_FORMATS.map((formatName) => {
                const item = specItems.find((entry) => entry.format === formatName);
                return (
                  <span key={formatName} className={chip(Boolean(item))}>
                    <button
                      type="button"
                      onClick={() => setSpecItems((current) => (item ? current.filter((entry) => entry.format !== formatName) : [...current, { format: formatName, quantity: 1 }]))}
                      className="text-left"
                    >
                      {formatName}
                    </button>
                    {item && (
                      <input
                        type="number"
                        min={1}
                        value={item.quantity}
                        onChange={(event) => {
                          const quantity = Math.max(1, Number.parseInt(event.target.value, 10) || 1);
                          setSpecItems((current) => current.map((entry) => (entry.format === formatName ? { ...entry, quantity } : entry)));
                        }}
                        aria-label={`How many ${formatName}`}
                        className="h-6 w-12 rounded-full border border-slate-300 bg-white px-2 text-center text-xs font-semibold text-slate-900 focus:outline-none"
                      />
                    )}
                  </span>
                );
              })}
            </div>
          </section>

          <section className="space-y-3">
            <p className={sectionTitle}>Copy</p>
            <label className="block">
              <span className={label}>What are we creating? {required}</span>
              <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Open day flyer, speaker ads, loop video" className={field} />
            </label>
            <label className="block">
              <span className={label}>Key message</span>
              {textarea("key_message", "What is the ONE main thing we need to communicate?")}
            </label>
            <label className="block">
              <span className={label}>CTA</span>
              <input value={brief.cta ?? ""} onChange={(event) => setBrief((current) => ({ ...current, cta: event.target.value }))} placeholder="What action should the audience take, if applicable?" className={field} />
            </label>
          </section>

          <section className="space-y-3">
            <p className={sectionTitle}>Brand</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <span className={label}>Existing brand guidelines?</span>
                <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-300">
                  {(["yes", "no"] as const).map((value) => (
                    <button key={value} type="button" onClick={() => setHasGuidelines(hasGuidelines === value ? null : value)} className={segment(hasGuidelines === value)}>
                      {value === "yes" ? "Yes" : "No"}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className={label}>How strict are they?</span>
                <div className="grid grid-cols-3 overflow-hidden rounded-lg border border-slate-300">
                  {GUIDELINE_STRICTNESS.map((option) => (
                    <button key={option.value} type="button" onClick={() => setStrictness(strictness === option.value ? null : option.value)} className={`${segment(strictness === option.value)} text-xs`}>
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div>
              <span className={label}>Brand guidelines / Assets</span>
              <span className={hint}>The guidelines, logos, fonts, brand folder, brochure or existing assets: from Dropbox or a link.</span>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input value={guidelinesLink} onChange={(event) => setGuidelinesLink(event.target.value)} placeholder="https://" className={field} />
                <div className="flex shrink-0 gap-2">
                  <DropboxChooseButton compact label="Choose a file from Dropbox" onChoose={(file) => setGuidelinesLink(file.link)} />
                  <DropboxChooseButton compact label="Choose a folder from Dropbox" folderselect onChoose={(file) => setGuidelinesLink(file.link)} />
                </div>
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <p className={sectionTitle}>Peg / Inspiration</p>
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
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 text-slate-500 hover:bg-slate-50 hover:text-rose-600"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button type="button" onClick={() => setLinks((current) => [...current, ""])} className="text-xs font-semibold text-brand-olive hover:underline">
              + Add another link
            </button>
          </section>

          <section className="space-y-3">
            <p className={sectionTitle}>Details</p>
            {detailFields.map((f) => (
              <label key={f.key} className="block">
                <span className={label}>{f.label}</span>
                {textarea(f.key, f.hint)}
              </label>
            ))}
          </section>

          {canEdit && <p className="rounded-lg bg-brand-cream/60 px-3 py-2 text-xs text-slate-600">Fill in as much as you can, to prevent multiple revisions later.</p>}
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        </fieldset>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-200 px-5 py-3">
          <div>
            {editing && canEdit &&
              (confirmDelete ? (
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
                <button type="button" onClick={() => setConfirmDelete(true)} className="text-sm font-medium text-slate-500 hover:text-rose-600">
                  Delete request
                </button>
              ))}
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded-full border border-slate-300 px-5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
              Cancel
            </button>
            {canEdit && (
              <button type="button" onClick={() => void save()} disabled={saving} className="rounded-full bg-brand-brown px-6 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">
                {saving ? "Saving…" : editing ? "Save changes" : "Submit request"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
