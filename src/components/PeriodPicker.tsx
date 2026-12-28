"use client";

import { useState } from "react";
import DateRangePicker from "@/components/DateRangePicker";

export const PERIOD_PRESETS = [
  { id: "today", label: "Today", days: 1 },
  { id: "7", label: "7 days", days: 7 },
  { id: "14", label: "14 days", days: 14 },
  { id: "28", label: "28 days", days: 28 },
  { id: "3m", label: "3 months", days: 90 },
  { id: "6m", label: "6 months", days: 180 },
  { id: "12m", label: "12 months", days: 365 },
  { id: "custom", label: "Custom", days: 0 },
] as const;
type PresetId = (typeof PERIOD_PRESETS)[number]["id"];

/** Today in Dubai as YYYY-MM-DD. */
export const dubaiToday = () => new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10);
export const daysBefore = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
/** The last N days ending today. */
export const lastDays = (n: number) => ({ from: daysBefore(dubaiToday(), n - 1), to: dubaiToday() });

/** Today, 7, 14, 28 days, 3, 6, 12 months or custom dates, as on Google and Meta analytics. */
export default function PeriodPicker({ value, onChange, initial = "7" }: { value: { from: string; to: string }; onChange: (range: { from: string; to: string }) => void; initial?: PresetId }) {
  const [preset, setPreset] = useState<PresetId>(initial);
  const max = dubaiToday();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap gap-1 rounded-full border border-slate-200 bg-white p-1">
        {PERIOD_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              setPreset(p.id);
              if (p.days) onChange(lastDays(p.days));
            }}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${preset === p.id ? "bg-brand-olive text-white" : "text-slate-600 hover:bg-slate-100"}`}
          >
            {p.label}
          </button>
        ))}
      </div>
      {preset === "custom" && <DateRangePicker className="w-72" from={value.from} to={value.to} max={max} onChange={(from, to) => onChange({ from, to })} />}
    </div>
  );
}
