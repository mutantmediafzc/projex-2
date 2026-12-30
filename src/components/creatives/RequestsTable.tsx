"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import UserAvatar, { useUserAvatars } from "@/components/UserAvatar";
import { loadUserNames } from "@/lib/creativesData";
import { DONE_STATUSES, creativeStatusMeta, creativeTypeMeta, isCreativeOverdue, todayKey, type CreativeItem } from "@/lib/creatives";

type Filter = "open" | "overdue" | "done" | "all";

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function requesterId(item: CreativeItem) {
  return ((item.raw.created_by as string | null) ?? (item.brief?.created_by_user_id as string | null | undefined) ?? null) || null;
}

function requestedOn(item: CreativeItem) {
  return (item.raw.created_at as string | null) ?? null;
}

/** Creatives > Requests: every request the team has made, newest first, so production can monitor them. */
export default function RequestsTable({
  items,
  loading,
  search,
  types,
  onOpen,
}: {
  items: CreativeItem[];
  loading: boolean;
  search: string;
  types: string[];
  onOpen: (item: CreativeItem) => void;
}) {
  const [filter, setFilter] = useState<Filter>("open");
  const [names, setNames] = useState<Record<string, string>>({});
  const avatars = useUserAvatars();

  useEffect(() => {
    void loadUserNames().then(setNames);
  }, []);

  const requests = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items
      .filter((item) => item.isRequest)
      .filter((item) => !types.length || types.includes(creativeTypeMeta(item.type).value))
      .filter(
        (item) =>
          !term ||
          item.title.toLowerCase().includes(term) ||
          item.companyName.toLowerCase().includes(term) ||
          (item.reference ?? "").toLowerCase().includes(term),
      )
      .sort((a, b) => (requestedOn(b) ?? "").localeCompare(requestedOn(a) ?? ""));
  }, [items, search, types]);

  const counts = useMemo(() => {
    const result: Record<Filter, number> = { open: 0, overdue: 0, done: 0, all: requests.length };
    requests.forEach((item) => {
      if (DONE_STATUSES.includes(item.status)) result.done += 1;
      else result.open += 1;
      if (isCreativeOverdue(item)) result.overdue += 1;
    });
    return result;
  }, [requests]);

  const visible = requests.filter((item) => {
    if (filter === "open") return !DONE_STATUSES.includes(item.status);
    if (filter === "overdue") return isCreativeOverdue(item);
    if (filter === "done") return DONE_STATUSES.includes(item.status);
    return true;
  });

  const today = todayKey();
  const th = "whitespace-nowrap border-b border-slate-200 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-900";
  const td = "border-b border-slate-100 px-4 py-2.5";

  const person = (id: string | null) =>
    id ? (
      <span className="inline-flex items-center gap-2 whitespace-nowrap">
        <UserAvatar name={names[id]} url={avatars[id]} size="h-6 w-6 text-[10px]" />
        {names[id] ?? "Unknown"}
      </span>
    ) : (
      <span className="text-slate-400">Not set</span>
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ["open", "Open"],
            ["overdue", "Overdue"],
            ["done", "Done"],
            ["all", "All"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${
              filter === key ? "border-brand-olive bg-brand-olive text-white" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"
            }`}
          >
            {label} <span className={filter === key ? "text-white/80" : key === "overdue" && counts.overdue ? "text-rose-600" : "text-slate-400"}>{loading ? "" : counts[key]}</span>
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className={`${th} min-w-[260px]`}>Request</th>
                <th className={th}>Status</th>
                <th className={th}>Client</th>
                <th className={th}>Type</th>
                <th className={th}>Requested by</th>
                <th className={th}>Assigned to</th>
                <th className={th}>Draft due</th>
                <th className={th}>Final due</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 6 }).map((_, index) => (
                  <tr key={index}>
                    <td colSpan={8} className="border-b border-slate-100 px-4 py-3">
                      <div className="h-4 w-1/2 animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : visible.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-slate-500">
                    No requests here.
                  </td>
                </tr>
              ) : (
                visible.map((item) => {
                  const type = creativeTypeMeta(item.type);
                  const status = creativeStatusMeta(item.status);
                  const overdue = isCreativeOverdue(item);
                  const draftLate = !!item.draftDue && item.draftDue < today && (item.status === "open" || item.status === "approved");
                  const created = requestedOn(item);
                  return (
                    <tr key={item.key} onClick={() => onOpen(item)} className="cursor-pointer hover:bg-slate-50">
                      <td className={td}>
                        <span className="block font-medium text-slate-900 hover:text-brand-olive hover:underline">{item.title}</span>
                        <span className="block text-xs text-slate-500">
                          {[item.reference, created ? `Requested ${formatDate(created)}` : null].filter(Boolean).join(" · ")}
                        </span>
                      </td>
                      <td className={td}>
                        <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${status.pill}`}>{status.label}</span>
                      </td>
                      <td className={`${td} whitespace-nowrap`}>
                        {item.companyId ? (
                          <Link href={`/creatives/${item.companyId}`} onClick={(event) => event.stopPropagation()} className="text-slate-800 hover:text-brand-olive hover:underline">
                            {item.companyName}
                          </Link>
                        ) : (
                          item.companyName
                        )}
                      </td>
                      <td className={`${td} whitespace-nowrap`}>
                        <span className="inline-flex items-center gap-1.5 text-slate-700">
                          <span className={`h-2 w-2 rounded-full ${type.dot}`} />
                          {type.label}
                        </span>
                      </td>
                      <td className={`${td} text-slate-700`}>{person(requesterId(item))}</td>
                      <td className={`${td} text-slate-700`}>{((item.raw.assigned_ids as string[] | null) ?? []).length ? ((item.raw.assigned_ids as string[]).map((id) => <span key={id} className="block">{person(id)}</span>)) : <span className="text-slate-400">Not yet</span>}</td>
                      <td className={`${td} whitespace-nowrap ${draftLate ? "font-semibold text-rose-600" : "text-slate-700"}`}>{formatDate(item.draftDue)}</td>
                      <td className={`${td} whitespace-nowrap ${overdue ? "font-semibold text-rose-600" : "text-slate-700"}`}>
                        {formatDate(item.date)}
                        {overdue && <span className="block text-xs font-medium">Overdue</span>}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
