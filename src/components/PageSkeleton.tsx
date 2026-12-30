/** The client portal's loading look: soft pulsing cards in the page's shape, instead of a spinner or text. */
export default function PageSkeleton() {
  const block = "animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60";
  return (
    <div role="status" aria-live="polite" className="w-full space-y-4">
      <span className="sr-only">Loading</span>
      <div className="h-10 w-56 animate-pulse rounded-xl bg-white/70" />
      <div className="flex gap-2">
        <div className="h-10 w-32 animate-pulse rounded-full bg-white/70" />
        <div className="h-10 w-28 animate-pulse rounded-full bg-white/70" />
        <div className="h-10 w-28 animate-pulse rounded-full bg-white/70" />
      </div>
      <div className={`h-32 ${block}`} />
      <div className="grid grid-cols-2 gap-3">
        <div className={`h-24 ${block}`} />
        <div className={`h-24 ${block}`} />
      </div>
      <div className={`h-48 ${block}`} />
    </div>
  );
}

/** Kanban-shaped skeleton for board pages (Deals). */
export function BoardSkeleton({ columns = 4 }: { columns?: number }) {
  return (
    <div role="status" aria-live="polite" className="flex gap-4 overflow-hidden">
      <span className="sr-only">Loading</span>
      {Array.from({ length: columns }, (_, column) => (
        <div key={column} className="w-72 shrink-0 space-y-3 rounded-[24px] border border-dashed border-[#E4E1DA] bg-white/40 p-3">
          <div className="h-6 w-2/3 animate-pulse rounded-lg bg-white/80" />
          {Array.from({ length: 3 - (column % 2) }, (_, card) => (
            <div key={card} className="h-28 animate-pulse rounded-[20px] border border-[#ECEAE4] bg-white/70" />
          ))}
        </div>
      ))}
    </div>
  );
}
