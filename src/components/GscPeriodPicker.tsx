"use client";

import { useState } from "react";
import DateRangePicker from "@/components/DateRangePicker";
import { dubaiToday, lastDays } from "@/components/PeriodPicker";

/**
 * Search Console's date control (used on every analytics page): 24 hours, 7 days, 30 days, 3 months, and More for
 * the last 6, 12 or 16 months or custom dates.
 */

const QUICK = [
  { id: "24h", label: "24 hours", days: 1 },
  { id: "7", label: "7 days", days: 7 },
  { id: "30", label: "30 days", days: 30 },
  { id: "3m", label: "3 months", days: 91 },
] as const;
const MORE = [
  { id: "6m", label: "Last 6 months", short: "6 months", days: 182 },
  { id: "12m", label: "Last 12 months", short: "12 months", days: 365 },
  { id: "16m", label: "Last 16 months", short: "16 months", days: 486 },
  { id: "custom", label: "Custom", short: "Custom", days: 0 },
] as const;
type Id = (typeof QUICK)[number]["id"] | (typeof MORE)[number]["id"];

export default function GscPeriodPicker({
  value,
  onChange,
  initial = "30",
  longest = 16,
}: {
  value: { from: string; to: string };
  onChange: (range: { from: string; to: string }) => void;
  initial?: Id;
  /** The longest preset under More: Search Console keeps 16 months, other sources 12. */
  longest?: 12 | 16;
}) {
  const more = MORE.filter((m) => longest === 16 || m.id !== "16m");
  const [active, setActive] = useState<Id>(initial);
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<Id>("6m");
  const [custom, setCustom] = useState(value);
  const moreActive = more.find((m) => m.id === active);

  const segment = (on: boolean) =>
    `flex h-8 items-center gap-1.5 rounded-full px-3.5 text-sm transition-colors ${on ? "bg-[#111111] font-medium text-white" : "text-[#6B6A65] hover:text-[#111111]"}`;

  function apply() {
    const pick = more.find((m) => m.id === choice)!;
    if (pick.id === "custom") onChange(custom);
    else onChange(lastDays(pick.days));
    setActive(choice);
    setOpen(false);
  }

  return (
    <>
      <div className="flex shrink-0 items-center gap-0.5 rounded-full border border-[#ECEAE4] bg-white p-1">
        {QUICK.map((q) => (
          <button
            key={q.id}
            type="button"
            onClick={() => {
              setActive(q.id);
              onChange(lastDays(q.days));
            }}
            className={segment(active === q.id)}
          >
                        {q.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setChoice(moreActive?.id ?? "6m");
            setCustom(value);
            setOpen(true);
          }}
          className={segment(Boolean(moreActive))}
        >
          {moreActive && <span aria-hidden>✓</span>}
          {moreActive ? moreActive.short : "More"} <span className="text-[10px]">▾</span>
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40 p-4" onClick={() => setOpen(false)}>
          <div className="w-full max-w-lg rounded-[24px] bg-white p-7 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-[22px] font-semibold tracking-[-0.02em] text-[#111111]">Date range</h3>
            <div className="mt-6 space-y-4">
              {more.map((m) => (
                <label key={m.id} className="flex cursor-pointer items-center gap-4 text-base text-slate-800">
                  <span className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${choice === m.id ? "border-[#111111]" : "border-slate-500"}`}>
                    {choice === m.id && <span className="h-2.5 w-2.5 rounded-full bg-[#111111]" />}
                  </span>
                  <input type="radio" name="gsc-range" className="sr-only" checked={choice === m.id} onChange={() => setChoice(m.id)} />
                  {m.label}
                </label>
              ))}
              {choice === "custom" && (
                <div className="pl-9">
                  <DateRangePicker className="w-full" from={custom.from} to={custom.to} max={dubaiToday()} onChange={(from, to) => setCustom({ from, to })} />
                </div>
              )}
            </div>
            <div className="mt-8 flex justify-end gap-3">
              <button type="button" onClick={() => setOpen(false)} className="rounded-full px-5 py-2 text-sm font-semibold text-[color:var(--g-3b6e1f)] hover:bg-[#F7F6F3]">
                Cancel
              </button>
              <button type="button" onClick={apply} className="rounded-full bg-[#111111] px-6 py-2 text-sm font-semibold text-white hover:opacity-90">
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
