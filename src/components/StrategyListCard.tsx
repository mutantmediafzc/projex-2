"use client";

import { useRouter } from "next/navigation";
import { Chevron, monthName } from "@/app/portal/[token]/ui";

/**
 * One strategy in the internal Strategy list, in the client portal's design: month tile, kicker with Latest,
 * title, focus and deliverable chips, with the team's Publish and Delete beside the chevron.
 */
export default function StrategyListCard({
  href,
  month,
  index,
  title,
  focus,
  basedOn,
  published,
  chips,
  confirming,
  onPublish,
  onAskDelete,
  onDelete,
  onKeep,
}: {
  href: string;
  month: string;
  index: number;
  title: string;
  focus?: string | null;
  basedOn?: string | null;
  published: boolean;
  chips: string[];
  confirming: boolean;
  onPublish: () => void;
  onAskDelete: () => void;
  onDelete: () => void;
  onKeep: () => void;
}) {
  const router = useRouter();
  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fn();
  };
  return (
    <div
      role="link"
      tabIndex={0}
      onClick={() => router.push(href)}
      onKeyDown={(e) => e.key === "Enter" && router.push(href)}
      className="portal-rise group flex w-full cursor-pointer items-center gap-4 rounded-[24px] border border-[#ECEAE4] bg-white p-4 text-left transition-shadow hover:shadow-[0_8px_28px_rgba(17,17,17,0.06)] md:gap-6 md:p-6"
      style={{ "--rise-delay": `${index * 60}ms` } as React.CSSProperties}
    >
      <span className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-[#F4F3EF] leading-none">
        <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#8F8D87]">{monthName(month, false)}</span>
        <span className="mt-1 text-[15px] font-semibold">{month.slice(0, 4)}</span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">
          {monthName(month)} strategy
          {index === 0 && <span className="rounded-md bg-[color:var(--g-d4f26a)] px-1.5 py-0.5 text-[10px] tracking-normal text-[#111111]">Latest</span>}
          <span className={`rounded-md px-1.5 py-0.5 text-[10px] tracking-normal ${published ? "bg-[color:var(--g-eef7d8)] text-[color:var(--g-3b6212)]" : "bg-[#FDF0E3] text-[#B4600F]"}`}>{published ? "Published to client" : "Draft"}</span>
        </p>
        <p className="mt-1 line-clamp-1 text-[17px] font-semibold tracking-[-0.01em] text-[#111111]">{title}</p>
        {focus && <p className="mt-0.5 line-clamp-2 text-[14px] text-[#6B6A65]">{focus}</p>}
        {basedOn && <p className="mt-0.5 text-[12px] text-[#8F8D87]">Drafted from the {monthName(basedOn)} report</p>}
        {chips.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {chips.map((c) => (
              <span key={c} className="rounded-md bg-[#F4F3EF] px-2 py-0.5 text-[12px] text-[#3A3A36]">
                {c}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2 text-[13px]">
        {confirming ? (
          <>
            <span className="hidden text-[#6B6A65] sm:inline">Delete this strategy?</span>
            <button type="button" onClick={stop(onDelete)} className="rounded-full bg-[#B3261E] px-3 py-1.5 font-semibold text-white hover:opacity-90">
              Delete
            </button>
            <button type="button" onClick={stop(onKeep)} className="rounded-full border border-[#ECEAE4] bg-white px-3 py-1.5 font-semibold text-[#3A3A36] hover:bg-[#F7F6F3]">
              Keep
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={stop(onPublish)} className="rounded-full border border-[#ECEAE4] bg-white px-3 py-1.5 font-semibold text-[#111111] hover:bg-[#F7F6F3]">
              {published ? "Unpublish" : "Publish"}
            </button>
            <button type="button" onClick={stop(onAskDelete)} className="rounded-full px-2 py-1.5 font-semibold text-[#8F8D87] hover:text-[#B3261E]">
              Delete
            </button>
          </>
        )}
        <Chevron />
      </div>
    </div>
  );
}
