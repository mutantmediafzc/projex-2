"use client";

import { Suspense, use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import CampaignDrawer from "@/components/performance/CampaignDrawer";
import CreativeRequestDrawer from "@/components/creatives/CreativeRequestDrawer";
import RequestModal from "@/components/creatives/RequestModal";
import CampaignAnalytics from "@/components/performance/CampaignAnalytics";
import LoadingBlock from "@/components/LoadingBlock";
import { CAMPAIGN_SELECT, STATUS_PILL, campaignStatus, money, objectiveMeta, platformMeta, totalBudget, type AdCampaign } from "@/lib/campaigns";
import { REQUEST_SELECT, requestToItem, type CreativeItem } from "@/lib/creatives";
import { loadUserNames } from "@/lib/creativesData";
import { CreativeList, dateRange, normaliseCampaign, one } from "@/components/performance/campaignShared";

type Tab = "overview" | "analytics";
const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "analytics", label: "Analytics" },
];

/** One campaign: its details and creatives, and live analytics from Meta and Google Ads. Monthly reports are per client. */
export default function CampaignPage({ params }: { params: Promise<{ projectId: string; campaignId: string }> }) {
  const { projectId, campaignId } = use(params);
  return (
    <Suspense fallback={<LoadingBlock className="h-64" label="Loading the campaign" />}>
      <CampaignView projectId={projectId} campaignId={campaignId} />
    </Suspense>
  );
}

function CampaignView({ projectId, campaignId }: { projectId: string; campaignId: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const tab = (TABS.find((t) => t.id === search.get("tab"))?.id ?? "overview") as Tab;
  const [client, setClient] = useState<{ name: string; logo: string | null } | null>(null);
  const [campaign, setCampaign] = useState<AdCampaign | null>(null);
  const [creatives, setCreatives] = useState<CreativeItem[]>([]);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [creativeDrawer, setCreativeDrawer] = useState<{ item: CreativeItem | null; editForm?: boolean } | null>(null);

  const load = useCallback(async () => {
    const [projectRes, campaignRes, creativesRes, names] = await Promise.all([
      supabaseClient.from("projects").select("id, name, calendar_name, company:companies(id, name, logo_url)").eq("id", projectId).maybeSingle(),
      supabaseClient.from("marketing_campaigns").select(CAMPAIGN_SELECT).eq("id", campaignId).maybeSingle(),
      supabaseClient.from("ad_creatives").select(REQUEST_SELECT).eq("campaign_id", campaignId).order("final_due", { ascending: true }),
      loadUserNames(),
    ]);
    setError(projectRes.error?.message ?? campaignRes.error?.message ?? creativesRes.error?.message ?? null);
    const row = projectRes.data as Record<string, unknown> | null;
    const company = one<{ name: string; logo_url: string | null }>(row?.company);
    setClient(row ? { name: ((row.calendar_name as string | null)?.trim() || company?.name || (row.name as string)) ?? "Client", logo: company?.logo_url ?? null } : null);
    setCampaign(campaignRes.data ? normaliseCampaign(campaignRes.data as Record<string, unknown>) : null);
    setCreatives(((creativesRes.data ?? []) as Record<string, unknown>[]).map((item) => requestToItem("ad", item)));
    setOwners(names);
    setLoading(false);
  }, [projectId, campaignId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load the data when the page opens
    void load();
  }, [load]);

  const pick = (next: Tab) => router.replace(`/performance-marketing/${projectId}/campaigns/${campaignId}${next === "overview" ? "" : `?tab=${next}`}`, { scroll: false });

  if (loading) return <LoadingBlock className="h-64" label="Loading the campaign" />;
  if (!campaign)
    return (
      <div className="space-y-3">
        <Link href={`/performance-marketing/${projectId}`} className="text-sm text-slate-500 hover:text-brand-olive">
          ← Back to the campaigns
        </Link>
        <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">{error ?? "This campaign doesn't exist any more."}</p>
      </div>
    );

  const status = campaignStatus(campaign);
  const objective = objectiveMeta(campaign.objective);
  const total = totalBudget(campaign);

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <Link href="/performance-marketing" className="text-slate-500 hover:text-brand-olive">
            Performance Marketing
          </Link>
          <span className="text-slate-300">/</span>
          <Link href={`/performance-marketing/${projectId}`} className="text-slate-500 hover:text-brand-olive">
            {client?.name ?? "Client"}
          </Link>
          <span className="text-slate-300">/</span>
          <span className="text-slate-900">{campaign.name}</span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            {client?.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={client.logo} alt="" className="h-12 w-12 rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] bg-white object-cover" />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-olive text-lg font-bold text-white">{(client?.name ?? "C").charAt(0)}</div>
            )}
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-semibold text-slate-900">{campaign.name}</h1>
              <p className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
                {dateRange(campaign)}
                {objective && <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${objective.chip}`}>{objective.label}</span>}
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${STATUS_PILL[status]}`}>{status}</span>
              </p>
            </div>
          </div>
          <button type="button" onClick={() => setEditing(true)} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50">
            Edit campaign
          </button>
        </div>
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => pick(item.id)}
            className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${tab === item.id ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {tab === "analytics" ? (
        <CampaignAnalytics campaign={campaign} onLinksSaved={(links) => setCampaign({ ...campaign, ad_links: links })} />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 md:grid-cols-[1fr_1.4fr]">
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
            </dl>
            <div>
              <p className="mb-2 text-xs uppercase tracking-wide text-slate-500">Budget by platform {total ? `· ${money(total, campaign.currency)} total` : ""}</p>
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
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <CreativeList items={creatives} owners={owners} onOpen={(item) => setCreativeDrawer({ item })} />
          </div>
        </div>
      )}

      {editing && (
        <CampaignDrawer
          campaign={campaign}
          projectId={projectId}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            void load();
          }}
          onDeleted={() => router.replace(`/performance-marketing/${projectId}`)}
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
      ) : creativeDrawer && (
        <CreativeRequestDrawer
          request={creativeDrawer.item}
          companyId={campaign.project?.company?.id ?? null}
          projectId={projectId}
          campaignId={campaign.id}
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
