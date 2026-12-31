"use client";

import { useUrlParam } from "@/lib/useUrlParam";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { supabaseClient } from "@/lib/supabaseClient";
import { projectTypeList } from "@/lib/projectTypes";
import { normaliseProjectStatus } from "@/lib/projectStatus";
import CreativeRequestDrawer from "@/components/creatives/CreativeRequestDrawer";
import RequestModal from "@/components/creatives/RequestModal";
import FilterPopover from "@/components/FilterPopover";
import { loadCreativeItems } from "@/lib/creativesData";
import RequestsTable from "@/components/creatives/RequestsTable";
import TeamStack, { type TeamUser } from "@/components/TeamStack";
import {
  CREATIVE_STATUSES,
  CREATIVE_TYPES,
  creativeTypesForProject,
  formatCreativeDate,
  DONE_STATUSES,
  isCreativeOverdue,
  todayKey,
  type CreativeClientStatus,
  type CreativeItem,
  type CreativeType,
} from "@/lib/creatives";
import ActionLabel, { PHONE_ICON_BUTTON } from "@/components/ActionLabel";

type TeamKey = "creative_ids" | "content_creator_ids" | "production_traffic_coordinator_ids" | "videographer_ids";
const TEAM_ROLES: { key: TeamKey; label: string }[] = [
  { key: "creative_ids", label: "Creative" },
  { key: "content_creator_ids", label: "Content Creation" },
  { key: "production_traffic_coordinator_ids", label: "Production & Traffic Coordination" },
  { key: "videographer_ids", label: "Photography/Videography" },
];
const STATUS_PILL: Record<CreativeClientStatus, string> = {
  active: "bg-green-50 text-green-700 ring-green-200",
  paused: "bg-amber-50 text-amber-800 ring-amber-200",
  completed: "bg-slate-100 text-slate-600 ring-slate-200",
};

type Client = { id: string; name: string; logo_url: string | null; types: Set<CreativeType>; projects: number; status: CreativeClientStatus; team: Record<TeamKey, Set<string>> };
type TabKey = CreativeClientStatus | "requests";

const TABS: { key: TabKey; label: string }[] = [
  { key: "active", label: "Active" },
  { key: "paused", label: "Paused" },
  { key: "completed", label: "Completed" },
  { key: "requests", label: "Requests" },
];

function ClientLogo({ client }: { client: Client }) {
  if (client.logo_url) {
    return (
      <span className="relative flex h-9 w-9 shrink-0 overflow-hidden rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] bg-white">
        <Image src={client.logo_url} alt="" fill sizes="36px" className="object-cover" />
      </span>
    );
  }
  const initials = client.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
  return <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-olive text-xs font-bold text-white">{initials || "?"}</span>;
}

function CreativesList() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [clients, setClients] = useState<Client[]>([]);
  const [items, setItems] = useState<CreativeItem[]>([]);
  const [users, setUsers] = useState<Map<string, TeamUser>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  // ?tab=requests&request=<kind>:<id> (from a notification) opens that request.
  const [urlTab, setTab] = useUrlParam<TabKey>("tab", "active", TABS.map((t) => t.key));
  // ?request=<kind>:<id> (from a notification) opens the Requests tab with that request.
  const tab: TabKey = searchParams.get("request") ? "requests" : urlTab;
  const [types, setTypes] = useState<string[]>([]);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<CreativeItem | null>(null);
  const [opened, setOpened] = useState<CreativeItem | null>(null);
  // Requests open in the request window (status, approval, brief); the requestor edits an Open one in the form.
  const openRequest = (item: CreativeItem) => setOpened(item);

  useEffect(() => {
    let alive = true;
    async function load() {
      const [projectsRes, requestsRes, statusRes, usersRes] = await Promise.all([
        supabaseClient
          .from("projects")
          .select("id, status, project_type, project_types, is_archived, team, company:companies(id, name, logo_url)")
          .eq("is_archived", false),
        loadCreativeItems(),
        supabaseClient.from("creative_clients").select("company_id, status"),
        supabaseClient.from("users").select("id, full_name, avatar_url").eq("is_active", true),
      ]);
      const clientStatus = new Map(((statusRes.data ?? []) as { company_id: string; status: CreativeClientStatus | "removed" }[]).map((row) => [row.company_id, row.status]));
      if (!alive) return;
      if (projectsRes.error) setError(projectsRes.error.message);
      const map = new Map<string, Client>();
      ((projectsRes.data ?? []) as Record<string, unknown>[]).forEach((row) => {
        const types = projectTypeList(row as { project_types?: string[] | null; project_type?: string | null });
        const creativeTypes = creativeTypesForProject(types, normaliseProjectStatus(row.status as string | null));
        if (!creativeTypes.length) return;
        const company = (Array.isArray(row.company) ? row.company[0] : row.company) as { id: string; name: string; logo_url: string | null } | null;
        if (!company) return;
        // Clients whose Creatives calendar was deleted stay off the list.
        if (clientStatus.get(company.id) === "removed") return;
        const entry = map.get(company.id) ?? {
          ...company,
          types: new Set<CreativeType>(),
          projects: 0,
          status: (clientStatus.get(company.id) as CreativeClientStatus | undefined) ?? "active",
          team: { creative_ids: new Set<string>(), content_creator_ids: new Set<string>(), production_traffic_coordinator_ids: new Set<string>(), videographer_ids: new Set<string>() },
        };
        creativeTypes.forEach((type) => entry.types.add(type));
        // The client's creative team, from all of its projects.
        const team = (row.team ?? {}) as Partial<Record<TeamKey, string[]>>;
        TEAM_ROLES.forEach(({ key }) => (team[key] ?? []).forEach((id) => entry.team[key].add(id)));
        entry.projects += 1;
        map.set(company.id, entry);
      });
      setClients([...map.values()]);
      setUsers(new Map(((usersRes.data ?? []) as TeamUser[]).map((user) => [user.id, user])));
      setItems(requestsRes.items);
      const asked = searchParams.get("request");
      const match = asked ? requestsRes.items.find((item) => item.key === asked) : null;
      if (match && match.kind !== "social") openRequest(match);
      setLoading(false);
    }
    void load();
    return () => {
      alive = false;
    };
  }, []);

  async function updateClientStatus(companyId: string, next: CreativeClientStatus) {
    const previous = clients.find((client) => client.id === companyId)?.status;
    setClients((current) => current.map((client) => (client.id === companyId ? { ...client, status: next } : client)));
    const { error: saveError } = await supabaseClient
      .from("creative_clients")
      .upsert({ company_id: companyId, status: next, updated_at: new Date().toISOString() }, { onConflict: "company_id" });
    if (saveError) {
      setError(saveError.message);
      if (previous) setClients((current) => current.map((client) => (client.id === companyId ? { ...client, status: previous } : client)));
    }
  }

  const stats = useMemo(() => {
    const byClient: Record<string, { stages: Record<string, number>; next: string | null; overdue: number; earlier: number }> = {};
    const today = todayKey();
    const monthStart = `${today.slice(0, 7)}-01`;
    items.forEach((item) => {
      if (!item.companyId || DONE_STATUSES.includes(item.status)) return;
      const entry = (byClient[item.companyId] ??= { stages: {}, next: null, overdue: 0, earlier: 0 });
      // The pipeline counts work from this month onwards (next month's shoots are this month's work);
      // requests with no date always count; earlier months' unfinished pieces are flagged separately.
      if (!item.date || item.date >= monthStart) entry.stages[item.status] = (entry.stages[item.status] || 0) + 1;
      else if (item.date < monthStart && !item.isRequest) entry.earlier += 1;
      if (isCreativeOverdue(item)) entry.overdue += 1;
      // Next deadline: the earliest piece the creative team still has (not yet moved on to Copywriting),
      // including ones whose date has already passed.
      if (CREATIVE_WORK_STATUSES.includes(item.status) && item.date && (!entry.next || item.date < entry.next)) entry.next = item.date;
    });
    return byClient;
  }, [items]);

  const searched = useMemo(() => {
    const term = search.trim().toLowerCase();
    return clients.filter((client) => (!term || client.name.toLowerCase().includes(term)) && (!types.length || types.some((type) => client.types.has(type as CreativeType))));
  }, [clients, search, types]);

  const counts = useMemo(() => {
    const result = {} as Record<TabKey, number>;
    TABS.forEach(({ key }) => {
      result[key] = searched.filter((client) => client.status === key).length;
    });
    // Requests tab: open requests (all clients).
    result.requests = items.filter((item) => item.isRequest && !DONE_STATUSES.includes(item.status)).length;
    return result;
  }, [searched, items]);

  const visible = useMemo(
    () =>
      searched
        .filter((client) => client.status === tab)
        .sort((a, b) => (sortDirection === "asc" ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name))),
    [searched, tab, sortDirection],
  );

  const th = "whitespace-nowrap border-b border-slate-200 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-900";
  const td = "border-b border-slate-100 px-4 py-2.5";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-semibold text-slate-900">Creatives</h1>
          <span className="text-lg text-slate-400">{loading ? "" : searched.length}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAdding(true)}
            aria-label="Add request"
            title="Add request"
            className={`${PHONE_ICON_BUTTON} inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50`}
          >
            <ActionLabel icon="plus" label="+ Add request" />
          </button>
          <Link href="/creatives/calendar" aria-label="All clients calendar" title="All clients calendar" className={`${PHONE_ICON_BUTTON} inline-flex items-center gap-2 rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90`}>
            <svg className="hidden h-4 w-4 sm:block" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18" />
            </svg>
            <ActionLabel icon="calendar" label="All clients calendar" />
          </Link>
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 scrollbar-hide">
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`no-lift -mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${tab === key ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"}`}
          >
            {label} <span className="text-slate-400">{loading ? "" : counts[key]}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <FilterPopover
            label="All types"
            noun="type"
            options={CREATIVE_TYPES.map((type) => ({ value: type.value, label: type.label, dot: type.dot, count: clients.filter((client) => client.types.has(type.value)).length }))}
            selected={types}
            onChange={setTypes}
          />
          <p className="text-sm text-slate-500">{tab === "requests" ? "Every request the team has made, newest first." : "Clients with a Branding, Social Media, Performance Marketing, Website or App project."}</p>
        </div>
        <div className="relative">
          <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.35-4.35" />
          </svg>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={tab === "requests" ? "Search requests or clients" : "Search clients"}
            className="h-9 w-64 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-olive focus:outline-none"
          />
        </div>
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {tab === "requests" ? (
        <RequestsTable
          items={items}
          loading={loading}
          search={search}
          types={types}
          onOpen={(item) => {
            // Social requests live in the client's calendar; ad and branding requests open their form here.
            if (item.kind === "social") router.push(item.companyId ? `/creatives/${item.companyId}` : "/creatives");
            else openRequest(item);
          }}
        />
      ) : (
      <div className="cream-card-table-wrap overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="cream-card-table w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className={`${th} sticky left-0 z-10 min-w-[260px] border-r bg-white max-sm:w-[188px] max-sm:min-w-[188px] max-sm:max-w-[188px] max-sm:px-3`}>
                  <button type="button" className="no-lift uppercase tracking-wide" onClick={() => setSortDirection((direction) => (direction === "asc" ? "desc" : "asc"))}>
                    Client {sortDirection === "asc" ? "↑" : "↓"}
                  </button>
                </th>
                <th className={th}>Type</th>
                <th className={`${th} min-w-[320px]`}>In the pipeline</th>
                <th className={th}>Next deadline</th>
                <th className={th}>Team</th>
                <th className={th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 6 }).map((_, index) => (
                  <tr key={index}>
                    <td colSpan={6} className="border-b border-slate-100 px-4 py-3">
                      <div className="h-4 w-1/2 animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : visible.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-slate-500">
                    No clients here.
                  </td>
                </tr>
              ) : (
                visible.map((client) => {
                  const clientStats = stats[client.id];
                  const pipeline = CREATIVE_STATUSES.filter((status) => !DONE_STATUSES.includes(status.value) && (clientStats?.stages[status.value] || 0) > 0);
                  return (
                    <tr key={client.id} onClick={() => router.push(`/creatives/${client.id}`)} className="group cursor-pointer hover:bg-slate-50">
                      <td data-card="title" className="sticky left-0 z-10 border-b border-r border-slate-200 bg-white px-4 py-2.5 group-hover:bg-slate-50 max-sm:w-[188px] max-sm:min-w-[188px] max-sm:max-w-[188px] max-sm:px-3">
                        <div className="flex items-center gap-3">
                          <ClientLogo client={client} />
                          <Link
                            href={`/creatives/${client.id}`}
                            onClick={(event) => event.stopPropagation()}
                            className="no-lift block truncate font-medium text-slate-900 hover:text-brand-olive hover:underline max-sm:line-clamp-2 max-sm:whitespace-normal"
                          >
                            {client.name}
                          </Link>
                        </div>
                      </td>
                      <td data-label="Type" className={td}>
                        <div className="flex flex-wrap gap-x-3 gap-y-1">
                          {CREATIVE_TYPES.filter((type) => client.types.has(type.value)).map((type) => (
                            <span key={type.value} className="inline-flex items-center gap-1.5 whitespace-nowrap text-slate-700">
                              <span className={`inline-block h-2 w-2 rounded-full ${type.dot}`} />
                              {type.label}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td data-label="In the pipeline" data-card="wide" className={td}>
                        {pipeline.length === 0 && !clientStats?.overdue && !clientStats?.earlier ? (
                          <span className="text-slate-400">Nothing in progress</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {clientStats?.earlier ? (
                              <span className="whitespace-nowrap rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-200">Earlier months {clientStats.earlier}</span>
                            ) : null}
                            {clientStats?.overdue ? (
                              <span className="whitespace-nowrap rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-200">Overdue {clientStats.overdue}</span>
                            ) : null}
                            {pipeline.map((status) => (
                              <span key={status.value} className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${status.pill}`}>
                                {status.label} {clientStats!.stages[status.value]}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td data-label="Next deadline" className={`${td} whitespace-nowrap text-slate-700`}>
                        {clientStats?.next ? (
                          <span className={clientStats.next < todayKey() ? "font-medium text-rose-600" : ""}>
                            {formatCreativeDate(clientStats.next)}
                            {clientStats.next < todayKey() ? " · overdue" : ""}
                          </span>
                        ) : (
                          <span className="text-slate-400">None</span>
                        )}
                      </td>
                      <td data-label="Team" className={td}>
                        <TeamStack users={users} roles={TEAM_ROLES.map((role) => ({ label: role.label, ids: [...client.team[role.key]] }))} />
                      </td>
                      <td data-label="Status" className={td} onClick={(event) => event.stopPropagation()}>
                        <label className={`relative inline-flex cursor-pointer rounded-full px-2.5 py-1 text-xs font-semibold capitalize ring-1 ring-inset ${STATUS_PILL[client.status] ?? STATUS_PILL.active}`}>
                          {client.status}
                          <select
                            value={client.status}
                            onChange={(event) => void updateClientStatus(client.id, event.target.value as CreativeClientStatus)}
                            className="absolute inset-0 cursor-pointer opacity-0"
                            aria-label={`Status for ${client.name}`}
                          >
                            <option value="active">Active</option>
                            <option value="paused">Paused</option>
                            <option value="completed">Completed</option>
                          </select>
                        </label>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {opened && (
        <RequestModal
          item={opened}
          mode="request"
          onEdit={() => {
            setEditing(opened);
            setOpened(null);
          }}
          onClose={() => setOpened(null)}
          onSaved={() => {
            setOpened(null);
            void loadCreativeItems().then(({ items: loaded }) => setItems(loaded));
          }}
        />
      )}

      {editing && (
        <CreativeRequestDrawer
          request={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void loadCreativeItems().then(({ items: loaded }) => setItems(loaded));
          }}
        />
      )}

      {adding && (
        <CreativeRequestDrawer
          request={null}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            void loadCreativeItems().then(({ items: loaded }) => setItems(loaded));
          }}
        />
      )}
    </div>
  );
}

/** Stages where a piece is still with the creative team (before Copywriting). */
const CREATIVE_WORK_STATUSES = ["production", "creatives_approval", "creative_approval"];

export default function CreativesPage() {
  return (
    <Suspense fallback={null}>
      <CreativesList />
    </Suspense>
  );
}
