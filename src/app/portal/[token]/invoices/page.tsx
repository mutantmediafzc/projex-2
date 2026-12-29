"use client";

import Link from "next/link";
import { useState } from "react";
import { money, usePortal } from "../portalData";
import Odometer from "../Odometer";

const PILL: Record<string, { label: string; tone: string }> = {
  active: { label: "To pay", tone: "bg-[#FDF0E3] text-[#B4600F]" },
  overdue: { label: "Overdue", tone: "bg-[#FDECEC] text-[#D23B3B]" },
  paid: { label: "Paid", tone: "bg-[#E8F5E5] text-[#2F7D32]" },
  accepted: { label: "Accepted", tone: "bg-[#E8F5E5] text-[#2F7D32]" },
};
const date = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

/** Invoices: every invoice and quote, newest first; a card opens it (with Print / Save as PDF). */
export default function PortalInvoices() {
  const { token, data } = usePortal();
  const [tab, setTab] = useState<"invoice" | "quote">("invoice");
  const all = data?.invoices ?? [];
  const list = all.filter((i) => i.type === tab);
  const hasQuotes = all.some((i) => i.type === "quote");
  const due = all.filter((i) => i.type === "invoice" && (i.status === "active" || i.status === "overdue"));

  return (
    <div className="w-full space-y-4 px-4 py-4 md:px-6 lg:px-8">
      {due.length > 0 && (
        <div className="rounded-3xl bg-[#111111] p-5 text-white">
          <p className="text-sm text-white/70">Outstanding</p>
          <p className="mt-1 text-2xl font-semibold"><Odometer value={money(due.reduce((s, i) => s + i.total, 0), due[0].currency)} /></p>
          <p className="mt-0.5 text-sm text-white/70">{due.length} {due.length === 1 ? "invoice" : "invoices"}</p>
        </div>
      )}
      {hasQuotes && (
        <div className="flex rounded-full bg-[#F3F2EE] p-1">
          {(["invoice", "quote"] as const).map((k) => (
            <button key={k} type="button" onClick={() => setTab(k)} className={`flex-1 rounded-full py-2 text-sm font-semibold ${tab === k ? "bg-[#111111] text-white" : "text-slate-600"}`}>
              {k === "invoice" ? "Invoices" : "Quotes"}
            </button>
          ))}
        </div>
      )}
      <div className="space-y-2.5">
        {list.length === 0 && <p className="rounded-[20px] border border-[#ECEAE4] bg-white p-8 text-center text-sm text-slate-500">Nothing here yet.</p>}
        {list.map((i) => {
          const pill = PILL[i.status];
          return (
            <Link key={i.token} href={`/portal/${token}/invoices/${i.token}`} className="flex items-center gap-3 rounded-[20px] border border-[#ECEAE4] bg-white p-4 active:scale-[0.99] md:p-5">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{i.number}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {date(i.issueDate)}
                  {i.type === "invoice" && i.dueDate && (i.status === "active" || i.status === "overdue") ? ` · Due ${date(i.dueDate)}` : ""}
                </p>
              </div>
              <div className="text-right">
                <p className="font-semibold">{money(i.total, i.currency)}</p>
                {pill && <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${pill.tone}`}>{pill.label}</span>}
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
