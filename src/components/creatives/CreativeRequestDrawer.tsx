"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { supabaseClient } from "@/lib/supabaseClient";
import SearchSelect from "@/components/SearchSelect";
import { projectTypeList } from "@/lib/projectTypes";
import {
  BRIEF_SECTIONS,
  CREATIVE_PROJECT_TYPES,
  CREATIVE_SELECT,
  CREATIVE_STATUSES,
  CREATIVE_TYPES,
  GUIDELINE_STRICTNESS,
  creativeReference,
  creativeTypesForProject,
  normaliseCreative,
  type CreativeRequest,
  type CreativeStatus,
  type CreativeType,
} from "@/lib/creatives";

type ProjectOption = { id: string; name: string; companyId: string; companyName: string; types: CreativeType[] };
type UserOption = { id: string; name: string };

type Props = {
  /** The request to view and edit; null creates a new one. */
  request: CreativeRequest | null;
  /** Preselects the client when adding from a client's page. */
  companyId?: string | null;
  /** Preselects the final deadline when adding from a calendar day. */
  date?: string | null;
  onClose: () => void;
  onSaved: (request: CreativeRequest) => void;
  onDeleted: (id: string) => void;
};

type Brief = Partial<Record<keyof CreativeRequest, string>>;

const BRIEF_KEYS = BRIEF_SECTIONS.flatMap((section) => section.fields.map((field) => field.key));

function emptyToNull(value: string | null | undefined) {
  const trimmed = (value ?? "").trim();
  return trimmed ? trimmed : null;
}

/** Add or edit a creative request: client, project, type, status, deadlines, owner and the full creative brief. */
export default function CreativeRequestDrawer({ request, companyId = null, date = null, onClose, onSaved, onDeleted }: Props) {
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [meId, setMeId] = useState<string | null>(null);

  const [company, setCompany] = useState<string>(request?.company_id ?? companyId ?? "");
  const [project, setProject] = useState<string>(request?.project_id ?? "");
  const [type, setType] = useState<CreativeType | "">(request?.request_type ?? "");
  const [status, setStatus] = useState<CreativeStatus>(request?.status ?? "production");
  const [title, setTitle] = useState(request?.title ?? "");
  const [draftDue, setDraftDue] = useState(request?.draft_due ?? "");
  const [finalDue, setFinalDue] = useState(request?.final_due ?? date ?? "");
  const [owner, setOwner] = useState<string>(request?.owner_id ?? "");
  const [hasGuidelines, setHasGuidelines] = useState<"yes" | "no" | null>(request?.has_guidelines ?? null);
  const [guidelinesLink, setGuidelinesLink] = useState(request?.guidelines_link ?? "");
  const [strictness, setStrictness] = useState<"strict" | "some" | "free" | null>(request?.guideline_strictness ?? null);
  const [brief, setBrief] = useState<Brief>(() => {
    const initial: Brief = {};
    BRIEF_KEYS.forEach((key) => {
      initial[key] = (request?.[key] as string | null) ?? "";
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
        supabaseClient
          .from("projects")
          .select("id, name, project_type, project_types, is_archived, company_id, company:companies(id, name)")
          .eq("is_archived", false)
          .order("name"),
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
      if (!request && id) setOwner((current) => current || id);
    }
    void load();
    return () => {
      alive = false;
    };
  }, [request]);

  const companies = useMemo(() => {
    const map = new Map<string, string>();
    projects.forEach((option) => map.set(option.companyId, option.companyName));
    // Keep an existing request's client even if its project has since changed type.
    if (request?.company && !map.has(request.company.id)) map.set(request.company.id, request.company.name);
    return [...map.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [projects, request]);

  const companyProjects = useMemo(() => projects.filter((option) => option.companyId === company), [projects, company]);
  const chosenProject = projects.find((option) => option.id === project) ?? null;
  const allowedTypes = chosenProject ? CREATIVE_TYPES.filter((option) => chosenProject.types.includes(option.value)) : CREATIVE_TYPES;

  // Pick the only project for a client, and the only type for a project.
  useEffect(() => {
    if (!company || project || companyProjects.length !== 1) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProject(companyProjects[0].id);
  }, [company, project, companyProjects]);

  useEffect(() => {
    if (!chosenProject) return;
    if (type && chosenProject.types.includes(type)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setType(chosenProject.types.length === 1 ? chosenProject.types[0] : "");
  }, [chosenProject, type]);

  const companyName = companies.find((option) => option.id === company)?.name ?? null;

  async function save() {
    const missing = [!company && "client", !project && "project", !type && "type", !title.trim() && "what we are creating", !finalDue && "final deadline", !owner && "request owner"].filter(Boolean);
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
    const payload: Record<string, unknown> = {
      company_id: company,
      project_id: project,
      request_type: type,
      status,
      title: title.trim(),
      draft_due: draftDue || null,
      final_due: finalDue,
      owner_id: owner,
      has_guidelines: hasGuidelines,
      guidelines_link: emptyToNull(guidelinesLink),
      guideline_strictness: strictness,
      updated_at: new Date().toISOString(),
    };
    BRIEF_KEYS.forEach((key) => {
      payload[key] = emptyToNull(brief[key]);
    });
    const query = request
      ? supabaseClient.from("creative_briefs").update(payload).eq("id", request.id).select(CREATIVE_SELECT).single()
      : supabaseClient.from("creative_briefs").insert({ ...payload, created_by: meId }).select(CREATIVE_SELECT).single();
    const { data, error: saveError } = await query;
    setSaving(false);
    if (saveError || !data) {
      setError(saveError?.message ?? "Could not save the request.");
      return;
    }
    const saved = normaliseCreative(data as Record<string, unknown>);
    if (!request) {
      // Tell Raven about the new request; saving does not wait on it.
      const { data: session } = await supabaseClient.auth.getSession();
      void fetch("/api/creatives/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.session?.access_token ?? ""}` },
        body: JSON.stringify({ id: saved.id }),
      }).catch(() => undefined);
    }
    onSaved(saved);
  }

  async function remove() {
    if (!request) return;
    setSaving(true);
    const { error: deleteError } = await supabaseClient.from("creative_briefs").delete().eq("id", request.id);
    setSaving(false);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    onDeleted(request.id);
  }

  const label = "mb-1.5 block text-sm font-semibold text-slate-900";
  const hint = "mb-1.5 block text-xs text-slate-500";
  const field = "h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";
  const area = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";
  const chip = (on: boolean) =>
    `no-lift rounded-full border px-3 py-1.5 text-sm font-medium ${on ? "border-brand-olive bg-brand-olive-tint text-brand-brown" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`;
  const required = <span className="text-rose-600">*</span>;

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex justify-end bg-black/30" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div role="dialog" aria-label={request ? "Creative request" : "Add a creative request"} className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl sm:rounded-l-2xl">
        <div className="flex items-start justify-between gap-3 bg-brand-olive-tint px-6 py-5 sm:rounded-tl-2xl">
          <div className="min-w-0">
            <h2 className="text-xl font-semibold text-slate-900">{request ? request.title : "Add a creative request"}</h2>
            {request && (
              <p className="mt-0.5 text-xs text-slate-600">
                {creativeReference(request)} · {request.company?.name}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="no-lift rounded-lg p-1.5 text-slate-600 hover:bg-white/60">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-6">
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
            {projects.length > 0 && companies.length === 0 && <span className="mt-1 block text-xs text-slate-500">No client has a Branding, Social Media or Performance Marketing project.</span>}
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
              {request?.project && !companyProjects.some((option) => option.id === request.project?.id) && <option value={request.project.id}>{request.project.name}</option>}
            </select>
          </label>

          <div>
            <span className={label}>Type {required}</span>
            <div className="flex flex-wrap gap-2">
              {allowedTypes.map((option) => (
                <button key={option.value} type="button" onClick={() => setType(option.value)} className={chip(type === option.value)}>
                  <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${option.dot}`} />
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className={label}>What are we creating? {required}</span>
            <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Open day flyer, speaker ads, loop video" className={field} />
          </label>

          <label className="block">
            <span className={label}>Status</span>
            <select value={status} onChange={(event) => setStatus(event.target.value as CreativeStatus)} className={field}>
              {CREATIVE_STATUSES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={label}>First draft due</span>
              <input type="date" value={draftDue} onChange={(event) => setDraftDue(event.target.value)} className={field} />
            </label>
            <label className="block">
              <span className={label}>Final due {required}</span>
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
              <span className={hint}>Paste link to guidelines, logos, fonts, brand folder, brochure or existing assets.</span>
              <input value={guidelinesLink} onChange={(event) => setGuidelinesLink(event.target.value)} placeholder="https://" className={field} />
            </label>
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
              {section.fields.map((briefField) => (
                <label key={briefField.key} className="block">
                  <span className={label}>{briefField.label}</span>
                  <span className={hint}>{briefField.hint}</span>
                  <textarea
                    value={brief[briefField.key] ?? ""}
                    onChange={(event) => setBrief((current) => ({ ...current, [briefField.key]: event.target.value }))}
                    rows={briefField.kind === "link" ? 2 : 3}
                    className={area}
                  />
                </label>
              ))}
            </section>
          ))}

          <p className="rounded-lg bg-brand-cream/60 px-3 py-2 text-xs text-slate-600">Fill in as much as you can, to prevent multiple revisions later.</p>

          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-6 py-4">
          {request ? (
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
            <button type="button" onClick={onClose} className="rounded-full px-4 py-2 text-sm font-semibold text-brand-olive hover:bg-brand-olive-tint">
              Cancel
            </button>
          )}
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="rounded-full bg-brand-brown px-6 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
          >
            {saving ? "Saving..." : request ? "Save" : "Add request"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
