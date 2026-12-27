"use client";

import { useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { monthLabel, shiftMonth, socialReportTitle } from "@/lib/socialStrategy";

type ReportRow = { month: string; title: string | null; status: "draft" | "published"; generated_at: string | null };

const thisMonth = () => {
  const d = new Date(Date.now() + 4 * 3_600_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

/** Reports tab: one social media report per month, figures pulled from the connected accounts, written up by Claude. */
export default function SocialReports({ projectId, clientName }: { projectId: string; clientName: string }) {
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [pulled, setPulled] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [{ data: reports }, { data: metrics }] = await Promise.all([
        supabaseClient.from("social_monthly_reports").select("month, title, status, generated_at").eq("project_id", projectId),
        fetchPulled(projectId),
      ]);
      if (!alive) return;
      setRows((reports ?? []) as ReportRow[]);
      setPulled(new Set(metrics));
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [projectId]);

  // The last six months, newest first, plus any older month that already has a report.
  const months = [...new Set([...Array.from({ length: 6 }, (_, i) => shiftMonth(thisMonth(), -i)), ...rows.map((r) => r.month.slice(0, 7))])].sort().reverse();

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">Reports</h2>
        <p className="text-sm text-slate-500">Each month&apos;s figures from the connected accounts, against last month and the strategy&apos;s targets, with the written summary. Publish one to share it on the client&apos;s link.</p>
      </div>
      {loading ? (
        <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {months.map((month) => {
            const row = rows.find((r) => r.month.slice(0, 7) === month);
            const status = row?.status === "published" ? "Published to client" : row?.generated_at ? "Written, not shared" : pulled.has(month) ? "Figures pulled" : "Not started";
            const tone = row?.status === "published" ? "bg-green-50 text-green-700" : row?.generated_at ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-600";
            return (
              <div key={month} className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-4 last:border-b-0">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900">{row?.title || socialReportTitle(clientName, month)}</p>
                  <p className="text-xs text-slate-500">{monthLabel(month)}</p>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}>{status}</span>
                <a href={`/social-media/${projectId}/report/${month}`} className="text-sm font-semibold text-brand-olive hover:underline">
                  Open report
                </a>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

async function fetchPulled(projectId: string) {
  const { data: s } = await supabaseClient.auth.getSession();
  const res = await fetch(`/api/social-media/${projectId}/report?months=1`, { headers: { Authorization: `Bearer ${s.session?.access_token ?? ""}` } }).catch(() => null);
  const body = res?.ok ? ((await res.json().catch(() => null)) as { months?: string[] } | null) : null;
  return { data: body?.months ?? [] };
}
