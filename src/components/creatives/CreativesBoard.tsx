"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import FilterPopover from "@/components/FilterPopover";
import CreativesListTable from "@/components/creatives/CreativesListTable";
import CreativesCalendar from "@/components/creatives/CreativesCalendar";
import ScrollMonths from "@/components/ScrollMonths";
import CreativeRequestDrawer from "@/components/creatives/CreativeRequestDrawer";
import RequestModal from "@/components/creatives/RequestModal";
import PostModal from "@/app/social-media/[id]/PostModal";
import { loadCreativeItems, loadUserNames } from "@/lib/creativesData";
import {
  CALENDAR_REQUEST_STATUSES,
  CREATIVE_STATUSES,
  CREATIVE_TYPES,
  creativePeriod,
  creativeTypeMeta,
  type CreativeItem,
  type RequestStatus,
} from "@/lib/creatives";

type Props = {
  /** One client's posts and requests; leave out for the all-clients calendar. */
  companyId?: string | null;
};

type Drawer = { item: CreativeItem | null; date: string | null } | null;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ALL_PLATFORMS = ["instagram", "facebook", "tiktok", "linkedin", "x", "youtube", "whatsapp", "pinterest"];

/** Social media posts plus team requests, as a calendar or a list, laid out like the Social Media content calendar. */
export default function CreativesBoard({ companyId = null }: Props) {
  const searchParams = useSearchParams();
  const [items, setItems] = useState<CreativeItem[]>([]);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"calendar" | "list">("calendar");
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  // Empty selections mean every type, every client and every status, as on the Social Media calendar.
  const [types, setTypes] = useState<string[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [clients, setClients] = useState<string[]>([]);
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [post, setPost] = useState<CreativeItem | null>(null);
  const [requestOpen, setRequestOpen] = useState<CreativeItem | null>(null);

  const load = useCallback(async () => {
    const [{ items: loaded, error: loadError }, names] = await Promise.all([loadCreativeItems({ companyId }), loadUserNames()]);
    // The calendar shows social posts and approved requests; Open and Rejected requests stay under Requests.
    // Approved requests show where they are in the creative flow (Shoot to Live), like posts.
    setItems(
      loaded
        .filter((item) => item.kind === "social" || CALENDAR_REQUEST_STATUSES.includes(item.status as RequestStatus))
        .map((item) => (item.kind === "social" ? item : { ...item, status: item.stage ?? "production" })),
    );
    setError(loadError);
    setOwners(names);
    setLoading(false);
  }, [companyId]);

  useEffect(() => {
     
    void load();
  }, [load]);

  // ?add=1 opens Add request.
  useEffect(() => {
    if (!loading && searchParams.get("add") === "1") setDrawer({ item: null, date: null });
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  const period = useMemo(() => creativePeriod(), []);
  const periodItems = useMemo(() => items.filter((item) => item.date && item.date >= period.startKey && item.date <= period.endKey), [items, period]);

  const visible = useMemo(
    () =>
      items.filter(
        (item) =>
          (!statuses.length || statuses.includes(item.status)) &&
          (!types.length || types.includes(creativeTypeMeta(item.type).value)) &&
          (!clients.length || (item.companyId && clients.includes(item.companyId))),
      ),
    [items, statuses, types, clients],
  );

  const typeOptions = CREATIVE_TYPES.map((type) => ({ value: type.value, label: type.label, dot: type.dot, count: items.filter((item) => item.type === type.value).length }));
  // Social media has no Completed stage, so it is left out of the cards and the filter.
  const boardStatuses = CREATIVE_STATUSES.filter((status) => !["completed", "open", "approved", "in_progress", "rejected"].includes(status.value));
  const monthKey = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
  // The list shows the month picked in the header, like the calendar.
  const listItems = useMemo(() => visible.filter((item) => item.date?.startsWith(monthKey)), [visible, monthKey]);
  const statusOptions = boardStatuses.map((status) => ({ value: status.value, label: status.label, dot: status.dot, count: items.filter((item) => item.status === status.value).length }));
  const clientOptions = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    items.forEach((item) => {
      if (!item.companyId) return;
      const entry = map.get(item.companyId) ?? { label: item.companyName, count: 0 };
      entry.count += 1;
      map.set(item.companyId, entry);
    });
    return [...map.entries()].map(([value, entry]) => ({ value, ...entry })).sort((a, b) => a.label.localeCompare(b.label));
  }, [items]);

  const hasFilters = types.length > 0 || statuses.length > 0 || clients.length > 0;

  function open(item: CreativeItem) {
    // Posts open the post window; approved requests open the same window with the brief.
    if (item.kind === "social") setPost(item);
    else setRequestOpen(item);
  }

  const formatPeriodDate = (date: Date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const periodLine = (
    <p className="text-sm text-slate-500">
      Period {formatPeriodDate(period.start)} to {formatPeriodDate(period.end)}:{" "}
      <strong className="text-slate-800">
        {periodItems.length} {periodItems.length === 1 ? "creative" : "creatives"}
      </strong>
      . Social media posts plus the team&apos;s requests.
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
        {boardStatuses.map((status) => {
          const count = periodItems.filter((item) => item.status === status.value).length;
          const active = statuses.length === 1 && statuses[0] === status.value;
          return (
            <button
              key={status.value}
              type="button"
              onClick={() => setStatuses(active ? [] : [status.value])}
              className={`inline-flex items-center gap-2 rounded-full border bg-white py-1 pl-3 pr-1.5 text-left transition-colors ${active ? `${status.ring} ring-1 ring-inset` : "border-slate-200 hover:border-slate-300"}`}
            >
              <span className="flex items-center gap-1.5 whitespace-nowrap text-[13px] text-slate-700">
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${status.dot}`} />
                {status.label}
              </span>
              <span className={`min-w-[1.375rem] rounded-full px-1.5 text-center text-[11px] font-semibold leading-[1.375rem] ${status.count}`}>{count}</span>
            </button>
          );
        })}
      </div>

      {/* Filters and actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {!companyId && <FilterPopover label="All clients" noun="client" options={clientOptions} selected={clients} onChange={setClients} searchable />}
          <FilterPopover label="All types" noun="type" options={typeOptions} selected={types} onChange={setTypes} />
          {/* The all-clients calendar filters by status with the cards above. */}
          {companyId && <FilterPopover label="All statuses" noun="status" options={statusOptions} selected={statuses} onChange={setStatuses} />}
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
          onClick={() => setDrawer({ item: null, date: null })}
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
        <ScrollMonths month={month} render={(m) => <CreativesCalendar month={m} items={visible} showClient={!companyId} onOpen={open} onAdd={(date) => setDrawer({ item: null, date })} />} />
      ) : (
        <CreativesListTable
          items={listItems}
          owners={owners}
          showClient={!companyId}
          onOpen={open}
          emptyText={items.length === 0 ? "No creatives yet." : hasFilters ? "Nothing matches these filters this month." : "Nothing scheduled this month."}
        />
      )}

      {requestOpen && (
        <RequestModal
          item={requestOpen}
          onClose={() => setRequestOpen(null)}
          onSaved={() => {
            setRequestOpen(null);
            void load();
          }}
        />
      )}

      {drawer && (
        <CreativeRequestDrawer
          request={drawer.item}
          companyId={companyId}
          date={drawer.date}
          onClose={() => setDrawer(null)}
          onSaved={() => {
            setDrawer(null);
            void load();
          }}
        />
      )}

      {post && (
        <PostModal
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          post={post.raw as any}
          projectId={post.socialProjectId ?? ""}
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          projectInfo={post.raw.project as any}
          availablePlatforms={ALL_PLATFORMS}
          onClose={() => setPost(null)}
          onSaved={() => {
            setPost(null);
            void load();
          }}
        />
      )}
    </div>
  );
}
