"use client";

import { useState, useEffect, useRef } from "react";
import { supabaseClient } from "@/lib/supabaseClient";

type User = {
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  designation: string | null;
  avatar_url: string | null;
};

type TeamAssignment = {
  project_manager_ids: string[];
  account_manager_ids: string[];
  creative_team_lead_ids: string[];
  creative_ids: string[];
  videographer_ids: string[];
  social_media_specialist_ids: string[];
  performance_marketer_ids: string[];
  email_whatsapp_specialist_ids: string[];
  website_blogs_specialist_ids: string[];
  content_creator_ids: string[];
  production_traffic_coordinator_ids: string[];
  content_approver_ids: string[];
};

type Props = {
  projectId: string;
  onUpdate?: () => void;
  /** Which roles to show, grouped (defaults to the social media roles). */
  groups?: RoleGroup[];
  /** Per-role label and description overrides, e.g. for SEO & GEO clients. */
  roleText?: Partial<Record<keyof TeamAssignment, { label: string; description: string }>>;
};

export type RoleGroup = { title: string; keys: (keyof TeamAssignment)[] };

const ROLE_CONFIG = [
  { key: "project_manager_ids" as const, label: "Project Management", description: "Oversees project execution" },
  { key: "account_manager_ids" as const, label: "Account Management", description: "Manages the client relationship" },
  { key: "content_approver_ids" as const, label: "Content Approval", description: "Approves content before it goes to the client" },
  { key: "creative_team_lead_ids" as const, label: "Creative Team Lead", description: "Leads creative direction" },
  { key: "creative_ids" as const, label: "Creative", description: "Creates visual assets" },
  { key: "content_creator_ids" as const, label: "Content Creation", description: "Creates content for all platforms" },
  { key: "production_traffic_coordinator_ids" as const, label: "Production & Traffic Coordination", description: "Coordinates production schedules and workflow traffic" },
  { key: "videographer_ids" as const, label: "Photography/Videography", description: "Handles photo and video shoots" },
  { key: "social_media_specialist_ids" as const, label: "Social Media", description: "Handles captions and publishing" },
  { key: "performance_marketer_ids" as const, label: "Performance Marketing", description: "Manages boosted content" },
  { key: "email_whatsapp_specialist_ids" as const, label: "Email & WhatsApp", description: "Handles email and WhatsApp campaigns" },
  { key: "website_blogs_specialist_ids" as const, label: "SEO & GEO", description: "Manages SEO and articles" },
];

const ROLE_GROUPS: RoleGroup[] = [
  { title: "Client and project", keys: ["project_manager_ids", "account_manager_ids", "content_approver_ids"] },
  {
    title: "Creative and production",
    keys: ["creative_team_lead_ids", "creative_ids", "content_creator_ids", "production_traffic_coordinator_ids", "videographer_ids"],
  },
  { title: "Channels", keys: ["social_media_specialist_ids"] },
];

function fullName(user: User) {
  return [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email || "Unknown";
}

function Avatar({ user, size = "h-7 w-7 text-[10px]" }: { user: User; size?: string }) {
  const initials = `${(user.firstName || "U")[0]}${(user.lastName || "")[0] || ""}`.toUpperCase();
  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-olive font-semibold text-white ${size}`}>
      {user.avatar_url ? <img src={user.avatar_url} alt="" className="h-full w-full object-cover" /> : initials}
    </span>
  );
}

/** "Add" button that opens a searchable list of active users. */
function AddPersonPicker({ users, selectedIds, onChange, disabled }: { users: User[]; selectedIds: string[]; onChange: (ids: string[]) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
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
        onClick={() => setOpen(!open)}
        className="inline-flex h-8 items-center gap-1 rounded-full border border-dashed border-slate-300 px-3 text-xs font-semibold text-slate-600 hover:border-brand-olive hover:text-brand-olive disabled:opacity-50"
      >
        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
          <path d="M12 5v14M5 12h14" />
        </svg>
        {selectedIds.length ? "Edit" : "Assign"}
      </button>
      {open && (
        <div className="absolute right-0 top-10 z-40 w-72 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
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

export default function TeamAssignments({ projectId, onUpdate, groups = ROLE_GROUPS, roleText }: Props) {
  const [users, setUsers] = useState<User[]>([]);
  const [assignments, setAssignments] = useState<TeamAssignment>({
    project_manager_ids: [],
    account_manager_ids: [],
    creative_team_lead_ids: [],
    creative_ids: [],
    videographer_ids: [],
    social_media_specialist_ids: [],
    performance_marketer_ids: [],
    email_whatsapp_specialist_ids: [],
    website_blogs_specialist_ids: [],
    content_creator_ids: [],
    production_traffic_coordinator_ids: [],
    content_approver_ids: [],
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadData();
  }, [projectId]);

  async function loadData() {
    setLoading(true);
    
    // Load users from users table (accessible to all authenticated users)
    const { data: dbUsers } = await supabaseClient
      .from("users")
      .select("id, email, full_name, designation, avatar_url")
      .eq("is_active", true)
      .order("full_name");
    
    if (dbUsers) {
      const mappedUsers: User[] = dbUsers.map((u: any) => {
        const nameParts = (u.full_name || "").split(" ");
        return {
          id: u.id,
          email: u.email,
          firstName: nameParts[0] || null,
          lastName: nameParts.slice(1).join(" ") || null,
          designation: u.designation || null,
          avatar_url: u.avatar_url || null,
        };
      });
      setUsers(mappedUsers);
    }

    // Load current assignments (now arrays)
    const { data: project } = await supabaseClient
      .from("social_projects")
      .select("project_manager_ids, account_manager_ids, creative_team_lead_ids, creative_ids, videographer_ids, social_media_specialist_ids, performance_marketer_ids, email_whatsapp_specialist_ids, website_blogs_specialist_ids, content_creator_ids, production_traffic_coordinator_ids, content_approver_ids")
      .eq("id", projectId)
      .single();

    if (project) {
      setAssignments({
        project_manager_ids: project.project_manager_ids || [],
        account_manager_ids: project.account_manager_ids || [],
        creative_team_lead_ids: project.creative_team_lead_ids || [],
        creative_ids: project.creative_ids || [],
        videographer_ids: project.videographer_ids || [],
        social_media_specialist_ids: project.social_media_specialist_ids || [],
        performance_marketer_ids: project.performance_marketer_ids || [],
        email_whatsapp_specialist_ids: project.email_whatsapp_specialist_ids || [],
        website_blogs_specialist_ids: project.website_blogs_specialist_ids || [],
        content_creator_ids: project.content_creator_ids || [],
        production_traffic_coordinator_ids: project.production_traffic_coordinator_ids || [],
        content_approver_ids: project.content_approver_ids || [],
      });
    }

    setLoading(false);
  }

  async function handleAssignmentChange(roleKey: keyof TeamAssignment, userIds: string[]) {
    setSaving(true);
    
    const updateData = { [roleKey]: userIds.length > 0 ? userIds : null };
    
    const { error } = await supabaseClient
      .from("social_projects")
      .update(updateData)
      .eq("id", projectId);

    if (!error) {
      setAssignments(prev => ({ ...prev, [roleKey]: userIds }));
      onUpdate?.();
    }
    
    setSaving(false);
  }

  // Get all unique assigned user IDs for the header avatars


  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
        <div className="h-4 w-4 animate-spin rounded-full border-2 border-brand-olive border-t-transparent" />
        Loading team
      </div>
    );
  }

  const shownKeys = groups.flatMap((group) => group.keys);
  const assignedRolesCount = shownKeys.filter((key) => assignments[key]?.length).length;
  const allAssignedUserIds = [...new Set(shownKeys.flatMap((key) => assignments[key] || []))];
  const people = allAssignedUserIds.map((id) => users.find((user) => user.id === id)).filter((user): user is User => Boolean(user));
  const roleByKey = Object.fromEntries(ROLE_CONFIG.map((role) => [role.key, { ...role, ...(roleText?.[role.key] ?? {}) }]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Team</h2>
          <p className="text-sm text-slate-500">
            {assignedRolesCount} of {shownKeys.length} roles filled, {people.length} {people.length === 1 ? "person" : "people"}. Everyone here gets this client&apos;s workflow notifications and can open its calendar.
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

      {groups.map((group) => (
        <section key={group.title} className="rounded-2xl border border-slate-200 bg-white">
          <p className="border-b border-slate-200 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-slate-900">{group.title}</p>
          <div className="divide-y divide-slate-100">
            {group.keys.map((key) => {
              const role = roleByKey[key];
              const ids = assignments[key] || [];
              const assigned = ids.map((id) => users.find((user) => user.id === id)).filter((user): user is User => Boolean(user));
              return (
                <div key={key} className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center">
                  <div className="sm:w-72 sm:shrink-0">
                    <p className="text-sm font-medium text-slate-900">{role.label}</p>
                    <p className="text-xs text-slate-500">{role.description}</p>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    {assigned.map((user) => (
                      <span key={user.id} className="group inline-flex h-8 items-center gap-2 rounded-full border border-slate-200 bg-slate-50 pl-1 pr-2.5 text-sm text-slate-900">
                        <Avatar user={user} size="h-6 w-6 text-[9px]" />
                        {fullName(user)}
                        <button
                          type="button"
                          onClick={() => void handleAssignmentChange(key, ids.filter((id) => id !== user.id))}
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
                    <AddPersonPicker users={users} selectedIds={ids} onChange={(next) => void handleAssignmentChange(key, next)} disabled={saving} />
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
