/**
 * A loading box for reports, analytics and strategy pages: a sweeping shimmer with a spinner and
 * a label, so it is clear the page is fetching rather than empty.
 */
export default function LoadingBlock({ className = "h-24", label = "Loading", showLabel = true }: { className?: string; label?: string; showLabel?: boolean }) {
  return (
    <div role="status" aria-live="polite" className={`cream-shimmer flex items-center justify-center rounded-2xl ${className}`}>
      {showLabel ? (
        <span className="relative z-10 flex items-center gap-2.5 rounded-full bg-white/90 px-4 py-2 text-sm font-semibold text-brand-olive shadow-sm">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-olive/25 border-t-brand-olive" aria-hidden />
          {label}…
        </span>
      ) : (
        <span className="sr-only">{label}</span>
      )}
    </div>
  );
}

/** A plain shimmer bar or box with no label, for skeleton lines inside a layout. */
export function ShimmerBox({ className = "" }: { className?: string }) {
  return <span className={`cream-shimmer block rounded ${className}`} aria-hidden />;
}
