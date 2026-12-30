"use client";

import { Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import DashboardOverview from "./DashboardOverview";
import LeaveManagement from "./LeaveManagement";
import ProfileSecurity from "./ProfileSecurity";

type TabId = "dashboard" | "leave" | "profile";

const TAB_IDS: TabId[] = ["dashboard", "leave", "profile"];

export default function ProfilePage() {
  return (
    <Suspense>
      <ProfilePageContent />
    </Suspense>
  );
}

function ProfilePageContent() {
  // The open tab lives in the URL (?tab=profile) so the header menu can link straight to Settings.
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const requested = searchParams.get("tab") as TabId | null;
  const activeTab: TabId = requested && TAB_IDS.includes(requested) ? requested : "dashboard";
  const setActiveTab = (tab: TabId) => router.replace(tab === "dashboard" ? pathname : `${pathname}?tab=${tab}`, { scroll: false });
  const tabs: { id: TabId; label: string; icon: React.ReactNode }[] = [
    {
      id: "dashboard",
      label: "Dashboard",
      icon: (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3" width="7" height="9" rx="1" />
          <rect x="14" y="3" width="7" height="5" rx="1" />
          <rect x="14" y="12" width="7" height="9" rx="1" />
          <rect x="3" y="16" width="7" height="5" rx="1" />
        </svg>
      ),
    },
    {
      id: "leave",
      label: "Leave Management",
      icon: (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      ),
    },
    {
      id: "profile",
      label: "Profile & Security",
      icon: (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Employee Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">Manage your tasks, leave requests, and profile settings</p>
      </div>

      {/* Tab Navigation: the same tabs as every other page */}
      <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 scrollbar-hide">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`-mb-px flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${
              activeTab === tab.id ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="min-h-[60vh]">
        {activeTab === "dashboard" && <DashboardOverview />}
        {activeTab === "leave" && <LeaveManagement />}
        {activeTab === "profile" && <ProfileSecurity />}
      </div>
    </div>
  );
}
