"use client";

import { Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import TaskProjectsList from "@/components/projects/TaskProjectsList";

const BRANDING_TYPES = ["brand_development"];
import BrandBriefs from "./BrandBriefs";

type Tab = "projects" | "briefs";

function BrandingTabs() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Brief notifications link with ?id=<brief>, which opens on Brand Briefs.
  const tab: Tab = searchParams.get("tab") === "briefs" || searchParams.has("id") ? "briefs" : "projects";

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-slate-900">Branding</h1>
      <div className="flex gap-6 border-b border-slate-200">
        {(
          [
            ["projects", "Branding Projects"],
            ["briefs", "Brand Briefs"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => router.replace(key === "projects" ? pathname : `${pathname}?tab=${key}`, { scroll: false })}
            className={`-mb-px border-b-2 pb-2.5 text-base font-semibold ${tab === key ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "projects" ? (
        <>
          <p className="text-sm text-slate-500">Branding projects. Open one to see and manage its tasks.</p>
          <TaskProjectsList types={BRANDING_TYPES} hrefFor={(id) => `/brand-briefing-form/${id}`} />
        </>
      ) : (
        <BrandBriefs />
      )}
    </div>
  );
}

export default function BrandingPage() {
  return (
    <Suspense fallback={null}>
      <BrandingTabs />
    </Suspense>
  );
}
