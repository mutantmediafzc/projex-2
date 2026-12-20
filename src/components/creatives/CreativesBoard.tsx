"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import SearchSelect from "@/components/SearchSelect";
import CreativesCalendar from "@/components/creatives/CreativesCalendar";
import CreativeRequestDrawer from "@/components/creatives/CreativeRequestDrawer";
import {
  CREATIVE_SELECT,
  CREATIVE_STATUSES,
  CREATIVE_TYPES,
  creativeReference,
  creativeStatusMeta,
  creativeTypeMeta,
  formatCreativeDate,
  isCreativeOverdue,
  normaliseCreative,
  type CreativeRequest,
} from "@/lib/creatives";

type Props = {
  /** One client's requests; leave out for every client. */
  companyId?: string | null;
};

type Drawer = { request: CreativeRequest | null; date: string | null } | null;

/** Creative requests as a calendar or a list, with filters and the add/edit drawer. */
export default function CreativesBoard({ companyId = null }: Props) {
  const searchParams = useSearchParams();
  const [requests, setRequests] = useState<CreativeRequest[]>([]);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"calendar" | "list">("calendar");
  const [type, setType] = useState<string>("all");
  const [status, setStatus] = useState<string>("open");
  const [client, setClient] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<Drawer>(null);

  const load = useCallback(async () => {
    let query = supabaseClient.from("creative_briefs").select(CREATIVE_SELECT).order("final_due", { ascending: true });
    if (companyId) query = query.eq("company_id", companyId);
    const [requestsRes, usersRes] = await Promise.all([query, supabaseClient.from("users").select("id, full_name, email")]);
    if (requestsRes.error) setError(requestsRes.error.message);
    setRequests(((requestsRes.data ?? []) as Record<string, unknown>[]).map(normaliseCreative));
    const names: Record<string, string> = {};
    ((usersRes.data ?? []) as { id: string; full_name: string | null; email: string | null }[]).forEach((user) => {
      names[user.id] = user.full_name || user.email || "Unknown";
    });
    setOwners(names);
    setLoading(false);
  }, [companyId]);

  useEffect(() => {
     
    void load();
  }, [load]);

  // Opens a request from a link (?request=<id>) or the add drawer (?add=1).
  useEffect(() => {
    if (loading) return;
    const id = searchParams.get("request");
    const found = id ? requests.find((request) => request.id === id) : null;
     
    if (found) setDrawer({ request: found, date: null });
    else if (searchParams.get("add") === "1") setDrawer({ request: null, date: null });
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  const clients = useMemo(() => [...new Set(requests.map((request) => request.company?.name).filter(Boolean) as string[])].sort(), [requests]);

  const visible = useMemo(
    () =>
      requests.filter(
        (request) =>
          (type === "all" || request.request_type === type) &&
          (status === "all" || (status === "open" ? request.status !== "completed" : request.status === status)) &&
          (!client || request.company?.name === client),
      ),
    [requests, type, status, client],
  );

  function saved(request: CreativeRequest) {
    setRequests((current) => {
      const others = current.filter((item) => item.id !== request.id);
      if (companyId && request.company_id !== companyId) return others;
      return [...others, request].sort((a, b) => a.final_due.localeCompare(b.final_due));
    });
    setDrawer(null);
  }

  const select = "h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";
  const th = "whitespace-nowrap border-b border-slate-200 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-900";
  const td = "border-b border-slate-100 px-4 py-2.5";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-slate-300 p-0.5">
            {(["calendar", "list"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setView(option)}
                className={`no-lift rounded-full px-3 py-1 text-sm font-semibold capitalize ${view === option ? "bg-brand-brown text-white" : "text-slate-600 hover:text-slate-900"}`}
              >
                {option}
              </button>
            ))}
          </div>
          {!companyId && (
            <div className="w-56">
              <SearchSelect
                value={client}
                options={clients}
                onChange={setClient}
                allowCustom={false}
                placeholder="Search clients"
                emptyLabel="All clients"
                ariaLabel="Client"
                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 pr-8 text-sm text-slate-900 placeholder-slate-700 focus:border-brand-olive focus:outline-none"
              />
            </div>
          )}
          <select value={type} onChange={(event) => setType(event.target.value)} className={select} aria-label="Type">
            <option value="all">All types</option>
            {CREATIVE_TYPES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select value={status} onChange={(event) => setStatus(event.target.value)} className={select} aria-label="Status">
            <option value="open">Open (not completed)</option>
            <option value="all">All statuses</option>
            {CREATIVE_STATUSES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {(client || type !== "all" || status !== "open") && (
            <button
              type="button"
              onClick={() => {
                setClient(null);
                setType("all");
                setStatus("open");
              }}
              className="no-lift text-sm font-semibold text-brand-olive hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setDrawer({ request: null, date: null })}
          className="inline-flex items-center gap-2 rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
        >
          + Add request
        </button>
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {loading ? (
        <div className="h-96 animate-pulse rounded-2xl bg-slate-100" />
      ) : view === "calendar" ? (
        <CreativesCalendar requests={visible} showClient={!companyId} onOpen={(request) => setDrawer({ request, date: null })} onAdd={(date) => setDrawer({ request: null, date })} />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <th className={th}>Request</th>
                  {!companyId && <th className={th}>Client</th>}
                  <th className={th}>Type</th>
                  <th className={th}>Status</th>
                  <th className={th}>First draft</th>
                  <th className={th}>Final due</th>
                  <th className={th}>Owner</th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-sm text-slate-500">
                      {requests.length === 0 ? "No creative requests yet." : "No requests match these filters."}
                    </td>
                  </tr>
                ) : (
                  visible.map((request) => {
                    const statusMeta = creativeStatusMeta(request.status);
                    const typeMeta = creativeTypeMeta(request.request_type);
                    const overdue = isCreativeOverdue(request);
                    return (
                      <tr key={request.id} onClick={() => setDrawer({ request, date: null })} className="group cursor-pointer hover:bg-slate-50">
                        <td className={td}>
                          <span className="block font-medium text-slate-900 group-hover:text-brand-olive group-hover:underline">{request.title}</span>
                          <span className="block text-xs text-slate-500">
                            {creativeReference(request)}
                            {request.project ? ` · ${request.project.name}` : ""}
                          </span>
                        </td>
                        {!companyId && <td className={`${td} whitespace-nowrap text-slate-700`}>{request.company?.name}</td>}
                        <td className={`${td} whitespace-nowrap text-slate-700`}>
                          <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${typeMeta.dot}`} />
                          {typeMeta.label}
                        </td>
                        <td className={td}>
                          <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${statusMeta.pill}`}>{statusMeta.label}</span>
                        </td>
                        <td className={`${td} whitespace-nowrap text-slate-700`}>{request.draft_due ? formatCreativeDate(request.draft_due) : <span className="text-slate-400">Not set</span>}</td>
                        <td className={`${td} whitespace-nowrap ${overdue ? "font-semibold text-rose-600" : "text-slate-700"}`}>
                          {formatCreativeDate(request.final_due)}
                          {overdue ? " · overdue" : ""}
                        </td>
                        <td className={`${td} whitespace-nowrap text-slate-700`}>{request.owner_id ? owners[request.owner_id] ?? "Unknown" : "Not set"}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {drawer && (
        <CreativeRequestDrawer
          request={drawer.request}
          companyId={companyId}
          date={drawer.date}
          onClose={() => setDrawer(null)}
          onSaved={saved}
          onDeleted={(id) => {
            setRequests((current) => current.filter((item) => item.id !== id));
            setDrawer(null);
          }}
        />
      )}
    </div>
  );
}
