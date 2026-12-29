"use client";

import Link from "next/link";
import { usePortal } from "../portalData";
import Odometer from "../Odometer";

const STATUS: Record<string, string> = { active: "In progress", in_progress: "In progress", completed: "Completed", on_hold: "On hold", planning: "Planning" };

/** Website Development: each website or app project with its progress; a card opens the project timeline. */
export default function PortalWebsite() {
  const { token, data } = usePortal();
  const websites = data?.websites ?? [];
  return (
    <div className="w-full space-y-3 px-4 py-4 md:px-6 lg:px-8">
      {websites.length === 0 && <p className="rounded-[20px] border border-[#ECEAE4] bg-white p-8 text-center text-sm text-slate-500">No website projects yet.</p>}
      {websites.map((w) => {
        const pct = w.total ? Math.round((w.done / w.total) * 100) : 0;
        const card = (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-semibold leading-snug">{w.name}</h2>
                <p className="mt-0.5 text-xs text-slate-500">{STATUS[w.status ?? ""] ?? "In progress"}</p>
              </div>
              <span className="text-2xl font-semibold text-[#111111]"><Odometer value={`${pct}%`} /></span>
            </div>
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-[#EFEDE8]">
              <div className="portal-grow h-full rounded-full bg-[#A3D65C]" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {w.total ? `${w.done} of ${w.total} steps done` : "The plan is being prepared"}
              {w.token ? " · Tap to see the timeline" : ""}
            </p>
          </>
        );
        return w.token ? (
          <Link key={w.id} href={`/portal/${token}/website/${w.token}`} className="block rounded-[20px] border border-[#ECEAE4] bg-white p-4 active:scale-[0.99] md:p-5">
            {card}
          </Link>
        ) : (
          <div key={w.id} className="rounded-[20px] border border-[#ECEAE4] bg-white p-4 md:p-5">
            {card}
          </div>
        );
      })}
    </div>
  );
}
