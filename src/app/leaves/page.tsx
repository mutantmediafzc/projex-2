"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import LeaveManagement from "@/app/profile/LeaveManagement";
import { supabaseClient } from "@/lib/supabaseClient";
import ExcaliburSettings from "./ExcaliburSettings";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import AdminLeavePortal from "@/app/profile/AdminLeavePortal";
import LeaveCalendar from "./LeaveCalendar";
import EmployeeLeaveTable from "./EmployeeLeaveTable";
import MaternityEligibilitySettings from "./MaternityEligibilitySettings";
import WorkforceOverview from "./WorkforceOverview";
import PublicHolidays from "./PublicHolidays";
import { hasLeaveCalendarAccess } from "@/lib/leaveCalendarAccess";

type LeaveTab = "overview" | "file" | "workforce" | "calendar" | "holidays" | "employees" | "settings" | "approvals";

function LeaveSettings() {
  const { hasHrAccess, loading: roleLoading } = useUserRole();
  const [values, setValues] = useState({
    standardAnnualTotal: 30,
    standardSickTotal: 90,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  // Allowances are set per year: 2027 can change without touching 2026.
  const [year, setYear] = useState<number>(() => Number(new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 4)));
  const [years, setYears] = useState<number[]>([]);

  useEffect(() => {
    async function loadSettings() {
      setLoading(true);
      const { data: sessionData } = await supabaseClient.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        setMessage({ type: "error", text: "You must be signed in to manage leave settings." });
        setLoading(false);
        return;
      }

      try {
        const response = await fetch(`/api/leaves/settings?year=${year}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Failed to load leave settings.");
        if (Array.isArray(data.years)) setYears(data.years);
        setValues({
          standardAnnualTotal: data.settings.standard_annual_total,
          standardSickTotal: data.settings.standard_sick_total,
        });
      } catch (error) {
        setMessage({
          type: "error",
          text: error instanceof Error ? error.message : "Failed to load leave settings.",
        });
      } finally {
        setLoading(false);
      }
    }

    void loadSettings();
  }, [year]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage(null);

    try {
      const { data: sessionData } = await supabaseClient.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error("You must be signed in to save leave settings.");

      const response = await fetch("/api/leaves/settings", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ ...values, year }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to save leave settings.");
      setMessage({ type: "success", text: `Leave settings for ${year} saved.` });
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : "Failed to save leave settings.",
      });
    } finally {
      setSaving(false);
    }
  }

  const fields = [
    { key: "standardAnnualTotal" as const, label: "Annual leave", description: "Paid annual leave allowance" },
    { key: "standardSickTotal" as const, label: "Sick leave", description: "Yearly sick leave allowance" },
  ];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6">
      {years.length > 1 && (
        <div className="mb-5 flex flex-wrap items-center gap-1.5">
          {years.map((y) => (
            <button
              key={y}
              type="button"
              onClick={() => setYear(y)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${year === y ? "border-brand-olive bg-brand-olive text-white" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"}`}
            >
              {y}
            </button>
          ))}
          <span className="ml-2 text-xs text-slate-500">Allowances apply to leave in that year.</span>
        </div>
      )}
      {loading ? (
        <div className="flex min-h-[20vh] items-center justify-center text-sm text-slate-500">Loading leave settings...</div>
      ) : (
      <form onSubmit={handleSubmit}>
      <div>
        <h2 className="text-base font-semibold text-slate-900">Leave Settings for {year}</h2>
        <p className="mt-1 text-sm text-slate-500">Default allowance for users who are not in Excalibur.</p>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {fields.map((field) => (
          <label key={field.key} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <span className="text-sm font-semibold text-slate-900">{field.label}</span>
            <span className="mt-0.5 block text-xs text-slate-500">{field.description}</span>
            <div className="relative mt-4">
              <input
                type="number"
                min="0"
                max="999"
                step="0.5"
                required
                value={values[field.key]}
                onChange={(event) => setValues((current) => ({
                  ...current,
                  [field.key]: Number(event.target.value),
                }))}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 pr-14 text-sm text-slate-900 shadow-sm outline-none transition focus:border-brand-olive focus:ring-2 focus:ring-brand-olive/20"
              />
              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-slate-400">days</span>
            </div>
          </label>
        ))}
      </div>

      {message && (
        <p className={`mt-4 text-sm ${message.type === "success" ? "text-emerald-600" : "text-red-600"}`}>
          {message.text}
        </p>
      )}

      <div className="mt-6 flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="rounded-full bg-brand-brown px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save Settings"}
        </button>
      </div>
      </form>
      )}

      {!roleLoading && hasHrAccess && <ExcaliburSettings year={year} />}
      {!roleLoading && hasHrAccess && <MaternityEligibilitySettings />}
    </div>
  );
}

const TAB_ICONS: Record<Exclude<LeaveTab, "file">, string[]> = {
  overview: ["M8 6h13", "M8 12h13", "M8 18h13", "M3 6h.01", "M3 12h.01", "M3 18h.01"],
  workforce: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M22 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"],
  calendar: ["M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z", "M16 2v4", "M8 2v4", "M3 10h18"],
  holidays: ["M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z", "M16 2v4", "M8 2v4", "M3 10h18", "m9 16 2 2 4-4"],
  approvals: ["m9 11 3 3L22 4", "M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"],
  employees: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M19 8v6", "M16 11h6"],
  settings: ["M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z", "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"],
};

function LeavesPageContent() {
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState<Exclude<LeaveTab, "file">>(() => {
    const validTabs: LeaveTab[] = ["overview", "workforce", "calendar", "holidays", "employees", "settings", "approvals"];
    return requestedTab && validTabs.includes(requestedTab as LeaveTab) ? (requestedTab as Exclude<LeaveTab, "file">) : "overview";
  });
  // Old links to ?tab=file open the form straight away.
  const [filing, setFiling] = useState(requestedTab === "file");
  const { hasHrAccess, role, userId } = useUserRole();
  const canManageLeaves = hasHrAccess;
  // Line managers approve their direct reports' leave, so they get the Approvals tab too.
  const [isLineManager, setIsLineManager] = useState(false);
  useEffect(() => {
    if (!userId || hasHrAccess) return;
    let cancelled = false;
    supabaseClient
      .from("users")
      .select("id", { count: "exact", head: true })
      .eq("line_manager_id", userId)
      .eq("is_active", true)
      .then(({ count }) => {
        if (!cancelled) setIsLineManager((count ?? 0) > 0);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, hasHrAccess]);
  const canApproveLeaves = canManageLeaves || isLineManager;
  const canViewCalendar = role === "admin" || hasHrAccess || hasLeaveCalendarAccess(userId);
  const canManageHolidays = role === "admin";
  const visibleTab = (activeTab === "calendar" && !canViewCalendar) || (activeTab === "holidays" && !canManageHolidays) ? "overview" : activeTab;

  const tabs: { key: Exclude<LeaveTab, "file">; label: string; show: boolean }[] = [
    { key: "overview", label: "My leaves", show: true },
    { key: "workforce", label: "Workforce", show: true },
    { key: "calendar", label: "Calendar", show: canViewCalendar },
    { key: "holidays", label: "Public holidays", show: canManageHolidays },
    { key: "approvals", label: "Approvals", show: canApproveLeaves },
    { key: "employees", label: "Employee leaves", show: canManageLeaves },
    { key: "settings", label: "Settings", show: canManageLeaves },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Holiday Tracker</h1>
          <p className="mt-1 text-sm text-slate-500">Your leave balance, leave requests and the team holiday calendar.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setActiveTab("overview");
            setFiling(true);
          }}
          className="rounded-full bg-brand-brown px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90"
        >
          + File a leave
        </button>
      </div>

      <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 scrollbar-hide">
        {tabs
          .filter((tab) => tab.show)
          .map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`-mb-px flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${
                visibleTab === tab.key ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                {TAB_ICONS[tab.key].map((d) => (
                  <path key={d} d={d} />
                ))}
              </svg>
              {tab.label}
            </button>
          ))}
      </div>

      {visibleTab === "calendar" ? (
        <LeaveCalendar />
      ) : visibleTab === "holidays" && canManageHolidays ? (
        <PublicHolidays />
      ) : visibleTab === "workforce" ? (
        <WorkforceOverview />
      ) : visibleTab === "employees" && canManageLeaves ? (
        <EmployeeLeaveTable />
      ) : visibleTab === "approvals" && canApproveLeaves ? (
        <AdminLeavePortal canDelete={canManageLeaves} />
      ) : visibleTab === "settings" && canManageLeaves ? (
        <LeaveSettings />
      ) : (
        <LeaveManagement includeRecommendation={false} formOpen={filing} onFormOpenChange={setFiling} />
      )}
    </div>
  );
}

export default function LeavesPage() {
  return (
    <Suspense fallback={<div className="min-h-[30vh]" />}>
      <LeavesPageContent />
    </Suspense>
  );
}
