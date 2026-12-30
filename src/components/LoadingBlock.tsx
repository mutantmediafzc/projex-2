/** A loading box for reports, analytics and strategy pages, in the same pulsing-card style as PageSkeleton. */
export default function LoadingBlock({ className = "h-24", label = "Loading" }: { className?: string; label?: string; showLabel?: boolean }) {
  // The app's loading look (PageSkeleton): a soft pulsing card, no spinner or text.
  return (
    <div role="status" aria-live="polite" className={`animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60 ${className}`}>
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** A plain shimmer bar or box with no label, for skeleton lines inside a layout. */
export function ShimmerBox({ className = "" }: { className?: string }) {
  return <span className={`cream-shimmer block rounded ${className}`} aria-hidden />;
}
