"use client";

import { useSyncExternalStore } from "react";
import ServiceProjectsList from "@/components/creatives/ServiceProjectsList";

const META_NOTES: Record<string, { text: string; tone: string }> = {
  connected: { text: "Meta Ads is connected. Open a campaign's Analytics tab to link it to its ads.", tone: "bg-emerald-50 text-emerald-800" },
  denied: { text: "Meta Ads wasn't connected: the permission was declined on Facebook.", tone: "bg-amber-50 text-amber-800" },
  failed: { text: "Meta Ads couldn't be connected. Try again from a campaign's Analytics tab.", tone: "bg-rose-50 text-rose-700" },
};
const noop = () => () => {};

/** Every client with a Performance Marketing project; a row opens the project page, where its ad creatives are listed under Requests. */
export default function PerformanceMarketingPage() {
  // ?meta= comes back from the Meta Ads connection (read on the client, so no Suspense boundary is needed).
  const meta = useSyncExternalStore(noop, () => new URLSearchParams(window.location.search).get("meta") ?? "", () => "");
  const note = META_NOTES[meta];
  return (
    <div className="space-y-4">
      {note && <p className={`rounded-xl px-4 py-3 text-sm ${note.tone}`}>{note.text}</p>}
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Performance Marketing</h1>
        <p className="mt-1 text-sm text-slate-500">Clients with a Performance Marketing project. Open one to see its campaigns and their creative assets.</p>
      </div>
      <ServiceProjectsList
        projectType="performance_marketing"
        requestTable="ad_creatives"
        requestNoun="ad creatives"
        rowHref={(id) => `/performance-marketing/${id}`}
        openLabel="Open campaigns"
        showCampaigns
      />
    </div>
  );
}
