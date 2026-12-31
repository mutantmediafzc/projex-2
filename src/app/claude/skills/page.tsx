"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import { SKILL_SERVICES, serviceLabel, skillGroup } from "@/lib/claudeSkillGroups";

type Skill = { id: string; command: string; name: string; description: string; instructions: string; enabled: boolean; service?: string | null };
type Draft = Omit<Skill, "id"> & { id?: string };

const EMPTY: Draft = { command: "", name: "", description: "", instructions: "", enabled: true, service: null };

async function authHeaders() {
  const { data } = await supabaseClient.auth.getSession();
  return { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` };
}

/** Claude > Skills: Super Admins add the /commands people can load in the Claude chat. */
export default function ClaudeSkillsPage() {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [canManage, setCanManage] = useState<boolean | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [search, setSearch] = useState("");
  const [serviceFilter, setServiceFilter] = useState("all");

  const load = useCallback(async () => {
    const response = await fetch("/api/claude/skills", { headers: await authHeaders() });
    const payload = (await response.json().catch(() => ({}))) as { skills?: Skill[]; canManage?: boolean; error?: string };
    if (!response.ok) {
      setError(payload.error ?? "Could not load skills.");
      setCanManage(false);
      return;
    }
    setSkills(payload.skills ?? []);
    setCanManage(!!payload.canManage);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function save() {
    if (!draft) return;
    setSaving(true);
    const response = await fetch("/api/claude/skills", { method: "POST", headers: await authHeaders(), body: JSON.stringify(draft) });
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    setSaving(false);
    if (!response.ok) return setError(payload.error ?? "Could not save the skill.");
    setError(null);
    setDraft(null);
    await load();
  }

  async function remove(skill: { id?: string; command: string }) {
    if (!skill.id) return;
    const response = await fetch(`/api/claude/skills?id=${encodeURIComponent(skill.id)}`, { method: "DELETE", headers: await authHeaders() });
    if (!response.ok) return setError("Could not delete the skill.");
    setConfirmDelete(false);
    setDraft(null);
    await load();
  }

  const term = search.trim().toLowerCase();
  const shown = skills.filter(
    (skill) =>
      (serviceFilter === "all" || skillGroup(skill) === serviceFilter) &&
      (!term || `${skill.command} ${skill.name} ${skill.description}`.toLowerCase().includes(term)),
  );

  if (canManage === null) return <p className="text-sm text-slate-500">Loading skills…</p>;
  if (!canManage) return <p className="text-sm text-slate-500">{error ?? "Only Super Admins can manage Claude skills."}</p>;

  return (
    <div className="space-y-6 pb-20">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/claude" className="text-sm text-slate-500 hover:underline">
            ← Claude
          </Link>
          <h1 className="text-2xl font-semibold text-slate-900">Skills</h1>
          <p className="text-sm text-slate-500">Saved instructions anyone can load in the Claude chat by typing / and the command. Claude still only reads Cream.</p>
        </div>
        {!draft && (
          <button type="button" onClick={() => { setConfirmDelete(false); setDraft({ ...EMPTY }); }} className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90">
            + New skill
          </button>
        )}
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {draft && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="font-medium text-slate-900">Command</span>
              <div className="mt-1 flex items-center rounded-lg border border-slate-300 bg-white px-3 focus-within:border-brand-olive">
                <span className="font-mono text-slate-400">/</span>
                <input
                  value={draft.command}
                  onChange={(event) => setDraft({ ...draft, command: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })}
                  placeholder="operation-rank"
                  className="h-9 flex-1 border-0 bg-transparent px-1 font-mono text-sm focus:outline-none"
                />
              </div>
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-900">Name</span>
              <input
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                placeholder="Operation Rank"
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-brand-olive focus:outline-none"
              />
            </label>
          </div>
          <label className="block text-sm">
            <span className="font-medium text-slate-900">Service</span>
            <select
              value={draft.service ?? ""}
              onChange={(event) => setDraft({ ...draft, service: event.target.value || null })}
              className="mt-1 block h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-brand-olive focus:outline-none sm:w-80"
            >
              <option value="">Work it out from the name ({serviceLabel(skillGroup({ ...draft, service: null }))})</option>
              {SKILL_SERVICES.map((service) => (
                <option key={service.key} value={service.key}>
                  {service.label}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-slate-500">Where the skill is listed in the Claude chat.</span>
          </label>
          <label className="block text-sm">
            <span className="font-medium text-slate-900">Short description</span>
            <input
              value={draft.description}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
              placeholder="Shown in the / list"
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-brand-olive focus:outline-none"
            />
          </label>
          <label className="block text-sm">
            <span className="font-medium text-slate-900">Instructions</span>
            <textarea
              value={draft.instructions}
              onChange={(event) => setDraft({ ...draft, instructions: event.target.value })}
              rows={14}
              placeholder="What Claude should do, step by step, and what the answer should look like."
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm focus:border-brand-olive focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-900">
            <input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} className="h-4 w-4 accent-brand-olive" />
            Available in the chat
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={saving} onClick={() => void save()} className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
              {saving ? "Saving…" : "Save skill"}
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setError(null);
                setConfirmDelete(false);
              }}
              className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50"
            >
              Cancel
            </button>
            {draft.id && (
              <div className="ml-auto flex items-center gap-2">
                {confirmDelete ? (
                  <>
                    <span className="text-sm text-slate-600">Delete /{draft.command}? This can&apos;t be undone.</span>
                    <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
                      Keep it
                    </button>
                    <button type="button" onClick={() => void remove(draft)} className="rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">
                      Yes, delete
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => setConfirmDelete(true)} className="rounded-full border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50">
                    Delete skill
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {!draft && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={serviceFilter}
              onChange={(event) => setServiceFilter(event.target.value)}
              aria-label="Filter by service"
              className="h-10 rounded-full border border-slate-300 bg-white px-4 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
            >
              <option value="all">All services</option>
              {SKILL_SERVICES.map((service) => (
                <option key={service.key} value={service.key}>
                  {service.label}
                </option>
              ))}
            </select>
            <div className="flex-1" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search skills"
              aria-label="Search skills"
              className="h-10 w-full rounded-full border border-slate-300 bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none sm:w-72"
            />
          </div>
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {shown.length === 0 ? (
              <p className="p-5 text-sm text-slate-500">{skills.length ? "No skill matches." : "No skills yet."}</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {shown.map((skill) => (
                  <li key={skill.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900">
                        <span className="font-mono">/{skill.command}</span> <span className="font-normal text-slate-500">· {skill.name}</span>
                        <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{serviceLabel(skillGroup(skill))}</span>
                        {!skill.enabled && <span className="ml-2 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">Off</span>}
                      </p>
                      {skill.description && <p className="truncate text-xs text-slate-500">{skill.description}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDelete(false);
                        setDraft({ ...skill, service: skill.service ?? null });
                      }}
                      className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50"
                    >
                      Edit
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
