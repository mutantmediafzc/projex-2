"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import CampaignDrawer, { normaliseCampaign } from "@/components/performance/CampaignDrawer";
import {
  CAMPAIGN_SELECT,
  OBJECTIVES,
  campaignStatus,
  formatRange,
  money,
  objectiveMeta,
  platformMeta,
  STATUS_PILL,
  totalBudget,
  type AdCampaign,
  type CampaignStatus,
} from "@/lib/campaigns";

/**
 * Production > Performance Marketing: every ad campaign, with its date range, project,
 * objective and the budget split across platforms. A row opens the campaign.
 */

type ViewKey = "live" | "upcoming" | "ended" | "paused" | "all";

const VIEWS: { key: ViewKey; label: string; match: (status: CampaignStatus) => boolean }[] = [
  { key: "live", label: "Live", match: (status) => status === "Live" },
  { key: "upcoming", label: "Upcoming", match: (status) => status === "Upcoming" || status === "No dates" },
  { key: "ended", label: "Ended", match: (status) => status === "Ended" },
  { key: "paused", label: "Paused", match: (status) => status === "Paused" },
  { key: "all", label: "All", match: () => true },
];

function Logo({ company, name }: { company: { name: string; logo_url: string | null } | null | undefined; name: string }) {
  if (company?.logo_url) {
    return (
      <span className="relative flex h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white">
        <Image src={company.logo_url} alt={company.name} fill sizes="36px" className="object-contain p-1" />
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
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ViewKey>("live");
  const [search, setSearch] = useState("");
  const [objectiveFilter, setObjectiveFilter] = useState("");
  const [projectFilter, setProjectFilter] = useState<string | null>(() =>
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("project"),
  );
  const [open, setOpen] = useState<AdCampaign | "new" | null>(null);

  useEffect(() => {
    let alive = true;
    supabaseClient
      .from("marketing_campaigns")
      .select(CAMPAIGN_SELECT)
      .order("start_date", { ascending: false, nullsFirst: true })
      .then(({ data, error: loadError }) => {
        if (!alive) return;
        if (loadError) setError(loadError.message);
        const rows = ((data ?? []) as Record<string, unknown>[]).map(normaliseCampaign);
        setCampaigns(rows);
        setLoading(false);
        // ?open=<id> opens that campaign.
        const openId = new URLSearchParams(window.location.search).get("open");
        const target = openId ? rows.find((row) => row.id === openId) : null;
        if (target) setOpen(target);
        // With nothing live, start on the view that has campaigns.
        if (!rows.some((row) => campaignStatus(row) === "Live") && rows.length) setView("all");
      });
    return () => {
      alive = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return campaigns.filter((campaign) => {
      if (projectFilter && campaign.project_id !== projectFilter) return false;
      if (objectiveFilter && campaign.objective !== objectiveFilter) return false;
      if (!term) return true;
      return [campaign.name, campaign.project?.name, campaign.project?.company?.name].filter(Boolean).join(" ").toLowerCase().includes(term);
    });
  }, [campaigns, search, objectiveFilter, projectFilter]);

  const counts = useMemo(() => {
    const result = {} as Record<ViewKey, number>;
    VIEWS.forEach(({ key, match }) => (result[key] = filtered.filter((campaign) => match(campaignStatus(campaign))).length));
    return result;
  }, [filtered]);

  const visible = useMemo(() => {
    const match = VIEWS.find((item) => item.key === view)!.match;
    return filtered.filter((campaign) => match(campaignStatus(campaign)));
  }, [filtered, view]);

  const liveBudget = filtered.filter((campaign) => campaignStatus(campaign) === "Live").reduce((sum, campaign) => sum + totalBudget(campaign), 0);
  const filterProject = projectFilter ? campaigns.find((campaign) => campaign.project_id === projectFilter)?.project : null;

  function upsert(saved: AdCampaign) {
    setCampaigns((current) => (current.some((item) => item.id === saved.id) ? current.map((item) => (item.id === saved.id ? saved : item)) : [saved, ...current]));
    setOpen(null);
  }

  const th = "whitespace-nowrap border-b border-slate-200 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-900";
  const td = "border-b border-slate-100 px-4 py-3 text-slate-700";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-semibold text-slate-900">Performance Marketing</h1>
          <span className="text-lg text-slate-400">{loading ? "" : filtered.length}</span>
        </div>
        <button type="button" onClick={() => setOpen("new")} className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90">
          New campaign
        </button>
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
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={objectiveFilter}
            onChange={(event) => setObjectiveFilter(event.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
            aria-label="Objective"
          >
            <option value="">All objectives</option>
            {OBJECTIVES.map((objective) => (
              <option key={objective.key} value={objective.key}>
                {objective.label}
              </option>
            ))}
          </select>
          {projectFilter && (
            <button
              type="button"
              onClick={() => {
                setProjectFilter(null);
                window.history.replaceState(null, "", "/performance-marketing");
              }}
              className="inline-flex h-9 items-center gap-2 rounded-full bg-brand-olive-tint px-3 text-sm font-medium text-brand-brown"
            >
              {filterProject?.name ?? "One project"}
              <span aria-hidden>×</span>
              <span className="sr-only">Show all projects</span>
            </button>
          )}
          {!loading && liveBudget > 0 && <span className="text-sm text-slate-500">{money(liveBudget)} budget live now</span>}
        </div>
        <div className="relative">
          <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search campaigns, projects or companies"
            className="h-9 w-80 max-w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-olive focus:outline-none"
          />
        </div>
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className={`${th} sticky left-0 z-10 min-w-[280px] border-r bg-white`}>Campaign</th>
                <th className={th}>Status</th>
                <th className={th}>Date range</th>
                <th className={th}>Objective</th>
                <th className={`${th} min-w-[260px]`}>Platforms and budget</th>
                <th className={`${th} text-right`}>Total budget</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 4 }).map((_, index) => (
                  <tr key={index}>
                    <td colSpan={6} className="border-b border-slate-100 px-4 py-3">
                      <div className="h-4 w-1/2 animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : visible.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-14 text-center text-sm text-slate-500">
                    {campaigns.length === 0 ? (
                      <>
                        No campaigns yet.{" "}
                        <button type="button" onClick={() => setOpen("new")} className="font-semibold text-brand-olive hover:underline">
                          Add the first one
                        </button>
                      </>
                    ) : (
                      "No campaigns here."
                    )}
                  </td>
                </tr>
              ) : (
                visible.map((campaign) => {
                  const status = campaignStatus(campaign);
                  const objective = objectiveMeta(campaign.objective);
                  const total = totalBudget(campaign);
                  return (
                    <tr key={campaign.id} onClick={() => setOpen(campaign)} className="group cursor-pointer hover:bg-slate-50">
                      <td className="sticky left-0 z-10 border-b border-r border-slate-200 bg-white px-4 py-3 group-hover:bg-slate-50">
                        <div className="flex items-center gap-3">
                          <Logo company={campaign.project?.company} name={campaign.project?.name || campaign.name} />
                          <div className="min-w-0">
                            <span className="block truncate font-medium text-slate-900">{campaign.name}</span>
                            {campaign.project && (
                              <Link
                                href={`/projects/${campaign.project.id}`}
                                onClick={(event) => event.stopPropagation()}
                                className="block truncate text-xs text-slate-500 hover:text-brand-olive hover:underline"
                              >
                                {campaign.project.name}
                              </Link>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className={td}>
                        <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${STATUS_PILL[status]}`}>{status}</span>
                      </td>
                      <td className={`${td} whitespace-nowrap`}>{formatRange(campaign.start_date, campaign.end_date)}</td>
                      <td className={td}>
                        {objective ? (
                          <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${objective.chip}`}>{objective.label}</span>
                        ) : (
                          <span className="text-slate-400">Not set</span>
                        )}
                      </td>
                      <td className={td}>
                        {campaign.platform_budgets.length ? (
                          <div className="space-y-1.5">
                            {total > 0 && (
                              <div className="flex h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                                {campaign.platform_budgets.map((item) => (
                                  <span key={item.platform} style={{ width: `${(item.amount / total) * 100}%`, backgroundColor: platformMeta(item.platform).colour }} />
                                ))}
                              </div>
                            )}
                            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
                              {campaign.platform_budgets.map((item) => (
                                <span key={item.platform} className="inline-flex items-center gap-1 whitespace-nowrap">
                                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: platformMeta(item.platform).colour }} />
                                  {platformMeta(item.platform).label.replace(" (Facebook & Instagram)", "")}
                                  {total > 0 && <span className="text-slate-400">{Math.round((item.amount / total) * 100)}%</span>}
                                </span>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">No platforms</span>
                        )}
                      </td>
                      <td className={`${td} whitespace-nowrap text-right font-medium text-slate-900`}>{total ? money(total, campaign.currency) : <span className="font-normal text-slate-400">-</span>}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {open && (
        <CampaignDrawer
          campaign={open === "new" ? null : open}
          projectId={projectFilter}
          onClose={() => setOpen(null)}
          onSaved={upsert}
          onDeleted={(id) => {
            setCampaigns((current) => current.filter((item) => item.id !== id));
            setOpen(null);
          }}
        />
      )}
    </div>
  );
}
