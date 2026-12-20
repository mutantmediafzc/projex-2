"use client";

import { useMemo, useState } from "react";
import { creativeStatusMeta, creativeTypeMeta, isCreativeOverdue, type CreativeRequest } from "@/lib/creatives";

type Props = {
  /** First day of the month shown. */
  month: Date;
  requests: CreativeRequest[];
  /** Shows the client on each card (all-clients calendar). */
  showClient?: boolean;
  onOpen: (request: CreativeRequest) => void;
  onAdd: (date: string) => void;
};

function key(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Month calendar of creative requests, placed on their final deadline. */
export default function CreativesCalendar({ month, requests, showClient = false, onOpen, onAdd }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const days = useMemo(() => {
    const start = new Date(month);
    start.setDate(1 - month.getDay());
    const end = new Date(month.getFullYear(), month.getMonth() + 1, 0);
    end.setDate(end.getDate() + (6 - end.getDay()));
    const list: { date: Date; inMonth: boolean }[] = [];
    for (const day = new Date(start); day <= end; day.setDate(day.getDate() + 1)) {
      list.push({ date: new Date(day), inMonth: day.getMonth() === month.getMonth() });
    }
    return list;
  }, [month]);

  const byDay = useMemo(() => {
    const map: Record<string, CreativeRequest[]> = {};
    requests.forEach((request) => {
      (map[request.final_due] ??= []).push(request);
    });
    return map;
  }, [requests]);

  const todayKey = key(new Date());

  return (
    <div>
      <div className="overflow-x-auto">
        <div className="min-w-[800px] overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="grid grid-cols-7 border-b border-slate-200">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
              <div key={day} className="px-2 py-3 text-center text-xs font-semibold uppercase tracking-wide text-slate-900">
                {day}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map(({ date, inMonth: current }) => {
              const dayKey = key(date);
              const items = byDay[dayKey] ?? [];
              const open = expanded.has(dayKey);
              return (
                <div key={dayKey} className={`group/day min-h-[130px] border-b border-r border-slate-100 p-2 ${current ? "bg-white" : "bg-slate-50/50"}`}>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span
                      className={`text-sm font-medium ${
                        dayKey === todayKey ? "flex h-7 w-7 items-center justify-center rounded-full bg-brand-olive text-white" : current ? "text-slate-700" : "text-slate-400"
                      }`}
                    >
                      {date.getDate()}
                    </span>
                    <button
                      type="button"
                      onClick={() => onAdd(dayKey)}
                      aria-label={`Add a request due ${dayKey}`}
                      className="no-lift rounded-md px-1.5 text-base leading-none text-slate-400 opacity-0 hover:bg-slate-100 hover:text-brand-olive group-hover/day:opacity-100"
                    >
                      +
                    </button>
                  </div>
                  <div className="space-y-1">
                    {(open ? items : items.slice(0, 3)).map((request) => {
                      const status = creativeStatusMeta(request.status);
                      const overdue = isCreativeOverdue(request);
                      return (
                        <button
                          key={request.id}
                          type="button"
                          onClick={() => onOpen(request)}
                          className={`no-lift group/card block w-full rounded-lg border px-2 py-1.5 text-left ${overdue ? "border-rose-200 bg-rose-50" : status.card}`}
                        >
                          {showClient && <span className="block truncate text-[10px] font-semibold uppercase tracking-wide text-slate-500">{request.company?.name}</span>}
                          <span className="block truncate text-xs font-semibold text-slate-900 group-hover/card:text-brand-olive group-hover/card:underline">{request.title}</span>
                          <span className="mt-0.5 flex items-center gap-1 truncate text-[10px] text-slate-600">
                            <span className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${creativeTypeMeta(request.request_type).dot}`} />
                            {overdue ? <span className="font-semibold text-rose-700">Overdue · {status.label}</span> : status.label}
                          </span>
                        </button>
                      );
                    })}
                    {items.length > 3 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpanded((currentSet) => {
                            const next = new Set(currentSet);
                            if (next.has(dayKey)) next.delete(dayKey);
                            else next.add(dayKey);
                            return next;
                          })
                        }
                        className="no-lift text-[11px] font-semibold text-brand-olive hover:underline"
                      >
                        {open ? "Show less" : `+${items.length - 3} more`}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
