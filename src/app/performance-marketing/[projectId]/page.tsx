"use client";

import { useUrlParam } from "@/lib/useUrlParam";
import { Suspense, use, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { supabaseClient } from "@/lib/supabaseClient";
import EditableCalendarName from "@/components/EditableCalendarName";
import ShootHours from "@/components/ShootHours";
import CampaignDrawer from "@/components/performance/CampaignDrawer";
import CreativeRequestDrawer from "@/components/creatives/CreativeRequestDrawer";
import RequestModal from "@/components/creatives/RequestModal";
import { CAMPAIGN_SELECT, STATUS_PILL, campaignStatus, money, objectiveMeta, totalBudget, type AdCampaign } from "@/lib/campaigns";
import { REQUEST_SELECT, requestToItem, type CreativeItem } from "@/lib/creatives";
import { loadUserNames } from "@/lib/creativesData";
import LoadingBlock from "@/components/LoadingBlock";
import PerformanceReports from "@/components/performance/PerformanceReports";
import { CampaignPreview, CreativeList, dateRange, normaliseCampaign, one } from "@/components/performance/campaignShared";
import ActionLabel, { PHONE_ICON_BUTTON } from "@/components/ActionLabel";

type Project = { id: string; name: string; calendar_name: string | null; company: { id: string; name: string; logo_url: string | null } | null };


/** Performance Marketing for one client project: its campaigns, each with its details and its creative assets (ad creative requests). */
export default function PerformanceMarketingProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = use(params);
  return (
    <Suspense fallback={<LoadingBlock className="h-64" label="Loading" />}>
      <ProjectView projectId={projectId} />
    </Suspense>
  );
}

function ProjectView({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [project, setProject] = useState<Project | null>(null);
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [tab, setTab] = useUrlParam<"campaigns" | "reports" | "shoot-hours">("tab", "campaigns", ["campaigns", "reports", "shoot-hours"]);
  const [creatives, setCreatives] = useState<CreativeItem[]>([]);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [campaignDrawer, setCampaignDrawer] = useState<{ campaign: AdCampaign | null } | null>(null);
  const [creativeDrawer, setCreativeDrawer] = useState<{ item: CreativeItem | null; campaignId: string | null; editForm?: boolean } | null>(null);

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
    setLoading(false);
  }, [projectId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load the data when the page opens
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


  const companyName = project?.company?.name ?? project?.name ?? "Client";
  // The calendar's own title (editable next to the logo), else the company name.
  const clientName = project?.calendar_name?.trim() || companyName;
  const unassigned = byCampaign.none ?? [];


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
              <Image src={project.company.logo_url} alt="" width={48} height={48} className="h-12 w-12 rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] bg-white object-cover" />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-olive text-lg font-bold text-white">{clientName.charAt(0)}</div>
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
            aria-label="New campaign" title="New campaign" className={`${PHONE_ICON_BUTTON} inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-brown px-4 text-sm font-semibold text-white hover:opacity-90`}
          >
            <svg className="hidden sm:block h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M12 5v14M5 12h14" />
            </svg>
            <ActionLabel icon="plus" label="New campaign" />
          </button>
        </div>
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        {[
          { id: "campaigns" as const, label: "Campaigns" },
          { id: "reports" as const, label: "Reports" },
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

      {tab === "reports" && (loading ? <LoadingBlock className="h-40" label="Loading reports" /> : <PerformanceReports projectId={projectId} clientName={clientName} campaigns={campaigns} />)}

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
            return (
              <Link
                key={campaign.id}
                href={`/performance-marketing/${projectId}/campaigns/${campaign.id}`}
                className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 transition-colors hover:border-slate-300 hover:bg-slate-50"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-slate-900">{campaign.name}</span>
                  <span className="block text-xs text-slate-500">
                    {dateRange(campaign)} · {total ? money(total, campaign.currency) : "No budget"} · {assets.length} {assets.length === 1 ? "creative" : "creatives"}
                    {openAssets ? ` (${openAssets} open)` : ""}
                  </span>
                </span>
                <CampaignPreview campaign={campaign} />
                {objective && <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${objective.chip}`}>{objective.label}</span>}
                <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${STATUS_PILL[status]}`}>{status}</span>
                <svg className="h-4 w-4 shrink-0 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                  <path d="M9 18l6-6-6-6" />
                </svg>
              </Link>
            );
          })
        )}
      </section>

      {!loading && (unassigned.length > 0 || campaigns.length === 0) && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">Not in a campaign</h2>
          <CreativeList items={unassigned} owners={owners} onOpen={(item) => setCreativeDrawer({ item, campaignId: null })} />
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
            router.push(`/performance-marketing/${projectId}/campaigns/${saved.id}`);
          }}
          onDeleted={() => {
            setCampaignDrawer(null);
            void load();
          }}
        />
      )}

      {creativeDrawer?.item && !creativeDrawer.editForm ? (
        <RequestModal
          item={creativeDrawer.item}
          mode={["open", "rejected"].includes(creativeDrawer.item.status) ? "request" : "calendar"}
          onEdit={() => setCreativeDrawer({ ...creativeDrawer, editForm: true })}
          onClose={() => setCreativeDrawer(null)}
          onSaved={() => {
            setCreativeDrawer(null);
            void load();
          }}
        />
      ) : creativeDrawer && project && (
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
