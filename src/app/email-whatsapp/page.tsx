"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import EmailWhatsAppCampaigns from "@/components/EmailWhatsAppCampaigns";

type ClientProject = {
  id: string;
  name: string;
  status: string | null;
  company_name: string | null;
};

type ScheduledCampaign = {
  id: string;
  project_id: string;
  campaign_type: "email" | "whatsapp";
  status: "not_due" | "in_progress" | "scheduled" | "published";
  scheduled_date: string | null;
  scheduled_time: string | null;
  title: string;
};

const ASSIGNMENT_COLUMNS = [
  "project_manager_ids",
  "account_manager_ids",
  "creative_team_lead_ids",
  "creative_ids",
  "videographer_ids",
  "social_media_specialist_ids",
  "performance_marketer_ids",
  "email_whatsapp_specialist_ids",
  "website_blogs_specialist_ids",
  "content_creator_ids",
  "production_traffic_coordinator_ids",
] as const;

const STATUS_LABELS: Record<ScheduledCampaign["status"], { label: string; className: string }> = {
  not_due: { label: "Not Due", className: "bg-slate-100 text-slate-700" },
  in_progress: { label: "In Progress", className: "bg-amber-100 text-amber-700" },
  scheduled: { label: "Scheduled", className: "bg-blue-100 text-blue-700" },
  published: { label: "Published", className: "bg-emerald-100 text-emerald-700" },
};

function formatScheduleDate(date: string | null, time: string | null) {
  if (!date) return "No date";
  const parsed = new Date(`${date}T00:00:00`);
  const day = Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  return time ? `${day}, ${time}` : day;
}

function EmailWhatsAppContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const selectedClientId = searchParams.get("client") ?? "";
  const { role, userId, loading: roleLoading } = useUserRole();
  const isAdmin = role === "admin";

  const [clients, setClients] = useState<ClientProject[]>([]);
  const [campaigns, setCampaigns] = useState<ScheduledCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<"all" | "email" | "whatsapp">("all");
  const [statusFilter, setStatusFilter] = useState<"open" | "all" | ScheduledCampaign["status"]>("open");

  useEffect(() => {
    if (roleLoading) return;
    let mounted = true;

    async function load() {
      setLoading(true);
      setError(null);
      const { data, error: projectError } = await supabaseClient
        .from("social_projects")
        .select(`id, name, status, company:companies(name), ${ASSIGNMENT_COLUMNS.join(", ")}`)
        .eq("service", "social")
        .order("name", { ascending: true });

      if (!mounted) return;
      if (projectError) {
        setError(projectError.message);
        setLoading(false);
        return;
      }

      const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
      const accessible = rows.filter((row) => {
        if (isAdmin) return true;
        if (!userId) return false;
        return ASSIGNMENT_COLUMNS.some((column) => {
          const ids = row[column];
          return Array.isArray(ids) && ids.includes(userId);
        });
      });

      const nextClients: ClientProject[] = accessible.map((row) => {
        const company = Array.isArray(row.company) ? row.company[0] : row.company;
        return {
          id: row.id as string,
          name: row.name as string,
          status: (row.status as string | null) ?? null,
          company_name: (company as { name?: string | null } | null)?.name ?? null,
        };
      });
      setClients(nextClients);

      const ids = nextClients.map((client) => client.id);
      if (ids.length === 0) {
        setCampaigns([]);
        setLoading(false);
        return;
      }

      const { data: campaignRows, error: campaignError } = await supabaseClient
        .from("email_campaigns")
        .select("id, project_id, campaign_type, status, scheduled_date, scheduled_time, title")
        .in("project_id", ids)
        .order("scheduled_date", { ascending: true, nullsFirst: false });

      if (!mounted) return;
      if (campaignError) setError(campaignError.message);
      setCampaigns((campaignRows ?? []) as ScheduledCampaign[]);
      setLoading(false);
    }

    void load();
    return () => {
      mounted = false;
    };
  }, [roleLoading, isAdmin, userId, selectedClientId]);

  const clientNames = useMemo(
    () => new Map(clients.map((client) => [client.id, client.company_name || client.name])),
    [clients],
  );

  const visibleCampaigns = useMemo(
    () =>
      campaigns.filter((campaign) => {
        if (typeFilter !== "all" && campaign.campaign_type !== typeFilter) return false;
        if (statusFilter === "open") return campaign.status !== "published";
        if (statusFilter !== "all" && campaign.status !== statusFilter) return false;
        return true;
      }),
    [campaigns, typeFilter, statusFilter],
  );

  const selectedClient = clients.find((client) => client.id === selectedClientId) ?? null;

  function selectClient(id: string) {
    router.push(id ? `/email-whatsapp?client=${id}` : "/email-whatsapp");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Email &amp; WhatsApp</h1>
          <p className="mt-1 text-sm text-slate-500">
            The schedule of client emails and WhatsApp messages across every client.
          </p>
        </div>
        <select
          value={selectedClientId}
          onChange={(event) => selectClient(event.target.value)}
          className="h-9 min-w-56 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm focus:border-brand-olive focus:outline-none"
          aria-label="Client"
        >
          <option value="">All clients</option>
          {clients.map((client) => (
            <option key={client.id} value={client.id}>
              {client.company_name && client.company_name !== client.name
                ? `${client.company_name} (${client.name})`
                : client.name}
            </option>
          ))}
        </select>
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {selectedClient ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
          <EmailWhatsAppCampaigns projectId={selectedClient.id} />
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
            {(["all", "email", "whatsapp"] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setTypeFilter(type)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  typeFilter === type ? "bg-brand-olive text-brand-cream" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {type === "all" ? "All" : type === "email" ? "Email" : "WhatsApp"}
              </button>
            ))}
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
              className="ml-auto h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-900"
              aria-label="Status"
            >
              <option value="open">Not yet published</option>
              <option value="all">All statuses</option>
              <option value="not_due">Not Due</option>
              <option value="in_progress">In Progress</option>
              <option value="scheduled">Scheduled</option>
              <option value="published">Published</option>
            </select>
          </div>

          {loading ? (
            <div className="space-y-2 p-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-9 animate-pulse rounded-lg bg-slate-100" />
              ))}
            </div>
          ) : visibleCampaigns.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500">
              No emails or WhatsApp messages match. Pick a client above to add one.
            </p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="text-[11px] uppercase tracking-wide text-slate-500">
                <tr className="border-b border-slate-100">
                  <th className="px-4 py-2 font-semibold">Date</th>
                  <th className="px-4 py-2 font-semibold">Client</th>
                  <th className="px-4 py-2 font-semibold">Channel</th>
                  <th className="px-4 py-2 font-semibold">Title</th>
                  <th className="px-4 py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {visibleCampaigns.map((campaign) => (
                  <tr
                    key={campaign.id}
                    onClick={() => selectClient(campaign.project_id)}
                    className="cursor-pointer border-b border-slate-50 hover:bg-brand-cream/60"
                  >
                    <td className="whitespace-nowrap px-4 py-2 text-slate-700">
                      {formatScheduleDate(campaign.scheduled_date, campaign.scheduled_time)}
                    </td>
                    <td className="px-4 py-2 text-slate-900">{clientNames.get(campaign.project_id) ?? "Unknown client"}</td>
                    <td className="px-4 py-2 text-slate-700">{campaign.campaign_type === "email" ? "Email" : "WhatsApp"}</td>
                    <td className="px-4 py-2 text-slate-900">{campaign.title}</td>
                    <td className="px-4 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_LABELS[campaign.status]?.className ?? ""}`}>
                        {STATUS_LABELS[campaign.status]?.label ?? campaign.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

export default function EmailWhatsAppPage() {
  return (
    <Suspense fallback={null}>
      <EmailWhatsAppContent />
    </Suspense>
  );
}
