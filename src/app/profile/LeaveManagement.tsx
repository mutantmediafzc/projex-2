"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { supabaseClient } from "@/lib/supabaseClient";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import { canFilePastLeave, getLeaveToday } from "@/lib/leaveDateAccess";
import { formatMoney as sharedFormatMoney } from "@/lib/money";

interface LeaveBalance {
  annualLeaveUsed: number;
  annualLeaveTotal: number;
  annualLeaveRemaining: number;
  sickLeaveUsed: number;
  sickLeaveTotal: number;
  sickLeaveRemaining: number;
  lieuLeaveUsed: number;
  lieuLeaveTotal: number;
  lieuLeaveRemaining: number;
  maternityLeaveEligible: boolean;
  maternityLeaveUsed: number;
  maternityLeaveTotal: number;
  maternityLeaveRemaining: number;
  ticketPrice: number;
  ticketPriceClaimed: number;
  ticketAllowanceApplies?: boolean;
}

interface LeaveRequest {
  id: string;
  leave_type: "annual" | "sick" | "unpaid" | "maternity" | "lieu";
  start_date: string;
  end_date: string;
  days_count: number;
  reason: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
}

interface AIRecommendation {
  recommendation: string;
  workloadLevel: "low" | "medium" | "high";
  pendingTaskCount: number;
  annualLeaveRemaining: number;
}

interface LeaveManagementProps {
  includeRecommendation?: boolean;
  /** Older callers: "file" opens the request form straight away. */
  view?: "overview" | "file";
  /** Controlled "File a leave" panel (Holiday Tracker header button). Left out, the component shows its own button. */
  formOpen?: boolean;
  onFormOpenChange?: (open: boolean) => void;
}

interface EmployeeOption {
  id: string;
  full_name: string | null;
  email: string | null;
  maternity_leave_eligible: boolean;
  annual_leave_used?: number;
  annual_leave_total?: number;
  sick_leave_used?: number;
  sick_leave_total?: number;
  lieu_leave_used?: number;
  lieu_leave_total?: number;
}

export default function LeaveManagement({
  includeRecommendation = true,
  view = "overview",
  formOpen,
  onFormOpenChange,
}: LeaveManagementProps) {
  const { hasHrAccess } = useUserRole();
  const [userId, setUserId] = useState<string | null>(null);
  const [canBackdate, setCanBackdate] = useState(false);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [lieuForm, setLieuForm] = useState<{ userId: string; days: string } | null>(null);
  const [lieuSaving, setLieuSaving] = useState(false);
  const [lieuMessage, setLieuMessage] = useState<string | null>(null);
  const [requestUserId, setRequestUserId] = useState("");
  const [balance, setBalance] = useState<LeaveBalance | null>(null);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [recommendation, setRecommendation] = useState<AIRecommendation | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [ownFormOpen, setOwnFormOpen] = useState(view === "file");
  const controlled = formOpen !== undefined;
  const showForm = controlled ? formOpen : ownFormOpen;
  const setShowForm = (open: boolean) => {
    if (controlled) onFormOpenChange?.(open);
    else setOwnFormOpen(open);
  };
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    leaveType: "annual" as "annual" | "sick" | "unpaid" | "maternity" | "lieu",
    startDate: "",
    endDate: "",
    reason: "",
  });

  useEffect(() => {
    async function loadUser() {
      const { data: { user } } = await supabaseClient.auth.getUser();
      if (user) {
        setUserId(user.id);
        setCanBackdate(canFilePastLeave(user.email));
      }
    }
    loadUser();
  }, []);

  useEffect(() => {
    if (!userId) return;
    async function fetchData() {
      try {
        setLoading(true);
        const [balanceRes, leavesRes, recRes] = await Promise.all([
          fetch(`/api/leaves/balance?userId=${userId}`),
          fetch(`/api/leaves?userId=${userId}`),
          includeRecommendation
            ? fetch(`/api/ai/leave-recommendation?userId=${userId}`)
            : Promise.resolve(null),
        ]);
        const [balanceData, leavesData, recData] = await Promise.all([
          balanceRes.json(),
          leavesRes.json(),
          recRes ? recRes.json() : Promise.resolve(null),
        ]);
        if (balanceData.balance) setBalance(balanceData.balance);
        if (leavesData.leaves) setLeaves(leavesData.leaves);
        if (recData) setRecommendation(recData);
      } catch (err) {
        console.error("Error fetching leave data:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [includeRecommendation, userId]);

  useEffect(() => {
    if (!hasHrAccess) return;

    async function loadEmployees() {
      const { data } = await supabaseClient.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;

      const response = await fetch("/api/leaves/employees", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (response.ok) setEmployees(result.employees || []);
    }

    void loadEmployees();
  }, [hasHrAccess]);

  async function addLieuDays(event: React.FormEvent) {
    event.preventDefault();
    if (!lieuForm) return;
    setLieuSaving(true);
    setLieuMessage(null);
    try {
      const { data } = await supabaseClient.auth.getSession();
      const response = await fetch("/api/leaves/lieu", {
        method: "POST",
        headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}`, "Content-Type": "application/json" },
        body: JSON.stringify({ userId: lieuForm.userId, days: Number(lieuForm.days) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Failed to add lieu days.");
      const days = Number(lieuForm.days);
      const person = employees.find((employee) => employee.id === lieuForm.userId);
      setEmployees((current) => current.map((employee) => employee.id === lieuForm.userId ? { ...employee, lieu_leave_total: result.lieuLeaveTotal } : employee));
      if (lieuForm.userId === userId) {
        setBalance((current) => current ? { ...current, lieuLeaveTotal: current.lieuLeaveTotal + days, lieuLeaveRemaining: current.lieuLeaveRemaining + days } : current);
      }
      setLieuMessage(`Added ${days} lieu day${days === 1 ? "" : "s"} for ${person?.full_name || person?.email || "them"}.`);
      setLieuForm({ userId: "", days: "1" });
    } catch (lieuError) {
      setLieuMessage(lieuError instanceof Error ? lieuError.message : "Failed to add lieu days.");
    } finally {
      setLieuSaving(false);
    }
  }

  useEffect(() => {
    if (!showForm) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowForm(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showForm]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;
    const targetUserId = hasHrAccess && requestUserId ? requestUserId : userId;
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const start = new Date(formData.startDate);
      const end = new Date(formData.endDate);
      if (!canBackdate && formData.startDate < getLeaveToday()) { setError("Start date cannot be in the past"); setSubmitting(false); return; }
      if (end < start) { setError("End date must be after start date"); setSubmitting(false); return; }
      const { data: sessionData } = await supabaseClient.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) { setError("You must be signed in to submit a leave request"); return; }
      const response = await fetch("/api/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ userId: targetUserId, leaveType: formData.leaveType, startDate: formData.startDate, endDate: formData.endDate, reason: formData.reason }),
      });
      const data = await response.json();
      if (!response.ok) { setError(data.error || "Failed to submit leave request"); return; }
      setSuccess("Leave request submitted successfully!");
      setShowForm(false);
      setRequestUserId("");
      setFormData({ leaveType: "annual", startDate: "", endDate: "", reason: "" });
      const leavesRes = await fetch(`/api/leaves?userId=${userId}`);
      const leavesData = await leavesRes.json();
      if (leavesData.leaves) setLeaves(leavesData.leaves);
    } catch {
      setError("An unexpected error occurred");
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "approved": return "bg-emerald-100 text-emerald-700";
      case "rejected": return "bg-red-100 text-red-700";
      default: return "bg-amber-100 text-amber-700";
    }
  };

  const approvedAnnualLeaves = leaves.filter(
    (leave) => leave.status === "approved" && leave.leave_type === "annual",
  );
  const usedLeaveDays = balance?.annualLeaveUsed ?? 0;
  const usedLeaveAllowance = balance?.annualLeaveTotal ?? 0;
  const selectedEmployee = employees.find((employee) => employee.id === requestUserId);
  // Anyone can request maternity leave; the days count once it is approved.
  const canRequestMaternityLeave = true;
  // Filing for someone else shows their balance, not yours.
  const annualRemaining = requestUserId
    ? Math.max(0, Number(selectedEmployee?.annual_leave_total ?? 0) - Number(selectedEmployee?.annual_leave_used ?? 0))
    : balance?.annualLeaveRemaining ?? 30;
  const sickRemaining = requestUserId
    ? Math.max(0, Number(selectedEmployee?.sick_leave_total ?? 0) - Number(selectedEmployee?.sick_leave_used ?? 0))
    : balance?.sickLeaveRemaining ?? 90;
  // Lieu leave has no allowance: anyone can request it, and approved days are counted.
  const canRequestLieuLeave = true;

  const leaveTypeLabel: Record<LeaveRequest["leave_type"], string> = { annual: "Annual", sick: "Sick", unpaid: "Unpaid", maternity: "Maternity", lieu: "Lieu" };
  const leaveTypeDot: Record<LeaveRequest["leave_type"], string> = { annual: "bg-sky-500", sick: "bg-rose-500", unpaid: "bg-slate-400", maternity: "bg-fuchsia-500", lieu: "bg-amber-500" };
  const formatDay = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const pct = (part: number, whole: number) => (whole > 0 ? Math.min(100, Math.max(0, (part / whole) * 100)) : 0);

  const stats: { label: string; value: string; unit: string; foot: [string, string]; progress: number; bar: string; addLieu?: boolean }[] = [
    {
      label: "Annual leave",
      value: String(balance?.annualLeaveRemaining ?? 30),
      unit: "days left",
      foot: [`${balance?.annualLeaveUsed ?? 0} used`, `${balance?.annualLeaveTotal ?? 30} a year`],
      // The bar shows what is left, matching the figure above it.
      progress: pct(balance?.annualLeaveRemaining ?? 30, balance?.annualLeaveTotal ?? 30),
      bar: "bg-brand-olive",
    },
    {
      label: "Sick leave",
      value: String(balance?.sickLeaveRemaining ?? 90),
      unit: "days left",
      foot: [`${balance?.sickLeaveUsed ?? 0} used`, `${balance?.sickLeaveTotal ?? 90} a year`],
      progress: pct(balance?.sickLeaveRemaining ?? 90, balance?.sickLeaveTotal ?? 90),
      bar: "bg-brand-olive",
    },
    {
      label: "Lieu leave",
      value: String(balance?.lieuLeaveUsed ?? 0),
      unit: (balance?.lieuLeaveUsed ?? 0) === 1 ? "day approved" : "days approved",
      foot: ["Counted from approved lieu requests", ""],
      progress: 0,
      bar: "bg-brand-olive",
    },
    ...(balance && (balance.maternityLeaveEligible || balance.maternityLeaveUsed > 0)
      ? [
          {
            label: "Maternity leave",
            value: String(Math.max(0, 90 - balance.maternityLeaveUsed)),
            unit: "days left",
            foot: [`${balance.maternityLeaveUsed} used`, "90 in total"] as [string, string],
            progress: pct(Math.max(0, 90 - balance.maternityLeaveUsed), 90),
            bar: "bg-brand-olive",
          },
        ]
      : []),
    {
      label: "Used this year",
      value: String(usedLeaveDays),
      unit: usedLeaveDays === 1 ? "day" : "days",
      foot: [`${approvedAnnualLeaves.length} approved request${approvedAnnualLeaves.length === 1 ? "" : "s"}`, ""],
      progress: pct(usedLeaveDays, usedLeaveAllowance),
      bar: "bg-brand-olive",
    },
    ...(balance?.ticketAllowanceApplies === false
      ? []
      : [
          {
            label: "Ticket allowance",
            value: `${sharedFormatMoney((balance?.ticketPrice ?? 0))}`,
            unit: "",
            foot: ["", ""] as [string, string],
            progress: 0,
            bar: "bg-brand-olive",
          },
        ]),
  ];

  const label = "mb-1.5 block text-xs font-medium text-slate-600";
  const field = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";
  const th = "whitespace-nowrap border-b border-slate-200 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-900";
  const td = "border-b border-slate-100 px-4 py-3";

  // File a leave: side panel (opens even while balances are still loading).
  const drawer = (
    showForm &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 sm:p-6" onClick={(event) => event.target === event.currentTarget && setShowForm(false)}>
            <form onSubmit={handleSubmit} role="dialog" aria-label="File a leave" className="flex h-full w-full max-w-md flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[92vh] sm:rounded-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3.5">
                <h2 className="text-lg font-semibold text-slate-900">File a leave</h2>
                <button type="button" onClick={() => setShowForm(false)} aria-label="Close" className="rounded-lg p-1.5 text-slate-600 hover:bg-white/60">
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
                {hasHrAccess && (
                  <label className="block">
                    <span className={label}>File leave for</span>
                    <select value={requestUserId} onChange={(event) => setRequestUserId(event.target.value)} className={field}>
                      <option value="">Myself</option>
                      {employees
                        .filter((employee) => employee.id !== userId)
                        .map((employee) => (
                          <option key={employee.id} value={employee.id}>
                            {employee.full_name || employee.email || "Unnamed employee"}
                          </option>
                        ))}
                    </select>
                    <span className="mt-1 block text-xs text-slate-500">Leave approvers can file for someone else.</span>
                  </label>
                )}
                <label className="block">
                  <span className={label}>Leave type</span>
                  <select value={formData.leaveType} onChange={(e) => setFormData({ ...formData, leaveType: e.target.value as "annual" | "sick" | "unpaid" | "maternity" | "lieu" })} className={field}>
                    <option value="annual">Annual leave ({annualRemaining} days left)</option>
                    <option value="sick">Sick leave ({sickRemaining} days left)</option>
                    {canRequestLieuLeave && <option value="lieu">Lieu leave</option>}
                    <option value="unpaid">Unpaid leave</option>
                    {canRequestMaternityLeave && <option value="maternity">Maternity leave</option>}
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className={label}>From</span>
                    <input
                      type="date"
                      value={formData.startDate}
                      min={canBackdate ? undefined : getLeaveToday()}
                      onChange={(e) => setFormData({ ...formData, startDate: e.target.value, endDate: formData.endDate && formData.endDate < e.target.value ? e.target.value : formData.endDate })}
                      required
                      className={field}
                    />
                  </label>
                  <label className="block">
                    <span className={label}>To</span>
                    <input type="date" value={formData.endDate} min={formData.startDate || undefined} onChange={(e) => setFormData({ ...formData, endDate: e.target.value })} required className={field} />
                  </label>
                </div>
                <label className="block">
                  <span className={label}>Reason</span>
                  <textarea
                    value={formData.reason}
                    onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                    rows={4}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
                    placeholder="Optional"
                  />
                </label>
                {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
              </div>
              <div className="flex justify-end gap-3 border-t border-slate-200 px-5 py-3">
                <button type="button" onClick={() => setShowForm(false)} className="rounded-full border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
                  {submitting ? "Submitting..." : "Submit request"}
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )
  );

  if (loading) {
    return (
      <div className="space-y-4">
        {drawer}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-[124px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white" />
          ))}
        </div>
        <div className="h-48 animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Balances */}
      <div className={`grid gap-3 sm:grid-cols-2 ${stats.length > 5 ? "xl:grid-cols-3" : stats.length > 4 ? "xl:grid-cols-5" : "xl:grid-cols-4"}`}>
        {stats.map((stat) => (
          <div key={stat.label} className="portal-rise rounded-[24px] border border-[#ECEAE4] bg-white p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">{stat.label}</p>
            <p className="mt-2 text-[28px] font-semibold leading-none tracking-[-0.03em] text-[#111111]">
              {stat.value} {stat.unit && <span className="text-sm font-normal text-slate-500">{stat.unit}</span>}
            </p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#F1F0EC]">
              <div className={`h-full rounded-full ${stat.bar}`} style={{ width: `${stat.progress}%` }} />
            </div>
            <div className="mt-2 flex justify-between text-xs text-slate-500">
              <span>{stat.foot[0]}</span>
              <span>{stat.foot[1]}</span>
            </div>
            {stat.addLieu && (
              lieuForm ? (
                <form onSubmit={addLieuDays} className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                  <select value={lieuForm.userId} onChange={(event) => setLieuForm({ ...lieuForm, userId: event.target.value })} required className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs">
                    <option value="">Choose staff</option>
                    {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.full_name || employee.email}</option>)}
                  </select>
                  <div className="flex gap-2">
                    <input type="number" min={0.5} max={60} step={0.5} value={lieuForm.days} onChange={(event) => setLieuForm({ ...lieuForm, days: event.target.value })} required aria-label="Lieu days" className="h-9 w-16 shrink-0 rounded-lg border border-slate-300 px-2 text-xs" />
                    <button type="submit" disabled={lieuSaving} className="h-9 flex-1 whitespace-nowrap rounded-full bg-brand-brown px-3 text-xs font-semibold text-white disabled:opacity-50">{lieuSaving ? "Adding..." : "Add days"}</button>
                    <button type="button" onClick={() => setLieuForm(null)} className="shrink-0 rounded-full px-1 text-xs text-slate-500 hover:text-slate-800">Cancel</button>
                  </div>
                  {lieuMessage && <p className="text-xs text-slate-500">{lieuMessage}</p>}
                </form>
              ) : (
                <button type="button" onClick={() => { setLieuForm({ userId: "", days: "1" }); setLieuMessage(null); }} className="mt-3 text-xs font-semibold text-brand-olive hover:underline">
                  + Add lieu days
                </button>
              )
            )}
          </div>
        ))}
      </div>

      {/* AI Recommendation */}
      {includeRecommendation && recommendation && (
        <div className="rounded-[24px] border border-[#ECEAE4] bg-white p-5">
          <p className="text-sm font-semibold text-slate-900">Leave suggestion</p>
          <p className="mt-1 text-sm text-slate-600">{recommendation.recommendation}</p>
          <p className="mt-2 text-xs text-slate-500">
            Workload: {recommendation.workloadLevel} · {recommendation.pendingTaskCount} pending tasks
          </p>
        </div>
      )}

      {success && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{success}</p>}

      {/* Leave history */}
      <div className="overflow-hidden rounded-[24px] border border-[#ECEAE4] bg-white">
        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <h2 className="font-semibold text-slate-900">Leave history</h2>
          {!controlled && (
            <button type="button" onClick={() => setShowForm(true)} className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90">
              + File a leave
            </button>
          )}
        </div>
        {leaves.length === 0 ? (
          <p className="border-t border-slate-100 px-5 py-10 text-center text-sm text-slate-500">No leave requests yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <th className={th}>Type</th>
                  <th className={th}>Dates</th>
                  <th className={th}>Days</th>
                  <th className={`${th} min-w-[220px]`}>Reason</th>
                  <th className={th}>Requested</th>
                  <th className={th}>Status</th>
                </tr>
              </thead>
              <tbody>
                {leaves.map((leave) => (
                  <tr key={leave.id}>
                    <td className={`${td} whitespace-nowrap`}>
                      <span className="inline-flex items-center gap-1.5 text-slate-800">
                        <span className={`h-2 w-2 rounded-full ${leaveTypeDot[leave.leave_type] ?? "bg-slate-400"}`} />
                        {leaveTypeLabel[leave.leave_type] ?? leave.leave_type}
                      </span>
                    </td>
                    <td className={`${td} whitespace-nowrap text-slate-800`}>
                      {leave.start_date === leave.end_date ? formatDay(leave.start_date) : `${formatDay(leave.start_date)} to ${formatDay(leave.end_date)}`}
                    </td>
                    <td className={`${td} text-slate-700`}>{leave.days_count}</td>
                    <td className={`${td} text-slate-600`}>{leave.reason || <span className="text-slate-400">No reason given</span>}</td>
                    <td className={`${td} whitespace-nowrap text-slate-600`}>{formatDay(leave.created_at)}</td>
                    <td className={td}>
                      <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${getStatusBadge(leave.status)}`}>{leave.status.charAt(0).toUpperCase() + leave.status.slice(1)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {drawer}
    </div>
  );
}
