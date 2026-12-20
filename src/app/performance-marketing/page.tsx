"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import { normaliseProjectStatus, projectStatusPill } from "@/lib/projectStatus";

/**
 * Production > Performance Marketing: every project with paid media, in the Projects
 * table style. A row opens that project's Performance Marketing workspace
 * (/projects/[id]/performance-marketing: expenses, campaigns, leads, reports, exports).
 */

type Row = {
  id: string;
  name: string;
  status: string | null;
  project_type: string | null;
  project_types: string[] | null;
  company: { id: string; name: string | null; logo_url: string | null } | null;
};

type Totals = {
  currency: string | null;
  mixed: boolean;
  total: number;
  month: number;
  lastDate: string | null;
  leads: number;
  monthLeads: number;
};

type ViewKey = "active" | "completed" | "all";

const VIEWS: { key: ViewKey; label: string }[] = [
  { key: "active", label: "Active" },
  { key: "completed", label: "Completed" },
  { key: "all", label: "All" },
];

/** yyyy-mm-01 for the current month (module helper keeps render pure). */
function monthStart() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
}

function money(amount: number, currency: string | null) {
  return `${currency || "AED"} ${amount.toLocaleString("en-GB", { maximumFractionDigits: 0 })}`;
}

function formatDay(value: string | null) {
  if (!value) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function matchesView(row: Row, view: ViewKey) {
  const status = normaliseProjectStatus(row.status);
  if (view === "active") return status === "New" || status === "Ongoing" || status === null;
  if (view === "completed") return status === "Completed";
  return true;
}

function Logo({ company, name }: { company: Row["company"]; name: string }) {
  if (company?.logo_url) {
    return (
      <span className="relative flex h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white">
        <Image src={company.logo_url} alt={company.name ?? ""} fill sizes="36px" className="object-contain p-1" />
      </span>
    );
  }
  const initials = (company?.name || name)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
  return <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-olive-tint text-xs font-bold text-brand-brown">{initials || "?"}</span>;
}

export default function PerformanceMarketingPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [totals, setTotals] = useState<Record<string, Totals>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ViewKey>("active");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      const [projectsRes, expensesRes, leadsRes] = await Promise.all([
        supabaseClient
          .from("projects")
          .select("id, name, status, project_type, project_types, is_archived, company:companies(id, name, logo_url)")
          .eq("is_archived", false)
          .order("created_at", { ascending: false }),
        supabaseClient.from("marketing_expense_logs").select("project_id, spend_amount, currency, date_start"),
        supabaseClient.from("marketing_leads").select("project_id, created_at"),
      ]);
      if (!active) return;
      if (projectsRes.error) {
        setError(projectsRes.error.message);
        setLoading(false);
        return;
      }
      const since = monthStart();
      const byProject: Record<string, Totals> = {};
      const ensure = (id: string) => (byProject[id] ??= { currency: null, mixed: false, total: 0, month: 0, lastDate: null, leads: 0, monthLeads: 0 });
      (expensesRes.data ?? []).forEach((row) => {
        const entry = ensure(row.project_id as string);
        const amount = Number(row.spend_amount) || 0;
        const currency = (row.currency as string | null) || "AED";
        if (entry.currency && entry.currency !== currency) entry.mixed = true;
        entry.currency ??= currency;
        entry.total += amount;
        const start = row.date_start as string | null;
        if (start && start >= since) entry.month += amount;
        if (start && (!entry.lastDate || start > entry.lastDate)) entry.lastDate = start;
      });
      (leadsRes.data ?? []).forEach((row) => {
        const entry = ensure(row.project_id as string);
        entry.leads += 1;
        if (((row.created_at as string) || "") >= since) entry.monthLeads += 1;
      });
      const projects = (projectsRes.data ?? []).map((row) => ({
        ...row,
        company: Array.isArray(row.company) ? row.company[0] ?? null : row.company,
      })) as Row[];
      setTotals(byProject);
      setRows(projects.filter((project) => (project.project_types ?? [project.project_type]).includes("performance_marketing") || byProject[project.id]));
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => !term || [row.name, row.company?.name].filter(Boolean).join(" ").toLowerCase().includes(term));
  }, [rows, search]);

  const counts = useMemo(() => {
    const result = {} as Record<ViewKey, number>;
    VIEWS.forEach(({ key }) => (result[key] = filtered.filter((row) => matchesView(row, key)).length));
    return result;
  }, [filtered]);

  const visible = useMemo(
    () =>
      filtered
        .filter((row) => matchesView(row, view))
        .sort((a, b) => (totals[b.id]?.month ?? 0) - (totals[a.id]?.month ?? 0) || (totals[b.id]?.total ?? 0) - (totals[a.id]?.total ?? 0) || a.name.localeCompare(b.name)),
    [filtered, view, totals],
  );

  const th = "whitespace-nowrap border-b border-slate-200 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-900";
  const td = "whitespace-nowrap border-b border-slate-100 px-4 py-2.5 text-slate-700";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">Performance Marketing</h1>
        <span className="text-lg text-slate-400">{loading ? "" : counts.all}</span>
      </div>

      <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 scrollbar-hide">
        {VIEWS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setView(key)}
            className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${
              view === key ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {label} <span className="text-slate-400">{loading ? "" : counts[key]}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          Projects typed Performance Marketing, plus any project with ad spend or leads logged. Spend and leads &ldquo;this month&rdquo; start on the 1st.
        </p>
        <div className="relative">
          <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.35-4.35" />
          </svg>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search projects or companies"
            className="h-9 w-72 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-olive focus:outline-none"
          />
        </div>
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className={`${th} sticky left-0 z-10 min-w-[300px] border-r bg-white`}>Project</th>
                <th className={th}>Status</th>
                <th className={th}>Spend this month</th>
                <th className={th}>Leads this month</th>
                <th className={th}>Cost per lead</th>
                <th className={th}>Total spend</th>
                <th className={th}>Total leads</th>
                <th className={th}>Last spend logged</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 5 }).map((_, index) => (
                  <tr key={index}>
                    <td colSpan={8} className="border-b border-slate-100 px-4 py-3">
                      <div className="h-4 w-1/2 animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : visible.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-slate-500">
                    No performance marketing projects here.
                  </td>
                </tr>
              ) : (
                visible.map((row) => {
                  const total = totals[row.id];
                  const status = normaliseProjectStatus(row.status);
                  const cpl = total && total.leads > 0 && !total.mixed ? total.total / total.leads : null;
                  return (
                    <tr key={row.id} onClick={() => router.push(`/projects/${row.id}/performance-marketing`)} className="group cursor-pointer hover:bg-slate-50">
                      <td className="sticky left-0 z-10 border-b border-r border-slate-200 bg-white px-4 py-2.5 group-hover:bg-slate-50">
                        <div className="flex items-center gap-3">
                          <Logo company={row.company} name={row.name} />
                          <div className="min-w-0">
                            <Link
                              href={`/projects/${row.id}/performance-marketing`}
                              onClick={(event) => event.stopPropagation()}
                              className="block truncate font-medium text-slate-900 hover:underline"
                            >
                              {row.name}
                            </Link>
                            <span className="block truncate text-xs text-slate-500">{row.company?.name || "No company"}</span>
                          </div>
                        </div>
                      </td>
                      <td className="border-b border-slate-100 px-4 py-2.5">
                        <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${projectStatusPill(row.status)}`}>
                          {status ?? "No status"}
                        </span>
                      </td>
                      <td className={td}>{total?.month ? (total.mixed ? "Mixed currencies" : money(total.month, total.currency)) : <span className="text-slate-400">None</span>}</td>
                      <td className={td}>{total?.monthLeads ? total.monthLeads : <span className="text-slate-400">0</span>}</td>
                      <td className={td}>{cpl != null ? money(cpl, total!.currency) : <span className="text-slate-400">-</span>}</td>
                      <td className={td}>{total?.total ? (total.mixed ? "Mixed currencies" : money(total.total, total.currency)) : <span className="text-slate-400">None</span>}</td>
                      <td className={td}>{total?.leads ?? 0}</td>
                      <td className={td}>{formatDay(total?.lastDate ?? null) ?? <span className="text-slate-400">Never</span>}</td>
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
