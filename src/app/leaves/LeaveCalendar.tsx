"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { countWorkingDays } from "@/lib/leaveDays";

type CalendarLeave = {
  id: string;
  user_id: string;
  leave_type: "annual" | "sick" | "unpaid" | "maternity" | "lieu";
  start_date: string;
  end_date: string;
  days_count: number;
  user: { id: string; full_name: string | null; email: string | null } | null;
};

type CalendarUser = { id: string; full_name: string | null; email: string | null; annual_leave_used?: number | null; sick_leave_used?: number | null; lieu_leave_used?: number | null };

const colors = [
  "bg-violet-500", "bg-sky-500", "bg-emerald-500", "bg-amber-500",
  "bg-rose-500", "bg-cyan-500", "bg-indigo-500", "bg-orange-500",
];

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const typeStyles: Record<string, string> = {
  annual: "bg-brand-olive/15 text-brand-olive",
  sick: "bg-rose-100 text-rose-700",
  unpaid: "bg-slate-200 text-slate-700",
  maternity: "bg-violet-100 text-violet-700",
  lieu: "bg-amber-100 text-amber-700",
};

function formatDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function userName(leave: CalendarLeave) {
  return leave.user?.full_name || leave.user?.email || "Unknown user";
}

export default function LeaveCalendar() {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [leaves, setLeaves] = useState<CalendarLeave[]>([]);
  const [users, setUsers] = useState<CalendarUser[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<Set<string>>(new Set());
  const selectionInitialised = useRef(false);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [publicHolidays, setPublicHolidays] = useState<{ name: string; holiday_date: string }[]>([]);
  const [view, setView] = useState<"calendar" | "list">("calendar");
  const [expandedDays, setExpandedDays] = useState<Set<string>>(new Set());

  const gridStart = useMemo(() => {
    const start = new Date(month);
    start.setDate(1 - start.getDay());
    return start;
  }, [month]);
  const gridEnd = useMemo(() => {
    const end = new Date(gridStart);
    end.setDate(end.getDate() + 41);
    return end;
  }, [gridStart]);

  const rangeFrom = view === "list" ? `${month.getFullYear()}-01-01` : dateKey(gridStart);
  const rangeTo = view === "list" ? `${month.getFullYear()}-12-31` : dateKey(gridEnd);

  const loadLeaves = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data } = await supabaseClient.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      setError("You must be signed in to view the leave calendar.");
      setLoading(false);
      return;
    }
    try {
      const response = await fetch(`/api/leaves/calendar?from=${rangeFrom}&to=${rangeTo}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Failed to load approved leaves.");
      const holidaysResponse = await fetch(`/api/leaves/public-holidays?from=${rangeFrom}&to=${rangeTo}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const holidaysResult = await holidaysResponse.json().catch(() => ({}));
      setPublicHolidays(holidaysResponse.ok ? holidaysResult.holidays || [] : []);
      setLeaves(result.leaves || []);
      setUsers(result.users || []);
      if (!selectionInitialised.current) {
        selectionInitialised.current = true;
        setSelectedUsers(new Set((result.users || []).map((user: CalendarUser) => user.id)));
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load approved leaves.");
    } finally {
      setLoading(false);
    }
  }, [rangeFrom, rangeTo]);

  useEffect(() => { void loadLeaves(); }, [loadLeaves]);

  const people = useMemo(() => {
    return users
      .map((user) => ({
        id: user.id,
        name: user.full_name || user.email || "Unnamed user",
        used: { annual: Number(user.annual_leave_used ?? 0), sick: Number(user.sick_leave_used ?? 0), lieu: Number(user.lieu_leave_used ?? 0) },
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [users]);

  const visiblePeople = people.filter((person) => person.name.toLowerCase().includes(search.toLowerCase()));
  const days = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(gridStart);
    date.setDate(date.getDate() + index);
    return date;
  });
  const today = dateKey(new Date());

  function colorFor(userId: string) {
    let hash = 0;
    for (const char of userId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return colors[hash % colors.length];
  }

  function eventsFor(date: Date) {
    const key = dateKey(date);
    // Saturdays, Sundays and public holidays aren't leave days, so they stay empty.
    if (date.getDay() === 0 || date.getDay() === 6 || publicHolidays.some((holiday) => holiday.holiday_date === key)) return [];
    return leaves.filter((leave) => selectedUsers.has(leave.user_id) && leave.start_date <= key && leave.end_date >= key);
  }

  function changeMonth(offset: number) {
    setMonth((current) => view === "list"
      ? new Date(current.getFullYear() + offset, current.getMonth(), 1)
      : new Date(current.getFullYear(), current.getMonth() + offset, 1));
  }

  function toggleDay(key: string) {
    setExpandedDays((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  const holidayDates = publicHolidays.map((holiday) => holiday.holiday_date);
  // Only the days inside the period shown count (a leave over New Year splits between the two years).
  const workingDays = (leave: CalendarLeave) =>
    countWorkingDays(leave.start_date < rangeFrom ? rangeFrom : leave.start_date, leave.end_date > rangeTo ? rangeTo : leave.end_date, holidayDates);
  const holidayName = (key: string) => publicHolidays.find((holiday) => holiday.holiday_date === key)?.name;

  // Rows for days used without a leave on file, shown first in the list.
  const earlierRows = (person: { id: string; earlier: { annual: number; sick: number } }) =>
    (["annual", "sick"] as const)
      .filter((type) => person.earlier[type] > 0)
      .map((type) => ({ id: `${person.id}-earlier-${type}`, leave_type: type, earlierDays: person.earlier[type] }));

  const listRows = visiblePeople
    .filter((person) => selectedUsers.has(person.id))
    .map((person) => ({
      ...person,
      periods: leaves
        .filter((leave) => leave.user_id === person.id)
        .sort((a, b) => a.start_date.localeCompare(b.start_date)),
    }))
    .map((person) => {
      const total = (type: string) => person.periods.filter((leave) => leave.leave_type === type).reduce((sum, leave) => sum + workingDays(leave), 0);
      const recorded = { annual: total("annual"), sick: total("sick"), lieu: total("lieu") };
      // Days marked as used in Employee leaves without a leave on file (taken before Cream).
      // Balances are for this year, so only the current year shows them. Annual days moved to lieu count as holiday.
      const isThisYear = month.getFullYear() === new Date().getFullYear();
      const earlier = isThisYear
        ? {
            annual: Math.max(0, person.used.annual + person.used.lieu - recorded.annual - recorded.lieu),
            sick: Math.max(0, person.used.sick - recorded.sick),
          }
        : { annual: 0, sick: 0 };
      return {
        ...person,
        earlier,
        totals: { annual: recorded.annual + earlier.annual, sick: recorded.sick + earlier.sick, lieu: recorded.lieu },
      };
    });

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="flex min-h-[680px]">
        <aside className="hidden w-60 shrink-0 border-r border-slate-200 bg-slate-50/60 p-4 md:block">
          <div role="tablist" aria-label="Leave view" className="grid grid-cols-2 rounded-full bg-slate-200/70 p-1">
            {(["calendar", "list"] as const).map((option) => (
              <button
                key={option}
                type="button"
                role="tab"
                aria-selected={view === option}
                onClick={() => setView(option)}
                className={`rounded-full py-2 text-sm font-semibold capitalize transition ${view === option ? "bg-brand-brown text-white shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
              >
                {option}
              </button>
            ))}
          </div>
          <div className="mt-6">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Staff Calendars</p>
              <div className="flex items-center gap-2 text-[11px] font-semibold text-brand-olive">
                <button
                  type="button"
                  onClick={() => setSelectedUsers((current) => new Set([...current, ...visiblePeople.map((person) => person.id)]))}
                  className="hover:underline"
                >
                  Select all
                </button>
                <span className="text-slate-300" aria-hidden>|</span>
                <button
                  type="button"
                  onClick={() => setSelectedUsers((current) => {
                    const next = new Set(current);
                    visiblePeople.forEach((person) => next.delete(person.id));
                    return next;
                  })}
                  className="hover:underline"
                >
                  Unselect all
                </button>
              </div>
            </div>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search staff..." className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-brand-olive" />
            <div className="mt-3 space-y-2">
              {visiblePeople.map((person) => (
                <label key={person.id} className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={selectedUsers.has(person.id)}
                    onChange={() => setSelectedUsers((current) => {
                      const next = new Set(current);
                      if (next.has(person.id)) next.delete(person.id); else next.add(person.id);
                      return next;
                    })}
                    className="rounded border-slate-300 accent-brand-olive"
                  />
                  <span className={`h-2 w-2 rounded-full ${colorFor(person.id)}`} />
                  <span className="truncate">{person.name}</span>
                </label>
              ))}
              {!loading && visiblePeople.length === 0 && <p className="py-4 text-center text-xs text-slate-400">No users found.</p>}
            </div>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-4">
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-semibold text-slate-900">Leave Calendar</h2>
              <button type="button" onClick={() => changeMonth(-1)} aria-label={view === "list" ? "Previous year" : "Previous month"} className="rounded-lg border border-slate-200 px-3 py-1.5 text-slate-500 hover:bg-slate-50">‹</button>
              <button type="button" onClick={() => changeMonth(1)} aria-label={view === "list" ? "Next year" : "Next month"} className="rounded-lg border border-slate-200 px-3 py-1.5 text-slate-500 hover:bg-slate-50">›</button>
              <span className="text-sm font-medium text-slate-700">{view === "list" ? month.getFullYear() : month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</span>
            </div>
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600">Approved leaves</span>
          </div>

          {error && <div className="m-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</div>}
          {view === "calendar" ? (<>
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <div key={day} className="px-2 py-2 text-center text-[10px] font-semibold uppercase text-slate-500">{day}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {days.map((date) => {
              const key = dateKey(date);
              const events = eventsFor(date);
              const inMonth = date.getMonth() === month.getMonth();
              return (
                <div key={key} className={`min-h-24 border-b border-r border-slate-200 p-1.5 sm:min-h-28 ${inMonth ? "bg-white" : "bg-slate-50/70"}`}>
                  <span className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full text-[11px] ${key === today ? "bg-brand-olive font-semibold text-white" : inMonth ? "text-slate-600" : "text-slate-400"}`}>{date.getDate()}</span>
                  {holidayName(key) && <p className="mt-1 truncate rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500" title="Public holiday">{holidayName(key)}</p>}
                  <div className="mt-1 space-y-1">
                    {(expandedDays.has(key) ? events : events.slice(0, 3)).map((leave) => (
                      <div key={leave.id} title={`${userName(leave)} — ${leave.leave_type} leave`} className={`truncate rounded px-1.5 py-1 text-[10px] font-medium text-white ${colorFor(leave.user_id)}`}>
                        {userName(leave)} · {leave.leave_type}
                      </div>
                    ))}
                    {events.length > 3 && (
                      <button type="button" onClick={() => toggleDay(key)} className="pl-1 text-[11px] font-semibold text-brand-olive hover:underline">
                        {expandedDays.has(key) ? "Show less" : `+${events.length - 3} more`}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          </>) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Staff</th>
                    <th className="px-4 py-2.5">Leave type</th>
                    <th className="px-4 py-2.5">Start date</th>
                    <th className="px-4 py-2.5">End date</th>
                    <th className="px-4 py-2.5 text-right">Days</th>
                  </tr>
                </thead>
                <tbody>
                  {listRows.map((person) => person.periods.length === 0 && !person.earlier.annual && !person.earlier.sick ? (
                    <tr key={person.id} className="border-b border-slate-100">
                      <td className="px-4 py-3 font-medium text-slate-800">
                        <span className="flex items-center gap-2"><span className={`h-2 w-2 shrink-0 rounded-full ${colorFor(person.id)}`} />{person.name}</span>
                          <span className="mt-1.5 flex flex-wrap gap-1 pl-4 text-[11px] font-normal text-slate-500">
                            <span className="rounded-full bg-brand-olive/10 px-2 py-0.5">Holiday {person.totals.annual}</span>
                            <span className="rounded-full bg-rose-50 px-2 py-0.5">Sick {person.totals.sick}</span>
                            <span className="rounded-full bg-amber-50 px-2 py-0.5">Lieu {person.totals.lieu}</span>
                          </span>
                      </td>
                      <td colSpan={4} className="px-4 py-3 text-xs text-slate-400">No approved leave in {month.getFullYear()}</td>
                    </tr>
                  ) : [...earlierRows(person), ...person.periods].map((leave, index, rows) => (
                    <tr key={leave.id} className={index === rows.length - 1 ? "border-b border-slate-100" : ""}>
                      {index === 0 && (
                        <td rowSpan={rows.length} className="px-4 py-3 align-top font-medium text-slate-800">
                          <span className="flex items-center gap-2"><span className={`h-2 w-2 shrink-0 rounded-full ${colorFor(person.id)}`} />{person.name}</span>
                          <span className="mt-1.5 flex flex-wrap gap-1 pl-4 text-[11px] font-normal text-slate-500">
                            <span className="rounded-full bg-brand-olive/10 px-2 py-0.5">Holiday {person.totals.annual}</span>
                            <span className="rounded-full bg-rose-50 px-2 py-0.5">Sick {person.totals.sick}</span>
                            <span className="rounded-full bg-amber-50 px-2 py-0.5">Lieu {person.totals.lieu}</span>
                          </span>
                        </td>
                      )}
                      <td className="px-4 py-2"><span className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${typeStyles[leave.leave_type] || "bg-slate-100 text-slate-700"}`}>{leave.leave_type}</span></td>
                      {"earlierDays" in leave ? (
                        <>
                          <td colSpan={2} className="px-4 py-2 text-xs text-slate-500">Marked as used in Employee leaves, no dates on file</td>
                          <td className="px-4 py-2 text-right text-slate-700">{leave.earlierDays}</td>
                        </>
                      ) : (
                        <>
                          <td className="px-4 py-2 text-slate-700">{formatDate(leave.start_date)}</td>
                          <td className="px-4 py-2 text-slate-700">{formatDate(leave.end_date)}</td>
                          <td className="px-4 py-2 text-right text-slate-700">{workingDays(leave)}</td>
                        </>
                      )}
                    </tr>
                  )))}
                  {!loading && listRows.length === 0 && (
                    <tr><td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-400">No staff selected.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
