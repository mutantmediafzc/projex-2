"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import FilterPopover from "@/components/FilterPopover";
import CreativesCalendar from "@/components/creatives/CreativesCalendar";
import CreativeRequestDrawer from "@/components/creatives/CreativeRequestDrawer";
import {
  CREATIVE_SELECT,
  CREATIVE_STATUSES,
  CREATIVE_TYPES,
  creativePeriod,
  creativeReference,
  creativeStatusMeta,
  creativeTypeMeta,
  formatCreativeDate,
  isCreativeOverdue,
  normaliseCreative,
  type CreativeRequest,
} from "@/lib/creatives";

type Props = {
  /** One client's requests; leave out for the all-clients calendar. */
  companyId?: string | null;
};

type Drawer = { request: CreativeRequest | null; date: string | null } | null;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Creative requests as a calendar or a list, laid out like the Social Media content calendar. */
export default function CreativesBoard({ companyId = null }: Props) {
  const searchParams = useSearchParams();
  const [requests, setRequests] = useState<CreativeRequest[]>([]);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"calendar" | "list">("calendar");
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  // Empty selections mean: every type, every client, and open (not completed) requests.
  const [types, setTypes] = useState<string[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [clients, setClients] = useState<string[]>([]);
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

  const period = useMemo(() => creativePeriod(), []);
  const periodRequests = useMemo(() => requests.filter((request) => request.final_due >= period.startKey && request.final_due <= period.endKey), [requests, period]);

  const matchesStatus = useCallback((request: CreativeRequest) => (statuses.length ? statuses.includes(request.status) : request.status !== "completed"), [statuses]);

  const visible = useMemo(
    () =>
      requests.filter(
        (request) =>
          matchesStatus(request) &&
          (!types.length || types.includes(request.request_type)) &&
          (!clients.length || clients.includes(request.company_id)),
      ),
    [requests, matchesStatus, types, clients],
  );

  const typeOptions = CREATIVE_TYPES.map((type) => ({ value: type.value, label: type.label, dot: type.dot, count: requests.filter((request) => request.request_type === type.value).length }));
  const statusOptions = CREATIVE_STATUSES.map((status) => ({ value: status.value, label: status.label, dot: status.dot, count: requests.filter((request) => request.status === status.value).length }));
  const clientOptions = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    requests.forEach((request) => {
      if (!request.company) return;
      const entry = map.get(request.company_id) ?? { label: request.company.name, count: 0 };
      entry.count += 1;
      map.set(request.company_id, entry);
    });
    return [...map.entries()].map(([value, entry]) => ({ value, ...entry })).sort((a, b) => a.label.localeCompare(b.label));
  }, [requests]);

  const hasFilters = types.length > 0 || statuses.length > 0 || clients.length > 0;

  function saved(request: CreativeRequest) {
    setRequests((current) => {
      const others = current.filter((item) => item.id !== request.id);
      if (companyId && request.company_id !== companyId) return others;
      return [...others, request].sort((a, b) => a.final_due.localeCompare(b.final_due));
    });
    setDrawer(null);
  }

  const formatPeriodDate = (date: Date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const periodLine = (
    <p className="text-sm text-slate-500">
      Period {formatPeriodDate(period.start)} to {formatPeriodDate(period.end)}:{" "}
      <strong className="text-slate-800">
        {periodRequests.length} {periodRequests.length === 1 ? "request" : "requests"}
      </strong>{" "}
      due. Requests sit on their final deadline.
    </p>
  );

  const viewButton = (mode: "calendar" | "list", label: string) => (
    <button
      type="button"
      onClick={() => setView(mode)}
      className={`px-3 py-1.5 text-sm font-medium ${view === mode ? "bg-brand-olive text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
    >
      {label}
    </button>
  );

  const th = "whitespace-nowrap border-b border-slate-200 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-900";
  const td = "border-b border-slate-100 px-4 py-2.5";

  return (
    <div className="space-y-4">
      {/* Title row */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        {companyId ? (
          <div>
            <h2 className="text-xl font-semibold text-slate-900">Creative calendar</h2>
            {periodLine}
          </div>
        ) : (
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/creatives" aria-label="Back to Creatives" className="rounded-lg p-1.5 text-brand-olive hover:bg-brand-olive-tint">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M9 14 4 9l5-5" />
                <path d="M4 9h11a5 5 0 0 1 0 10h-3" />
              </svg>
            </Link>
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">All clients calendar</h1>
              {periodLine}
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))}
            aria-label="Previous month"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
          >
            ←
          </button>
          <span className="min-w-[150px] text-center text-base font-semibold text-slate-900">
            {MONTHS[month.getMonth()]} {month.getFullYear()}
          </span>
          <button
            type="button"
            onClick={() => setMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))}
            aria-label="Next month"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
          >
            →
          </button>
          <button
            type="button"
            onClick={() => {
              const now = new Date();
              setMonth(new Date(now.getFullYear(), now.getMonth(), 1));
            }}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Today
          </button>
          <div className="ml-1 flex overflow-hidden rounded-lg border border-slate-300">
            {viewButton("calendar", "Calendar")}
            {viewButton("list", "List")}
          </div>
        </div>
      </div>

      {/* One card per status for the current period; clicking a card filters the calendar */}
      <div className="flex flex-wrap gap-2">
        {CREATIVE_STATUSES.map((status) => {
          const count = periodRequests.filter((request) => request.status === status.value).length;
          const active = statuses.length === 1 && statuses[0] === status.value;
          return (
            <button
              key={status.value}
              type="button"
              onClick={() => setStatuses(active ? [] : [status.value])}
              className={`inline-flex items-center gap-3 rounded-2xl border bg-white px-3.5 py-2.5 text-left transition-colors ${
                active ? `${status.ring} ring-1 ring-inset` : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <span className="flex items-center gap-2 whitespace-nowrap text-sm text-slate-700">
                <span className={`h-2 w-2 shrink-0 rounded-full ${status.dot}`} />
                {status.label}
              </span>
              <span className={`rounded-full px-2 py-0.5 text-sm font-semibold ${status.count}`}>{count}</span>
            </button>
          );
        })}
      </div>

      {/* Filters and actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {!companyId && <FilterPopover label="All clients" noun="client" options={clientOptions} selected={clients} onChange={setClients} searchable />}
          <FilterPopover label="All types" noun="type" options={typeOptions} selected={types} onChange={setTypes} />
          <FilterPopover label="Open" noun="status" options={statusOptions} selected={statuses} onChange={setStatuses} />
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setTypes([]);
                setStatuses([]);
                setClients([]);
              }}
              className="text-sm font-semibold text-brand-olive hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setDrawer({ request: null, date: null })}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-brown px-4 text-sm font-semibold text-white hover:opacity-90"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
          New request
        </button>
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {loading ? (
        <div className="h-96 animate-pulse rounded-2xl bg-slate-100" />
      ) : view === "calendar" ? (
        <CreativesCalendar month={month} requests={visible} showClient={!companyId} onOpen={(request) => setDrawer({ request, date: null })} onAdd={(date) => setDrawer({ request: null, date })} />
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
