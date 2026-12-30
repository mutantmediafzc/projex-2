"use client";

import Link from "next/link";
import { Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { money, usePortal } from "../portalData";
import Odometer from "../Odometer";
import { Chevron, Empty, SectionHeader, TabBody } from "../ui";
import { invoicePill, invoiceStage } from "@/lib/invoiceStage";

const date = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

export default function PortalInvoicesPage() {
  return (
    <Suspense>
      <PortalInvoices />
    </Suspense>
  );
}

/** Invoices: every invoice and quote, newest first; a card opens it. */
function PortalInvoices() {
  const { token, data } = usePortal();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const all = data?.invoices ?? [];
  const hasQuotes = all.some((i) => i.type === "quote");
  const tab: "invoice" | "quote" = hasQuotes && params.get("tab") === "quote" ? "quote" : "invoice";
  const list = all.filter((i) => i.type === tab);
  const open = all.map((i) => ({ i, ...invoiceStage(i) })).filter((x) => x.stage !== "done");
  const due = open.map((x) => x.i);
  const count = (stages: string[]) => open.filter((x) => stages.includes(x.stage)).length;
  const urgent = count(["overdue"]) ? { n: count(["overdue"]), words: "overdue" } : count(["due"]) ? { n: count(["due"]), words: "due today" } : count(["soon"]) ? { n: count(["soon"]), words: "due in the next 2 days" } : due.length ? { n: due.length, words: "upcoming" } : null;
  const tabs = hasQuotes
    ? [
        { key: "invoice" as const, label: "Invoices" },
        { key: "quote" as const, label: "Quotes" },
      ]
    : [];

  return (
    <div className="w-full px-4 pb-4 md:px-6 md:pt-6 lg:px-8">
      <SectionHeader
        title="Invoices"
        subtitle={
          urgent ? (
            <>
              <b className="font-semibold text-[#111111]">
                {urgent.n} {urgent.n === 1 ? "invoice" : "invoices"}
              </b>{" "}
              {urgent.words}.
            </>
          ) : (
            "Your invoices and quotes."
          )
        }
        tabs={tabs}
        active={tab}
        onTab={(t) => router.replace(t === "quote" ? `${pathname}?tab=quote` : pathname, { scroll: false })}
      />
      <TabBody id={tab}>
        <div className="space-y-4">
          {tab === "invoice" && due.length > 0 && (
            <section className="rounded-[24px] bg-[#141413] p-5 text-white md:p-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/60">Outstanding</p>
              <p className="mt-3 text-[40px] font-semibold leading-none tracking-[-0.045em]">
                <Odometer value={money(due.reduce((s, i) => s + i.total, 0), due[0].currency)} />
              </p>
              <p className="mt-2 text-[14px] text-white/70">
                {due.length} {due.length === 1 ? "invoice" : "invoices"}
              </p>
            </section>
          )}
          {list.length === 0 && <Empty text="Nothing here yet." />}
          {list.map((i, n) => {
            const { stage, days } = invoiceStage(i);
            const pill = invoicePill(stage, days, i.status);
            return (
              <Link
                key={i.token}
                href={`/portal/${token}/invoices/${i.token}`}
                className="portal-rise group flex items-center gap-4 rounded-[24px] border border-[#ECEAE4] bg-white p-4 transition-shadow hover:shadow-[0_10px_32px_rgba(17,17,17,0.07)] md:p-5"
                style={{ "--rise-delay": `${n * 60}ms` } as React.CSSProperties}
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-[17px] font-semibold tracking-[-0.01em]">
                    {i.number}
                    {pill && <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${pill.tone}`}>{pill.label}</span>}
                  </p>
                  <p className="mt-0.5 text-[13px] text-[#8F8D87]">
                    Issued {date(i.issueDate)}
                    {i.type === "invoice" && i.dueDate && stage !== "done" ? ` · Due ${date(i.dueDate)}` : ""}
                  </p>
                </div>
                <p className="text-[20px] font-semibold tracking-[-0.03em]">{money(i.total, i.currency)}</p>
                <Chevron />
              </Link>
            );
          })}
        </div>
      </TabBody>
    </div>
  );
}
