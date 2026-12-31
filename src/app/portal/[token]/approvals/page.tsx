"use client";

import { useState } from "react";
import type { PortalApproval } from "@/lib/portal";
import { OpenApproval } from "../OpenApproval";
import { usePortal } from "../portalData";
import { SectionIcon } from "../icons";
import { Chevron, SectionHeader } from "../ui";

const SERVICE_LABEL = { social: "Social Media", seo: "SEO & GEO", email: "Email & WhatsApp" } as const;
const day = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

/** Approvals: everything waiting for the client across every service, soonest first. */
export default function PortalApprovals() {
  const { data } = usePortal();
  // Review opens the item's window over this page, rather than moving to its section.
  const [open, setOpen] = useState<PortalApproval | null>(null);
  const items = [...(data?.approvals ?? [])].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
  return (
    <div className="w-full px-4 pb-4 md:px-6 md:pt-6 lg:px-8">
      <SectionHeader
        title="Approvals"
        subtitle={items.length ? <><b className="font-semibold text-[#111111]">{items.length} {items.length === 1 ? "item is" : "items are"}</b> waiting for you.</> : "Everything waiting for you."}
        tabs={[]}
        active=""
        onTab={() => {}}
      />
      <div className="mt-5 space-y-3">
        {items.length === 0 && (
          <div className="flex items-center gap-3 rounded-[24px] border border-[color:var(--g-e3f0b8)] bg-[color:var(--g-f2f9dc)] px-4 py-4 md:px-5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[color:var(--g-3b6212)]">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="m5 12 5 5 9-10" />
              </svg>
            </span>
            <div>
              <p className="text-[15px] font-semibold">Nothing to approve</p>
              <p className="text-[13px] text-[#55544F]">We&apos;ll let you know when something is ready.</p>
            </div>
          </div>
        )}
        {items.map((a, i) => (
          <button
            type="button"
            key={a.id}
            onClick={() => setOpen(a)}
            className="portal-rise group flex w-full text-left items-center gap-4 rounded-[24px] border border-[#ECEAE4] bg-white p-3 pr-4 transition-shadow hover:shadow-[0_10px_32px_rgba(17,17,17,0.07)] md:p-4"
            style={{ "--rise-delay": `${i * 50}ms` } as React.CSSProperties}
          >
            {a.thumb ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={a.thumb} alt="" loading="lazy" draggable={false} className="h-16 w-16 shrink-0 rounded-2xl bg-[#F1F0EC] object-cover" />
            ) : (
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[#F4F3EF] text-[#8F8D87]">
                <SectionIcon section={a.service} className="h-6 w-6" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-[15px] font-semibold leading-snug">{a.title}</p>
              <p className="mt-1 truncate text-[12px] text-[#8F8D87]">
                {a.noun} · {SERVICE_LABEL[a.service]}
                {a.date ? ` · goes out ${day(a.date)}` : ""}
              </p>
            </div>
            <span className="hidden h-9 shrink-0 items-center rounded-full bg-[#111111] px-4 text-[13px] font-medium text-white sm:flex">Review</span>
            <span className="sm:hidden">
              <Chevron />
            </span>
          </button>
        ))}
      </div>
      {open && <OpenApproval approval={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
