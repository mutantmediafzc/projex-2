"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { TEAM_ROLES, clientUpdatesFor, teamGroupsFor, type ProjectTeam as Team, type TeamRoleKey } from "@/lib/projectTeam";

export type TeamUser = {
  superAdmin?: boolean;
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  designation: string | null;
  avatar_url: string | null;
};

type Props = {
  projectId: string;
  projectTypes: string[];
  /** Linked clients the team is copied onto, so their notifications and calendar access follow the project. */
  links: { social: string | null; seo: string | null; email: string | null };
};

export function fullName(user: TeamUser) {
  return [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email || "Unknown";
}

export function Avatar({ user, size = "h-7 w-7 text-[10px]" }: { user: TeamUser; size?: string }) {
  const initials = `${(user.firstName || "U")[0]}${(user.lastName || "")[0] || ""}`.toUpperCase();
  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-olive font-semibold text-white ${size}`}>
      {user.avatar_url ? <img src={user.avatar_url} alt="" className="h-full w-full object-cover" /> : initials}
    </span>
  );
}

/** "Add" button that opens a searchable list of active users. */
export function AddPersonPicker({ users, selectedIds, onChange, disabled }: { users: TeamUser[]; selectedIds: string[]; onChange: (ids: string[]) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  // Opens upwards when there isn't room below (e.g. the last role on the page).
  const [upwards, setUpwards] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!ref.current?.contains(event.target as Node)) {
        setOpen(false);
        setSearch("");
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        setSearch("");
      }
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const term = search.trim().toLowerCase();
  const shown = users.filter((user) => !term || `${fullName(user)} ${user.email ?? ""} ${user.designation ?? ""}`.toLowerCase().includes(term));

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (!open && ref.current) {
            const rect = ref.current.getBoundingClientRect();
            setUpwards(window.innerHeight - rect.bottom < 360 && rect.top > window.innerHeight - rect.bottom);
          }
          setOpen(!open);
        }}
        className="inline-flex h-8 items-center gap-1 rounded-full border border-dashed border-slate-300 px-3 text-xs font-semibold text-slate-600 hover:border-brand-olive hover:text-brand-olive disabled:opacity-50"
      >
        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
          <path d="M12 5v14M5 12h14" />
        </svg>
        {selectedIds.length ? "Edit" : "Assign"}
      </button>
      {open && (
        <div className={`absolute right-0 z-40 w-72 rounded-xl border border-slate-200 bg-white p-2 shadow-xl ${upwards ? "bottom-10" : "top-10"}`}>
          <input
            autoFocus
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search people"
            className="mb-2 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
          />
          <div className="max-h-64 overflow-y-auto">
            {shown.map((user) => {
              const checked = selectedIds.includes(user.id);
              return (
                <label key={user.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onChange(checked ? selectedIds.filter((id) => id !== user.id) : [...selectedIds, user.id])}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <Avatar user={user} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-slate-900">{fullName(user)}</span>
                    {user.designation && <span className="block truncate text-[11px] text-slate-500">{user.designation}</span>}
                  </span>
                </label>
              );
            })}
            {shown.length === 0 && <p className="px-2 py-3 text-sm text-slate-500">No one found.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

/** A project's team: only the roles for its project types. Changes save at once and are copied onto its linked clients. */
export default function ProjectTeam({ projectId, projectTypes, links }: Props) {
  const [users, setUsers] = useState<TeamUser[]>([]);
  const [team, setTeam] = useState<Team>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [usersRes, projectRes] = await Promise.all([
      supabaseClient.from("users").select("id, email, full_name, designation:job_title, avatar_url, role").eq("is_active", true).order("full_name"),
      supabaseClient.from("projects").select("team").eq("id", projectId).maybeSingle(),
    ]);
    setUsers(
      ((usersRes.data ?? []) as { id: string; email: string | null; full_name: string | null; designation: string | null; avatar_url: string | null; role: string | null }[]).map((row) => {
        const parts = (row.full_name || "").split(" ");
        return { id: row.id, email: row.email, firstName: parts[0] || null, lastName: parts.slice(1).join(" ") || null, designation: row.designation, avatar_url: row.avatar_url, superAdmin: row.role === "super_admin" || row.role === "owner" };
      }),
    );
    setTeam(((projectRes.data?.team as Team | null) ?? {}) as Team);
    setLoading(false);
  }, [projectId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function change(role: TeamRoleKey, ids: string[]) {
    setSaving(true);
    setError(null);
    const next: Team = { ...team, [role]: ids };
    const previous = team;
    setTeam(next);
    const { error: saveError } = await supabaseClient.from("projects").update({ team: next }).eq("id", projectId);
    if (saveError) {
      setTeam(previous);
      setError(saveError.message);
      setSaving(false);
      return;
    }
    // Copy onto the linked clients so workflow notifications and calendar access use the same people.
    const syncs = (["social", "seo", "email"] as const)
      .filter((service) => links[service])
      .map((service) => ({ id: links[service] as string, updates: clientUpdatesFor(service, role, ids) }))
      .filter((sync) => Object.keys(sync.updates).length);
    const results = await Promise.all(syncs.map((sync) => supabaseClient.from("social_projects").update(sync.updates).eq("id", sync.id)));
    const syncError = results.find((result) => result.error)?.error;
    if (syncError) setError(`Saved, but the linked client could not be updated: ${syncError.message}`);
    setSaving(false);
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
        <div className="h-4 w-4 animate-spin rounded-full border-2 border-brand-olive border-t-transparent" />
        Loading team
      </div>
    );
  }

  const groups = teamGroupsFor(projectTypes);
  const shownKeys = groups.flatMap((group) => group.keys);
  const filled = shownKeys.filter((key) => team[key]?.length).length;
  const people = [...new Set(shownKeys.flatMap((key) => team[key] ?? []))]
    .map((id) => users.find((user) => user.id === id))
    .filter((user): user is TeamUser => Boolean(user));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Team</h2>
          <p className="text-sm text-slate-500">
            {filled} of {shownKeys.length} roles filled, {people.length} {people.length === 1 ? "person" : "people"}. Only the roles for this project&apos;s types are shown.
            {links.social || links.seo || links.email ? " Everyone here gets the linked calendars' workflow notifications and can open them." : ""}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {saving && <span className="text-xs text-slate-500">Saving</span>}
          <div className="flex -space-x-2">
            {people.slice(0, 8).map((user) => (
              <span key={user.id} title={fullName(user)} className="rounded-full ring-2 ring-white">
                <Avatar user={user} size="h-8 w-8 text-[11px]" />
              </span>
            ))}
            {people.length > 8 && (
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 ring-2 ring-white">+{people.length - 8}</span>
            )}
          </div>
        </div>
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {groups.map((group) => (
        <section key={group.title} className="rounded-2xl border border-slate-200 bg-white">
          <p className="border-b border-slate-200 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-slate-900">{group.title}</p>
          <div className="divide-y divide-slate-100">
            {group.keys.map((key) => {
              const role = TEAM_ROLES[key];
              const ids = team[key] ?? [];
              const assigned = ids.map((id) => users.find((user) => user.id === id)).filter((user): user is TeamUser => Boolean(user));
              return (
                <div key={key} className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center">
                  <div className="sm:w-72 sm:shrink-0">
                    <p className="text-sm font-medium text-slate-900">{role.label}</p>
                    <p className="text-xs text-slate-500">{role.description}</p>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    {assigned.map((user) => (
                      <span key={user.id} className="inline-flex h-8 items-center gap-2 rounded-full border border-slate-200 bg-slate-50 pl-1 pr-2.5 text-sm text-slate-900">
                        <Avatar user={user} size="h-6 w-6 text-[9px]" />
                        {fullName(user)}
                        <button
                          type="button"
                          onClick={() => void change(key, ids.filter((id) => id !== user.id))}
                          disabled={saving}
                          aria-label={`Remove ${fullName(user)} from ${role.label}`}
                          className="text-slate-400 hover:text-rose-600"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                    {assigned.length === 0 && <span className="text-sm text-amber-700">Not assigned</span>}
                  </div>
                  <div className="sm:ml-auto">
                    <AddPersonPicker
                      // Client Approval approves on the client's behalf, so only Super Admins can hold it.
                      users={key === "client_approver_ids" ? users.filter((user) => user.superAdmin) : users}
                      selectedIds={ids}
                      onChange={(next) => void change(key, next)}
                      disabled={saving}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
