"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/**
 * A month calendar that starts on one month and adds the following months, one at a time, as the person scrolls
 * to the end (never on load). Changing the starting month starts again from that month alone.
 */
export default function ScrollMonths({ month, render, max = 11 }: { month: Date; render: (month: Date) => ReactNode; max?: number }) {
  const key = `${month.getFullYear()}-${month.getMonth()}`;
  const [more, setMore] = useState<{ from: string; count: number }>({ from: "", count: 0 });
  const shown = more.from === key ? more.count : 0;
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = endRef.current;
    if (!node) return;
    let scrolled = false;
    const onScroll = () => {
      scrolled = true;
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    const observer = new IntersectionObserver((entries) => {
      if (!scrolled || !entries.some((entry) => entry.isIntersecting)) return;
      setMore((prev) => ({ from: key, count: Math.min(max, (prev.from === key ? prev.count : 0) + 1) }));
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      document.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, [key, max, shown]);

  return (
    <div className="space-y-8">
      {render(new Date(month.getFullYear(), month.getMonth(), 1))}
      {Array.from({ length: shown }, (_, i) => {
        const next = new Date(month.getFullYear(), month.getMonth() + i + 1, 1);
        return (
          <section key={`${next.getFullYear()}-${next.getMonth()}`} className="space-y-3">
            <h3 className="text-lg font-semibold text-slate-900">
              {MONTHS[next.getMonth()]} {next.getFullYear()}
            </h3>
            {render(next)}
          </section>
        );
      })}
      {shown < max && <div ref={endRef} aria-hidden className="h-8" />}
    </div>
  );
}
