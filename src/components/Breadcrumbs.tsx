import Link from "next/link";

export type Crumb = { label: string; href?: string; onClick?: () => void };

/** Sub-page breadcrumb: "Section / Page", like Team Management / <project>. The last item is the current page. */
export default function Breadcrumbs({ items, className = "" }: { items: Crumb[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={`flex min-w-0 flex-wrap items-center gap-2 text-sm ${className}`}>
      {items.map((item, index) => {
        const last = index === items.length - 1;
        return (
          <span key={`${item.label}-${index}`} className="flex min-w-0 items-center gap-2">
            {index > 0 && <span className="text-slate-300">/</span>}
            {last ? (
              <span className="truncate text-slate-900" aria-current="page">
                {item.label}
              </span>
            ) : item.href ? (
              <Link href={item.href} className="inline-flex items-center text-slate-500 hover:text-brand-olive">
                {item.label}
              </Link>
            ) : (
              <button type="button" onClick={item.onClick} className="inline-flex items-center text-slate-500 hover:text-brand-olive">
                {item.label}
              </button>
            )}
          </span>
        );
      })}
    </nav>
  );
}
