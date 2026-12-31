"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { supabaseClient } from "@/lib/supabaseClient";
import { PROJECT_TYPES, projectTypeList } from "@/lib/projectTypes";
import { normaliseProjectStatus, projectStatusPill } from "@/lib/projectStatus";
import { teamGroupsFor, type ProjectTeam } from "@/lib/projectTeam";

type Row = {
  id: string;
  name: string;
  status: string | null;
  types: string[];
  team: ProjectTeam;
  company: { id: string; name: string; logo_url: string | null } | null;
};

type UserRow = { id: string; full_name: string | null; avatar_url: string | null };

function Logo({ row }: { row: Row }) {
  if (row.company?.logo_url) {
    return (
      <span className="relative flex h-9 w-9 shrink-0 overflow-hidden rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] bg-white">
        <Image src={row.company.logo_url} alt="" fill sizes="36px" className="object-cover" />
      </span>
    );
  }
  const initials = (row.company?.name || row.name)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
  return <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-olive text-xs font-bold text-white">{initials || "?"}</span>;
}

/** Production > Team Management: every active project; a row opens that project's team. */
export default function TeamManagementPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [users, setUsers] = useState<Record<string, UserRow>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [onlyGaps, setOnlyGaps] = useState(false);

  useEffect(() => {
    let alive = true;
    async function load() {
      const [projectsRes, usersRes] = await Promise.all([
        supabaseClient
          .from("projects")
          .select("id, name, status, project_type, project_types, team, is_archived, company:companies(id, name, logo_url)")
          .eq("is_archived", false)
          .order("name"),
        supabaseClient.from("users").select("id, full_name, avatar_url").eq("is_active", true),
      ]);
      if (!alive) return;
      if (projectsRes.error) setError(projectsRes.error.message);
      setRows(
        ((projectsRes.data ?? []) as Record<string, unknown>[])
          .filter((row) => {
            const status = normaliseProjectStatus(row.status as string | null);
            return status === "New" || status === "Ongoing" || status === null;
          })
          .map((row) => ({
            id: row.id as string,
            name: row.name as string,
            status: (row.status as string | null) ?? null,
            types: projectTypeList(row as { project_types?: string[] | null; project_type?: string | null }),
            team: ((row.team as ProjectTeam | null) ?? {}) as ProjectTeam,
            company: ((Array.isArray(row.company) ? row.company[0] : row.company) as Row["company"]) ?? null,
          })),
      );
      const map: Record<string, UserRow> = {};
      ((usersRes.data ?? []) as UserRow[]).forEach((user) => {
        map[user.id] = user;
      });
      setUsers(map);
      setLoading(false);
    }
    void load();
    return () => {
      alive = false;
    };
  }, []);

  const withStats = useMemo(
    () =>
      rows.map((row) => {
        const keys = teamGroupsFor(row.types).flatMap((group) => group.keys);
        const filled = keys.filter((key) => row.team[key]?.length).length;
        const people = [...new Set(keys.flatMap((key) => row.team[key] ?? []))];
        return { ...row, roles: keys.length, filled, people };
      }),
    [rows],
  );

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return withStats.filter(
      (row) =>
        (!term || row.name.toLowerCase().includes(term) || (row.company?.name ?? "").toLowerCase().includes(term)) &&
        (!typeFilter || row.types.includes(typeFilter)) &&
        (!onlyGaps || row.filled < row.roles),
    );
  }, [withStats, search, typeFilter, onlyGaps]);

  const th = "whitespace-nowrap border-b border-slate-200 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-900";
  const td = "border-b border-slate-100 px-4 py-2.5";

  return (
    <div className="space-y-4">
      <div className="flex items-baseline gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">Team Management</h1>
        <span className="text-lg text-slate-400">{loading ? "" : visible.length}</span>
      </div>
      <p className="text-sm text-slate-500">Active projects. Open one to set its team; only the roles for the project&apos;s types are shown.</p>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
            aria-label="Project type"
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
          >
            <option value="">All project types</option>
            {PROJECT_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={onlyGaps} onChange={(event) => setOnlyGaps(event.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-brand-olive" />
            Only projects with empty roles
          </label>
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
            placeholder="Search projects or clients"
            className="h-9 w-64 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-olive focus:outline-none"
          />
        </div>
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className={`${th} min-w-[280px] max-sm:w-[220px] max-sm:min-w-[220px] max-sm:max-w-[220px]`}>Project</th>
                <th className={th}>Type</th>
                <th className={th}>Status</th>
                <th className={th}>Roles filled</th>
                <th className={th}>Team</th>
                <th className={th}>
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 8 }).map((_, index) => (
                  <tr key={index}>
                    <td colSpan={6} className="border-b border-slate-100 px-4 py-3">
                      <div className="h-4 w-1/2 animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : visible.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-slate-500">
                    No projects here.
                  </td>
                </tr>
              ) : (
                visible.map((row) => {
                  const status = normaliseProjectStatus(row.status);
                  return (
                    <tr key={row.id} onClick={() => router.push(`/team-management/${row.id}`)} className="group cursor-pointer hover:bg-slate-50">
                      <td className={`${td} max-sm:w-[220px] max-sm:min-w-[220px] max-sm:max-w-[220px]`}>
                        <div className="flex items-center gap-3">
                          <Logo row={row} />
                          <div className="min-w-0">
                            <Link
                              href={`/team-management/${row.id}`}
                              onClick={(event) => event.stopPropagation()}
                              className="block truncate font-medium text-slate-900 hover:text-brand-olive hover:underline max-sm:line-clamp-2 max-sm:whitespace-normal"
                            >
                              {row.name}
                            </Link>
                            <span className="block truncate text-xs text-slate-500">{row.company?.name ?? "No client"}</span>
                          </div>
                        </div>
                      </td>
                      <td className={td}>
                        <div className="flex flex-wrap gap-1">
                          {row.types.length ? (
                            row.types.map((value) => {
                              const meta = PROJECT_TYPES.find((type) => type.value === value);
                              return (
                                <span key={value} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-brand-cream px-2 py-1 text-xs font-medium text-brand-brown">
                                  <span className={`h-2 w-2 rounded-full ${meta?.dot ?? "bg-slate-400"}`} />
                                  {meta?.label ?? value}
                                </span>
                              );
                            })
                          ) : (
                            <span className="text-slate-400">Not set</span>
                          )}
                        </div>
                      </td>
                      <td className={td}>
                        <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${projectStatusPill(row.status)}`}>{status ?? "No status"}</span>
                      </td>
                      <td className={`${td} whitespace-nowrap`}>
                        <span className={row.filled < row.roles ? "font-semibold text-amber-700" : "text-slate-700"}>
                          {row.filled} of {row.roles}
                        </span>
                      </td>
                      <td className={td}>
                        {row.people.length ? (
                          <div className="flex -space-x-2">
                            {row.people.slice(0, 6).map((id) => {
                              const user = users[id];
                              const name = user?.full_name ?? "Unknown";
                              return (
                                <span
                                  key={id}
                                  title={name}
                                  className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-brand-olive text-[10px] font-semibold text-white ring-2 ring-white"
                                >
                                  {user?.avatar_url ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={user.avatar_url} alt="" className="h-full w-full object-cover" />
                                  ) : (
                                    name
                                      .split(" ")
                                      .map((part) => part[0])
                                      .slice(0, 2)
                                      .join("")
                                      .toUpperCase()
                                  )}
                                </span>
                              );
                            })}
                            {row.people.length > 6 && (
                              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-200 text-[10px] font-semibold text-slate-700 ring-2 ring-white">
                                +{row.people.length - 6}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">No one yet</span>
                        )}
                      </td>
                      <td className={`${td} whitespace-nowrap text-right`}>
                        <span className="text-sm font-semibold text-brand-olive group-hover:underline">Open team →</span>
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
