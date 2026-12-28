"use client";

import { use, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { supabaseClient } from "@/lib/supabaseClient";
import EditableCalendarName from "@/components/EditableCalendarName";
import ShootHours from "@/components/ShootHours";
import CampaignDrawer from "@/components/performance/CampaignDrawer";
import CreativeRequestDrawer from "@/components/creatives/CreativeRequestDrawer";
import { CAMPAIGN_SELECT, STATUS_PILL, campaignStatus, money, objectiveMeta, platformMeta, totalBudget, type AdCampaign } from "@/lib/campaigns";
import { REQUEST_SELECT, creativeStatusMeta, formatCreativeDate, isCreativeOverdue, requestToItem, specsText, type CreativeItem } from "@/lib/creatives";
import { loadUserNames } from "@/lib/creativesData";
import LoadingBlock from "@/components/LoadingBlock";
import CampaignAnalytics from "@/components/performance/CampaignAnalytics";
import CampaignReport from "@/components/performance/CampaignReport";

type Project = { id: string; name: string; calendar_name: string | null; company: { id: string; name: string; logo_url: string | null } | null };

function one<T>(value: unknown): T | null {
  return ((Array.isArray(value) ? value[0] : value) as T | null) ?? null;
}

function normaliseCampaign(row: Record<string, unknown>): AdCampaign {
  const project = one<Record<string, unknown>>(row.project);
  return {
    ...(row as unknown as AdCampaign),
    platform_budgets: (row.platform_budgets as AdCampaign["platform_budgets"]) ?? [],
    project: project ? { id: project.id as string, name: project.name as string, company: one(project.company) } : null,
  };
}

function dateRange(campaign: AdCampaign) {
  if (!campaign.start_date) return "No dates set";
  const start = formatCreativeDate(campaign.start_date);
  return campaign.end_date ? `${start} to ${formatCreativeDate(campaign.end_date)}` : `From ${start}`;
}

/** Performance Marketing for one client project: its campaigns, each with its details and its creative assets (ad creative requests). */
export default function PerformanceMarketingProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = use(params);
  const [project, setProject] = useState<Project | null>(null);
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [tab, setTab] = useState<"campaigns" | "shoot-hours">("campaigns");
  const [creatives, setCreatives] = useState<CreativeItem[]>([]);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  // Each open campaign has its own tab: details and creatives, live analytics, or the monthly report.
  const [view, setView] = useState<Record<string, "overview" | "analytics" | "report">>({});
  const [campaignDrawer, setCampaignDrawer] = useState<{ campaign: AdCampaign | null } | null>(null);
  const [creativeDrawer, setCreativeDrawer] = useState<{ item: CreativeItem | null; campaignId: string | null } | null>(null);

  const load = useCallback(async () => {
    const [projectRes, campaignsRes, creativesRes, names] = await Promise.all([
      supabaseClient.from("projects").select("id, name, calendar_name, company:companies(id, name, logo_url)").eq("id", projectId).maybeSingle(),
      supabaseClient.from("marketing_campaigns").select(CAMPAIGN_SELECT).eq("project_id", projectId).order("start_date", { ascending: false, nullsFirst: false }),
      supabaseClient.from("ad_creatives").select(REQUEST_SELECT).eq("project_id", projectId).order("final_due", { ascending: true }),
      loadUserNames(),
    ]);
    const error = projectRes.error?.message ?? campaignsRes.error?.message ?? creativesRes.error?.message ?? null;
    setError(error);
    const row = projectRes.data as Record<string, unknown> | null;
    setProject(row ? { id: row.id as string, name: row.name as string, calendar_name: (row.calendar_name as string | null) ?? null, company: one(row.company) } : null);
    const list = ((campaignsRes.data ?? []) as Record<string, unknown>[]).map(normaliseCampaign);
    setCampaigns(list);
    setCreatives(((creativesRes.data ?? []) as Record<string, unknown>[]).map((item) => requestToItem("ad", item)));
    setOwners(names);
    setOpen((current) => (current.size || !list.length ? current : new Set([list[0].id])));
    setLoading(false);
  }, [projectId]);

  useEffect(() => {
     
    void load();
  }, [load]);

  const byCampaign = useMemo(() => {
    const map: Record<string, CreativeItem[]> = {};
    creatives.forEach((item) => {
      const key = (item.raw.campaign_id as string | null) ?? "none";
      (map[key] ??= []).push(item);
    });
    return map;
  }, [creatives]);

  function toggle(id: string) {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const companyName = project?.company?.name ?? project?.name ?? "Client";
  // The calendar's own title (editable next to the logo), else the company name.
  const clientName = project?.calendar_name?.trim() || companyName;
  const unassigned = byCampaign.none ?? [];

  function CreativeList({ items, campaignId }: { items: CreativeItem[]; campaignId: string | null }) {
    return (
      <div>
        <div className="mb-2 flex items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-900">Creative assets ({items.length})</p>
          <button
            type="button"
            onClick={() => setCreativeDrawer({ item: null, campaignId })}
            className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            + Request a creative
          </button>
        </div>
        {items.length === 0 ? (
          <p className="rounded-lg bg-slate-50 px-3 py-3 text-sm text-slate-500">No creative assets requested yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
            {items.map((item) => {
              const status = creativeStatusMeta(item.status);
              const overdue = isCreativeOverdue(item);
              const specs = specsText(item.brief?.spec_items) || item.brief?.specs;
              return (
                <li key={item.key}>
                  <button type="button" onClick={() => setCreativeDrawer({ item, campaignId })} className="group flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-900 group-hover:text-brand-olive group-hover:underline">{item.title}</span>
                      <span className="block truncate text-xs text-slate-500">
                        {item.reference}
                        {specs ? ` · ${specs}` : ""}
                        {item.ownerId && owners[item.ownerId] ? ` · ${owners[item.ownerId]}` : ""}
                      </span>
                    </span>
                    <span className={`shrink-0 whitespace-nowrap text-xs ${overdue ? "font-semibold text-rose-600" : "text-slate-600"}`}>
                      Due {formatCreativeDate(item.date)}
                      {overdue ? " · overdue" : ""}
                    </span>
                    <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${status.pill}`}>{status.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-3 flex items-center gap-2 text-sm">
          <Link href="/performance-marketing" className="text-slate-500 hover:text-brand-olive">
            Performance Marketing
          </Link>
          <span className="text-slate-300">/</span>
          <span className="text-slate-900">{clientName}</span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {project?.company?.logo_url ? (
              <Image src={project.company.logo_url} alt="" width={48} height={48} className="h-12 w-12 rounded-xl border border-slate-200 bg-white object-contain p-0.5" />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-olive text-lg font-bold text-white">{clientName.charAt(0)}</div>
            )}
            <div>
              {project ? (
                <EditableCalendarName table="projects" id={project.id} value={project.calendar_name} fallback={companyName} onSaved={(v) => setProject({ ...project, calendar_name: v })} />
              ) : (
                <h1 className="text-2xl font-semibold text-slate-900">{clientName}</h1>
              )}
              {project && (
                <Link href={`/projects/${project.id}`} className="text-sm text-slate-500 hover:text-brand-olive hover:underline">
                  {project.name}
                </Link>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCampaignDrawer({ campaign: null })}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-brown px-4 text-sm font-semibold text-white hover:opacity-90"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M12 5v14M5 12h14" />
            </svg>
            New campaign
          </button>
        </div>
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        {[
          { id: "campaigns" as const, label: "Campaigns" },
          { id: "shoot-hours" as const, label: "Shoot Hours" },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${tab === item.id ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {tab === "shoot-hours" && <ShootHours projectId={projectId} />}

      {tab === "campaigns" && (
      <>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-900">Campaign list</h2>
        {loading ? (
          <LoadingBlock className="h-40" label="Loading campaigns" />
        ) : campaigns.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
            <p className="text-sm text-slate-600">No campaigns yet for this client.</p>
            <button type="button" onClick={() => setCampaignDrawer({ campaign: null })} className="mt-3 text-sm font-semibold text-brand-olive hover:underline">
              + Add the first campaign
            </button>
          </div>
        ) : (
          campaigns.map((campaign) => {
            const status = campaignStatus(campaign);
            const objective = objectiveMeta(campaign.objective);
            const total = totalBudget(campaign);
            const assets = byCampaign[campaign.id] ?? [];
            const openAssets = assets.filter((item) => item.status !== "completed").length;
            const expanded = open.has(campaign.id);
            return (
              <article key={campaign.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <button type="button" onClick={() => toggle(campaign.id)} aria-expanded={expanded} className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 text-left hover:bg-slate-50">
                  <svg className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${expanded ? "rotate-90" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path d="M9 18l6-6-6-6" />
                  </svg>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-slate-900">{campaign.name}</span>
                    <span className="block text-xs text-slate-500">{dateRange(campaign)}</span>
                  </span>
                  {objective && <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${objective.chip}`}>{objective.label}</span>}
                  <span className="whitespace-nowrap text-sm text-slate-700">{total ? money(total, campaign.currency) : "No budget"}</span>
                  <span className="whitespace-nowrap text-sm text-slate-600">
                    {assets.length} {assets.length === 1 ? "creative" : "creatives"}
                    {openAssets ? ` · ${openAssets} open` : ""}
                  </span>
                  <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${STATUS_PILL[status]}`}>{status}</span>
                </button>

                {expanded && (
                  <div className="space-y-5 border-t border-slate-200 bg-slate-50/40 px-5 py-5">
                    <div className="flex gap-1 border-b border-slate-200">
                      {[
                        { id: "overview" as const, label: "Overview" },
                        { id: "analytics" as const, label: "Analytics" },
                        { id: "report" as const, label: "Report" },
                      ].map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setView((v) => ({ ...v, [campaign.id]: item.id }))}
                          className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors ${(view[campaign.id] ?? "overview") === item.id ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"}`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                    {view[campaign.id] === "analytics" ? (
                      <CampaignAnalytics
                        campaign={campaign}
                        onLinksSaved={(links) => setCampaigns((list) => list.map((c) => (c.id === campaign.id ? { ...c, ad_links: links } : c)))}
                      />
                    ) : view[campaign.id] === "report" ? (
                      <CampaignReport campaign={campaign} />
                    ) : (
                    <>
                    <div className="grid gap-4 md:grid-cols-[1fr_1.4fr]">
                      <dl className="space-y-3 text-sm">
                        <div>
                          <dt className="text-xs uppercase tracking-wide text-slate-500">Date range</dt>
                          <dd className="text-slate-900">{dateRange(campaign)}</dd>
                        </div>
                        <div>
                          <dt className="text-xs uppercase tracking-wide text-slate-500">Objective</dt>
                          <dd className="text-slate-900">{objective?.label ?? "Not set"}</dd>
                        </div>
                        {campaign.description && (
                          <div>
                            <dt className="text-xs uppercase tracking-wide text-slate-500">Notes</dt>
                            <dd className="whitespace-pre-line text-slate-900">{campaign.description}</dd>
                          </div>
                        )}
                        <button type="button" onClick={() => setCampaignDrawer({ campaign })} className="text-sm font-semibold text-brand-olive hover:underline">
                          Edit campaign
                        </button>
                      </dl>
                      <div>
                        <p className="mb-2 text-xs uppercase tracking-wide text-slate-500">
                          Budget by platform {total ? `· ${money(total, campaign.currency)} total` : ""}
                        </p>
                        {campaign.platform_budgets.length === 0 ? (
                          <p className="text-sm text-slate-500">No platforms set.</p>
                        ) : (
                          <ul className="space-y-2">
                            {campaign.platform_budgets.map((item) => {
                              const meta = platformMeta(item.platform);
                              const share = total ? Math.round((Number(item.amount) / total) * 100) : 0;
                              return (
                                <li key={item.platform}>
                                  <div className="flex items-center justify-between text-sm">
                                    <span className="text-slate-800">{meta.label}</span>
                                    <span className="text-slate-600">
                                      {money(Number(item.amount) || 0, campaign.currency)} · {share}%
                                    </span>
                                  </div>
                                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                                    <div className="h-full rounded-full" style={{ width: `${share}%`, backgroundColor: meta.colour }} />
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    </div>
                    <CreativeList items={assets} campaignId={campaign.id} />
                    </>
                    )}
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>

      {!loading && (unassigned.length > 0 || campaigns.length === 0) && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">Not in a campaign</h2>
          <CreativeList items={unassigned} campaignId={null} />
        </section>
      )}
      </>
      )}

      {campaignDrawer && (
        <CampaignDrawer
          campaign={campaignDrawer.campaign}
          projectId={projectId}
          onClose={() => setCampaignDrawer(null)}
          onSaved={(saved) => {
            setCampaignDrawer(null);
            setOpen((current) => new Set(current).add(saved.id));
            void load();
          }}
          onDeleted={() => {
            setCampaignDrawer(null);
            void load();
          }}
        />
      )}

      {creativeDrawer && project && (
        <CreativeRequestDrawer
          request={creativeDrawer.item}
          companyId={project.company?.id ?? null}
          projectId={project.id}
          campaignId={creativeDrawer.campaignId}
          defaultType="performance_marketing"
          onClose={() => setCreativeDrawer(null)}
          onSaved={() => {
            setCreativeDrawer(null);
            void load();
          }}
        />
      )}
    </div>
  );
}
