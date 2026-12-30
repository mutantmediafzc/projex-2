"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { money, usePortal } from "../portalData";
import { Chevron, Empty, SectionHeader, TabBody } from "../ui";

const date = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

/** Receipts: one for every payment received against the client's invoices, newest first. */
export default function PortalReceipts() {
  const { token, data } = usePortal();
  const router = useRouter();
  const receipts = data?.receipts ?? [];
  const invoices = data?.invoices ?? [];
  const hasQuotes = invoices.some((i) => i.type === "quote");
  const tabs = [
    ...(invoices.length ? [{ key: "invoice" as const, label: "Invoices" }] : []),
    ...(hasQuotes ? [{ key: "quote" as const, label: "Quotes" }] : []),
    { key: "receipts" as const, label: "Receipts" },
  ];
  const total = receipts.reduce((sum, r) => sum + r.amount, 0);

  return (
    <div className="w-full px-4 pb-4 md:px-6 md:pt-6 lg:px-8">
      <SectionHeader
        title="Receipts"
        subtitle={receipts.length ? <><b className="font-semibold text-[#111111]">{receipts.length} {receipts.length === 1 ? "payment" : "payments"}</b> received. Thank you.</> : "Receipts for your payments."}
        tabs={tabs}
        active="receipts"
        onTab={(t) => router.push(t === "receipts" ? `/portal/${token}/receipts` : `/portal/${token}/invoices${t === "quote" ? "?tab=quote" : ""}`)}
      />
      <TabBody id="receipts">
        <div className="space-y-4">
          {receipts.length > 0 && (
            <section className="rounded-[24px] bg-[#141413] p-5 text-white md:p-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/60">Paid to date</p>
              <p className="mt-3 text-[40px] font-semibold leading-none tracking-[-0.045em]">{money(total, receipts[0].currency)}</p>
              <p className="mt-2 text-[14px] text-white/70">Last payment {date(receipts[0].date)}</p>
            </section>
          )}
          {receipts.length === 0 && <Empty text="No payments yet. Receipts appear here once a payment is received." />}
          {receipts.map((r, n) => (
            <Link
              key={r.id}
              href={`/portal/${token}/receipts/${r.id}`}
              className="portal-rise group flex items-center gap-4 rounded-[24px] border border-[#ECEAE4] bg-white p-4 transition-shadow hover:shadow-[0_10px_32px_rgba(17,17,17,0.07)] md:p-5"
              style={{ "--rise-delay": `${n * 60}ms` } as React.CSSProperties}
            >
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-[17px] font-semibold tracking-[-0.01em]">
                  {r.number}
                  <span className="rounded-md bg-[#EEF7D8] px-2 py-0.5 text-[11px] font-semibold text-[#3B6212]">Paid</span>
                </p>
                <p className="mt-0.5 text-[13px] text-[#8F8D87]">
                  For {r.invoiceNumber}
                  {r.date ? ` · ${date(r.date)}` : ""}
                  {r.method ? ` · ${r.method}` : ""}
                </p>
              </div>
              <p className="text-[20px] font-semibold tracking-[-0.03em]">{money(r.amount, r.currency)}</p>
              <Chevron />
            </Link>
          ))}
        </div>
      </TabBody>
    </div>
  );
}
