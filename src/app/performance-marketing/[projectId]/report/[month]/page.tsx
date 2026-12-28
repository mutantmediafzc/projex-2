"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import LoadingBlock from "@/components/LoadingBlock";
import ClientReport, { monthLabel } from "@/components/performance/ClientReport";
import { normaliseCampaign, one } from "@/components/performance/campaignShared";
import { CAMPAIGN_SELECT, type AdCampaign } from "@/lib/campaigns";

/** One client's monthly Performance Marketing report, opened from the Reports list. */
export default function PerformanceReportPage({ params }: { params: Promise<{ projectId: string; month: string }> }) {
  const { projectId, month } = use(params);
  const [clientName, setClientName] = useState("Client");
  const [campaigns, setCampaigns] = useState<AdCampaign[] | null>(null);

  useEffect(() => {
    let alive = true;
    void Promise.all([
      supabaseClient.from("projects").select("id, name, calendar_name, company:companies(name)").eq("id", projectId).maybeSingle(),
      supabaseClient.from("marketing_campaigns").select(CAMPAIGN_SELECT).eq("project_id", projectId),
    ]).then(([projectRes, campaignsRes]) => {
      if (!alive) return;
      const row = projectRes.data as Record<string, unknown> | null;
      const company = one<{ name: string }>(row?.company);
      setClientName(((row?.calendar_name as string | null)?.trim() || company?.name || (row?.name as string | undefined)) ?? "Client");
      setCampaigns(((campaignsRes.data ?? []) as Record<string, unknown>[]).map(normaliseCampaign));
    });
    return () => {
      alive = false;
    };
  }, [projectId]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link href="/performance-marketing" className="text-slate-500 hover:text-brand-olive">
          Performance Marketing
        </Link>
        <span className="text-slate-300">/</span>
        <Link href={`/performance-marketing/${projectId}?tab=reports`} className="text-slate-500 hover:text-brand-olive">
          {clientName} · Reports
        </Link>
        <span className="text-slate-300">/</span>
        <span className="text-slate-900">{/^\d{4}-\d{2}$/.test(month) ? monthLabel(month) : month}</span>
      </div>
      {campaigns === null ? <LoadingBlock className="h-[420px]" label="Loading the report" /> : <ClientReport projectId={projectId} clientName={clientName} campaigns={campaigns} month={month} />}
    </div>
  );
}
