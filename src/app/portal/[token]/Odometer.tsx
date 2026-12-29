"use client";

import { useEffect, useState } from "react";

/**
 * A figure whose digits roll into place, like an odometer: each digit is a 0–9 strip that slides to its
 * value when it first appears or changes. Anything that isn't a digit (⃃, K, %, /, commas) stays put.
 * Screen readers get the plain value.
 */
export default function Odometer({ value, className = "" }: { value: string; className?: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
    return () => cancelAnimationFrame(id);
  }, []);
  const chars = [...value];
  const digits = chars.filter((c) => /\d/.test(c)).length;
  let seen = 0;
  return (
    <span className={`inline-flex items-start align-bottom leading-[1.1em] tabular-nums ${className}`} aria-label={value} role="text">
      {chars.map((c, i) => {
        if (!/\d/.test(c))
          return (
            <span key={i} aria-hidden className="inline-block h-[1.1em] whitespace-pre leading-[1.1em]">
              {c}
            </span>
          );
        const d = Number(c);
        // Leftmost digits travel last, so the number settles from right to left.
        const order = digits - 1 - seen++;
        return (
          <span key={i} aria-hidden className="relative inline-block h-[1.1em] overflow-hidden leading-[1.1em]" style={{ width: "1ch" }}>
            <span
              className="portal-odo absolute left-0 top-0 flex w-full flex-col text-center"
              style={{ transform: `translateY(-${(shown ? d : 0) * 1.1}em)`, transitionDelay: `${order * 70}ms` }}
            >
              {Array.from({ length: 10 }, (_, k) => (
                <span key={k} className="h-[1.1em]">
                  {k}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}
