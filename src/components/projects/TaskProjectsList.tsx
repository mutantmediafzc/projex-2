"use client";

import { useUrlParam } from "@/lib/useUrlParam";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { supabaseClient } from "@/lib/supabaseClient";
import { PROJECT_TYPES, projectTypeList } from "@/lib/projectTypes";
import { normaliseProjectStatus, projectStatusPill } from "@/lib/projectStatus";
import TeamStack, { type TeamUser } from "@/components/TeamStack";

type Row = {
  id: string;
  name: string;
  status: string | null;
  type: string | null;
  calendarName: string | null;
  company: { id: string; name: string; logo_url: string | null } | null;
  team: Record<string, string[]>;
};

type TabKey = "active" | "completed" | "cancelled";

const TABS: { key: TabKey; label: string }[] = [
  { key: "active", label: "Active" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
];

function tabFor(status: string | null): TabKey {
  const value = normaliseProjectStatus(status);
  if (value === "Completed") return "completed";
  if (value === "Cancelled") return "cancelled";
  return "active";
}

function Logo({ row }: { row: Row }) {
  if (row.company?.logo_url) {
    return (
      <span className="relative flex h-9 w-9 shrink-0 overflow-hidden rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] bg-white">
        <Image
          src={row.company.logo_url}
          alt=""
          fill
          sizes="36px"
          className="object-cover"
        />
      </span>
    );
  }
  const initials = (row.company?.name || row.name)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-olive text-xs font-bold text-white">
      {initials || "?"}
    </span>
  );
}

type Props = {
  /** Project types to list. */
  types: string[];
  /** Where a project row goes (its task list). */
  hrefFor: (projectId: string) => string;
  /** Show the calendar name (default: company name) as the title, with the
   *  project name under it. Web & App Development. */
  calendarTitle?: boolean;
  /** Project team roles to show as photos in a Team column before Status (keys of the project's team). */
  teamRoles?: { key: string; label: string }[];
};

/** Projects of the given types with task counts and progress; a row opens the project's task list. */
export default function TaskProjectsList({ types, hrefFor, calendarTitle = false, teamRoles }: Props) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [users, setUsers] = useState<Map<string, TeamUser>>(new Map());
  const [counts, setCounts] = useState<
    Record<string, { open: number; done: number; overdue: number }>
  >({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useUrlParam<TabKey>("tab", "active", TABS.map((t) => t.key));
  const [search, setSearch] = useState("");

  useEffect(() => {
    let alive = true;
    async function load() {
      const [projectsRes, tasksRes, usersRes] = await Promise.all([
        supabaseClient
          .from("projects")
          .select(
            "id, name, calendar_name, status, project_type, project_types, is_archived, team, company:companies(id, name, logo_url)",
          )
          .eq("is_archived", false)
          .order("name"),
        supabaseClient
          .from("tasks")
          .select("project_id, status, activity_date")
          .not("project_id", "is", null)
          .in("source", ["operations", "admin"]),
        teamRoles?.length ? supabaseClient.from("users").select("id, full_name, avatar_url").eq("is_active", true) : Promise.resolve({ data: [] as TeamUser[] }),
      ]);
      if (!alive) return;
      if (projectsRes.error) setError(projectsRes.error.message);
      setUsers(new Map(((usersRes.data ?? []) as TeamUser[]).map((user) => [user.id, user])));
      const list: Row[] = [];
      ((projectsRes.data ?? []) as Record<string, unknown>[]).forEach((row) => {
        const own = projectTypeList(
          row as {
            project_types?: string[] | null;
            project_type?: string | null;
          },
        );
        const type = own.find((value) => types.includes(value));
        if (!type) return;
        list.push({
          id: row.id as string,
          name: row.name as string,
          calendarName: (row.calendar_name as string | null) ?? null,
          status: (row.status as string | null) ?? null,
          type,
          team: ((row.team ?? {}) as Record<string, string[]>) || {},
          company:
            ((Array.isArray(row.company)
              ? row.company[0]
              : row.company) as Row["company"]) ?? null,
        });
      });
      const today = new Date().toISOString().slice(0, 10);
      const map: Record<
        string,
        { open: number; done: number; overdue: number }
      > = {};
      (
        (tasksRes.data ?? []) as {
          project_id: string;
          status: string;
          activity_date: string | null;
        }[]
      ).forEach((task) => {
        const entry = (map[task.project_id] ??= {
          open: 0,
          done: 0,
          overdue: 0,
        });
        if (task.status === "completed") entry.done += 1;
        else {
          entry.open += 1;
          if (task.activity_date && task.activity_date.slice(0, 10) < today)
            entry.overdue += 1;
        }
      });
      setRows(list);
      setCounts(map);
      setLoading(false);
    }
    void load();
    return () => {
      alive = false;
    };
  }, [types]);

  const searched = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter(
      (row) =>
        !term ||
        row.name.toLowerCase().includes(term) ||
        (row.company?.name ?? "").toLowerCase().includes(term),
    );
  }, [rows, search]);

  const tabCounts = useMemo(() => {
    const result: Record<TabKey, number> = {
      active: 0,
      completed: 0,
      cancelled: 0,
    };
    searched.forEach((row) => {
      result[tabFor(row.status)] += 1;
    });
    return result;
  }, [searched]);

  const visible = searched.filter((row) => tabFor(row.status) === tab);

  const th =
    "whitespace-nowrap border-b border-slate-200 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-900";
  const td = "border-b border-slate-100 px-4 py-2.5";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200">
        <div className="flex gap-1 overflow-x-auto overflow-y-hidden scrollbar-hide">
          {TABS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${tab === key ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"}`}
            >
              {label}{" "}
              <span className="text-slate-400">
                {loading ? "" : tabCounts[key]}
              </span>
            </button>
          ))}
        </div>
        <div className="relative mb-2">
          <svg
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
          >
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.35-4.35" />
          </svg>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search clients or projects"
            className="h-9 w-64 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-olive focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      )}

      <div className="cream-card-table-wrap overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="cream-card-table w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className={`${th} min-w-[300px] max-sm:w-[220px] max-sm:min-w-[220px] max-sm:max-w-[220px]`}>Project</th>
                <th className={th}>Type</th>
                {teamRoles?.length ? <th className={th}>Team</th> : null}
                <th className={th}>Status</th>
                <th className={th}>Tasks</th>
                <th className={th}>Progress</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 6 }).map((_, index) => (
                  <tr key={index}>
                    <td
                      colSpan={teamRoles?.length ? 6 : 5}
                      className="border-b border-slate-100 px-4 py-3"
                    >
                      <div className="h-4 w-1/2 animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : visible.length === 0 ? (
                <tr>
                  <td
                    colSpan={teamRoles?.length ? 6 : 5}
                    className="px-4 py-12 text-center text-sm text-slate-500"
                  >
                    No projects here.
                  </td>
                </tr>
              ) : (
                visible.map((row) => {
                  const meta = PROJECT_TYPES.find(
                    (type) => type.value === row.type,
                  );
                  const count = counts[row.id];
                  const total = (count?.open ?? 0) + (count?.done ?? 0);
                  const progress = total
                    ? Math.round(((count?.done ?? 0) / total) * 100)
                    : null;
                  const status = normaliseProjectStatus(row.status);
                  return (
                    <tr
                      key={row.id}
                      onClick={() => router.push(hrefFor(row.id))}
                      className="group cursor-pointer hover:bg-slate-50"
                    >
                      <td data-card="title" className={`${td} max-sm:w-[220px] max-sm:min-w-[220px] max-sm:max-w-[220px]`}>
                        <div className="flex items-center gap-3">
                          <Logo row={row} />
                          <div className="min-w-0">
                            <Link
                              href={hrefFor(row.id)}
                              onClick={(event) => event.stopPropagation()}
                              className="block truncate font-medium text-slate-900 hover:text-brand-olive hover:underline max-sm:line-clamp-2 max-sm:whitespace-normal"
                            >
                              {calendarTitle ? row.calendarName?.trim() || row.company?.name || row.name : row.name}
                            </Link>
                            <span className="block truncate text-xs text-slate-500">
                              {calendarTitle ? row.name : (row.company?.name ?? "No client")}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td data-label="Type" className={`${td} whitespace-nowrap`}>
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-brand-cream px-2 py-1 text-xs font-medium text-brand-brown">
                          <span
                            className={`h-2 w-2 rounded-full ${meta?.dot ?? "bg-slate-400"}`}
                          />
                          {meta?.label ?? row.type}
                        </span>
                      </td>
                      {teamRoles?.length ? (
                        <td data-label="Team" className={td}>
                          <TeamStack users={users} roles={teamRoles.map((role) => ({ label: role.label, ids: row.team[role.key] }))} />
                        </td>
                      ) : null}
                      <td data-label="Status" className={td}>
                        <span
                          className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${projectStatusPill(row.status)}`}
                        >
                          {status ?? "No status"}
                        </span>
                      </td>
                      <td data-label="Tasks" className={`${td} whitespace-nowrap text-slate-700`}>
                        {total ? (
                          <>
                            {count?.open ?? 0} open
                            {count?.overdue ? (
                              <span className="font-semibold text-rose-600">
                                {" "}
                                · {count.overdue} overdue
                              </span>
                            ) : null}
                          </>
                        ) : (
                          <span className="text-slate-400">No tasks</span>
                        )}
                      </td>
                      <td data-label="Progress" data-card="wide" className={`${td} whitespace-nowrap`}>
                        {progress == null ? (
                          <span className="text-slate-400">No tasks</span>
                        ) : (
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-brand-olive"
                                style={{ width: `${progress}%` }}
                              />
                            </div>
                            <span className="text-xs text-slate-700">
                              {progress}%
                            </span>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
