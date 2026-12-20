"use client";

import ServiceProjectsList from "@/components/creatives/ServiceProjectsList";

/** Every client with a Performance Marketing project; a row opens the project page, where its ad creatives are listed under Requests. */
export default function PerformanceMarketingPage() {
  return (
    <div className="space-y-4">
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
