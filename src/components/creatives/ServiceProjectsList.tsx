"use client";

import { useUrlParam } from "@/lib/useUrlParam";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { supabaseClient } from "@/lib/supabaseClient";
import { projectTypeList } from "@/lib/projectTypes";
import { normaliseProjectStatus, projectStatusPill } from "@/lib/projectStatus";
import { DONE_STATUSES, formatCreativeDate, todayKey, type CreativeStatus } from "@/lib/creatives";

type Props = {
  /** Project type to list: brand_development (Branding) or performance_marketing. */
  projectType: "brand_development" | "performance_marketing";
  /** Where that service's requests are stored. */
  requestTable: "branding_requests" | "ad_creatives";
  /** "branding requests" / "ad creatives" */
  requestNoun: string;
  /** Where a row goes (defaults to the project page). */
  rowHref?: (projectId: string) => string;
  /** Text of the row's link. */
  openLabel?: string;
  /** Show each project's campaign names (Performance Marketing) instead of the project name. */
  showCampaigns?: boolean;
};

type Row = {
  id: string;
  name: string;
  status: string | null;
  dueDate: string | null;
  calendarName: string | null;
  company: { id: string; name: string; logo_url: string | null } | null;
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

function ClientLogo({ company }: { company: Row["company"] }) {
  if (company?.logo_url) {
    return (
      <span className="relative flex h-9 w-9 shrink-0 overflow-hidden rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] bg-white">
        <Image src={company.logo_url} alt="" fill sizes="36px" className="object-cover" />
      </span>
    );
  }
  const initials = (company?.name ?? "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
  return <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-olive text-xs font-bold text-white">{initials || "?"}</span>;
}

/** Every client project of one service type, with its open requests; clicking a row opens the project page. */
export default function ServiceProjectsList({ projectType, requestTable, requestNoun, rowHref = (id) => `/projects/${id}`, openLabel = "Open project", showCampaigns = false }: Props) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [requests, setRequests] = useState<{ project_id: string; status: CreativeStatus; final_due: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useUrlParam<TabKey>("tab", "active", TABS.map((t) => t.key));
  const [search, setSearch] = useState("");
  const [campaigns, setCampaigns] = useState<Record<string, { name: string; active: boolean }[]>>({});

  useEffect(() => {
    let alive = true;
    async function load() {
      const [projectsRes, requestsRes, campaignsRes] = await Promise.all([
        supabaseClient.from("projects").select("id, name, calendar_name, status, due_date, project_type, project_types, is_archived, company:companies(id, name, logo_url)").eq("is_archived", false),
        supabaseClient.from(requestTable).select("project_id, status, final_due"),
        showCampaigns
          ? supabaseClient.from("marketing_campaigns").select("project_id, name, is_active, start_date").order("start_date", { ascending: false, nullsFirst: false })
          : Promise.resolve({ data: [] as { project_id: string; name: string; is_active: boolean }[] }),
      ]);
      if (!alive) return;
      if (projectsRes.error) setError(projectsRes.error.message);
      const list: Row[] = [];
      ((projectsRes.data ?? []) as Record<string, unknown>[]).forEach((row) => {
        if (!projectTypeList(row as { project_types?: string[] | null; project_type?: string | null }).includes(projectType)) return;
        list.push({
          id: row.id as string,
          name: row.name as string,
          calendarName: (row.calendar_name as string | null) ?? null,
          status: (row.status as string | null) ?? null,
          dueDate: (row.due_date as string | null) ?? null,
          company: ((Array.isArray(row.company) ? row.company[0] : row.company) as Row["company"]) ?? null,
        });
      });
      const byProject: Record<string, { name: string; active: boolean }[]> = {};
      ((campaignsRes.data ?? []) as { project_id: string; name: string; is_active: boolean }[]).forEach((campaign) => {
        (byProject[campaign.project_id] ??= []).push({ name: campaign.name, active: campaign.is_active });
      });
      // Running campaigns first.
      Object.values(byProject).forEach((items) => items.sort((a, b) => Number(b.active) - Number(a.active)));
      setCampaigns(byProject);
      setRows(list);
      setRequests((requestsRes.data ?? []) as { project_id: string; status: CreativeStatus; final_due: string }[]);
      setLoading(false);
    }
    void load();
    return () => {
      alive = false;
    };
  }, [projectType, requestTable, showCampaigns]);

  const stats = useMemo(() => {
    const today = todayKey();
    const byProject: Record<string, { open: number; overdue: number; next: string | null }> = {};
    requests.forEach((request) => {
      if (DONE_STATUSES.includes(request.status)) return;
      const entry = (byProject[request.project_id] ??= { open: 0, overdue: 0, next: null });
      entry.open += 1;
      if (request.final_due < today) entry.overdue += 1;
      else if (!entry.next || request.final_due < entry.next) entry.next = request.final_due;
    });
    return byProject;
  }, [requests]);

  const searched = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter(
      (row) =>
        !term ||
        row.name.toLowerCase().includes(term) ||
        (row.company?.name ?? "").toLowerCase().includes(term) ||
        (row.calendarName ?? "").toLowerCase().includes(term) ||
        (campaigns[row.id] ?? []).some((campaign) => campaign.name.toLowerCase().includes(term)),
    );
  }, [rows, search, campaigns]);

  const counts = useMemo(() => {
    const result: Record<TabKey, number> = { active: 0, completed: 0, cancelled: 0 };
    searched.forEach((row) => {
      result[tabFor(row.status)] += 1;
    });
    return result;
  }, [searched]);

  const visible = useMemo(
    () =>
      searched
        .filter((row) => tabFor(row.status) === tab)
        .sort((a, b) => (a.company?.name ?? "").localeCompare(b.company?.name ?? "") || a.name.localeCompare(b.name)),
    [searched, tab],
  );

  const th = "whitespace-nowrap border-b border-slate-200 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-900";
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
              {label} <span className="text-slate-400">{loading ? "" : counts[key]}</span>
            </button>
          ))}
        </div>
        <div className="relative mb-2">
          <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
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

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {/* Phones: one card per client instead of the table. */}
      <div className="cream-card-table-wrap overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="cream-card-table w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className={`${th} min-w-[240px]`}>Client</th>
                <th className={`${th} min-w-[220px]`}>{showCampaigns ? "Campaigns" : "Project"}</th>
                <th className={th}>Status</th>
                <th className={th}>Open {requestNoun}</th>
                <th className={th}>Next deadline</th>
                <th className={th}>
                  <span className="sr-only">Open</span>
                </th>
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
                    No projects here.
                  </td>
                </tr>
              ) : (
                visible.map((row) => {
                  const rowStats = stats[row.id];
                  const status = normaliseProjectStatus(row.status);
                  return (
                    <tr key={row.id} onClick={() => router.push(rowHref(row.id))} className="group cursor-pointer hover:bg-slate-50">
                      <td data-card="title" className={td}>
                        <div className="flex items-center gap-3">
                          <ClientLogo company={row.company} />
                          <span className="truncate font-medium text-slate-900">{row.calendarName?.trim() || row.company?.name || "No client"}</span>
                        </div>
                      </td>
                      <td data-card="wide" data-label={showCampaigns ? "Campaigns" : "Project"} className={td}>
                        {showCampaigns ? (
                          (campaigns[row.id] ?? []).length ? (
                            <div className="flex flex-wrap gap-1.5">
                              {(campaigns[row.id] ?? []).map((campaign, index) => (
                                <span
                                  key={`${campaign.name}-${index}`}
                                  className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ${campaign.active ? "bg-brand-cream text-brand-brown" : "bg-slate-100 text-slate-500"}`}
                                  title={campaign.active ? "Running" : "Ended"}
                                >
                                  <span className={`h-1.5 w-1.5 rounded-full ${campaign.active ? "bg-emerald-500" : "bg-slate-400"}`} />
                                  {campaign.name}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-400">No campaigns yet</span>
                          )
                        ) : (
                          <Link href={rowHref(row.id)} onClick={(event) => event.stopPropagation()} className="font-medium text-slate-900 hover:text-brand-olive hover:underline">
                            {row.name}
                          </Link>
                        )}
                      </td>
                      <td data-label="Status" className={td}>
                        {status ? (
                          <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${projectStatusPill(row.status)}`}>{status}</span>
                        ) : (
                          <span className="text-slate-400">Not set</span>
                        )}
                      </td>
                      <td data-label={`Open ${requestNoun}`} className={`${td} whitespace-nowrap`}>
                        {rowStats?.open ? (
                          <span className="text-slate-700">
                            {rowStats.open}
                            {rowStats.overdue ? <span className="ml-2 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-200">Overdue {rowStats.overdue}</span> : null}
                          </span>
                        ) : (
                          <span className="text-slate-400">None</span>
                        )}
                      </td>
                      <td data-label="Next deadline" className={`${td} whitespace-nowrap text-slate-700`}>{rowStats?.next ? formatCreativeDate(rowStats.next) : <span className="text-slate-400">None</span>}</td>
                      <td data-card="hide" className={`${td} whitespace-nowrap text-right`}>
                        <span className="text-sm font-semibold text-brand-olive group-hover:underline">{openLabel} →</span>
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
