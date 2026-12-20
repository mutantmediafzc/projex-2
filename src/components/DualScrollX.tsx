"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Horizontal scroll area with a scrollbar above and below the content, both always visible and kept in step.
 * For wide tables, so people without a trackpad can scroll sideways from either end.
 */
export default function DualScrollX({ children, className = "" }: { children: ReactNode; className?: string }) {
  const topRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [overflowing, setOverflowing] = useState(false);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const measure = () => {
      setWidth(body.scrollWidth);
      setOverflowing(body.scrollWidth > body.clientWidth + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    if (body.firstElementChild) observer.observe(body.firstElementChild);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const top = topRef.current;
    const body = bodyRef.current;
    if (!top || !body) return;
    let syncing = false;
    const follow = (from: HTMLDivElement, to: HTMLDivElement) => () => {
      if (syncing) {
        syncing = false;
        return;
      }
      syncing = true;
      to.scrollLeft = from.scrollLeft;
    };
    const onTop = follow(top, body);
    const onBody = follow(body, top);
    top.addEventListener("scroll", onTop, { passive: true });
    body.addEventListener("scroll", onBody, { passive: true });
    return () => {
      top.removeEventListener("scroll", onTop);
      body.removeEventListener("scroll", onBody);
    };
  }, [overflowing]);

  return (
    <div className={className}>
      {overflowing && (
        <div ref={topRef} className="dual-scroll overflow-x-auto overflow-y-hidden border-b border-slate-200" aria-hidden>
          <div style={{ width, height: 1 }} />
        </div>
      )}
      <div ref={bodyRef} className="dual-scroll overflow-x-auto">
        {children}
      </div>
    </div>
  );
}
