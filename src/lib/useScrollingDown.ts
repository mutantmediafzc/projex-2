"use client";

import { useEffect, useRef, useState } from "react";

/**
 * True while the page is being scrolled down (past the first 40px), false as soon as it scrolls back up.
 * The phone top bar slides away and the dock shrinks on this, as in the client portal.
 */
export function useScrollingDown() {
  const [down, setDown] = useState(false);
  const last = useRef(0);
  useEffect(() => {
    last.current = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      const delta = y - last.current;
      if (Math.abs(delta) < 6) return;
      setDown(delta > 0 && y > 40);
      last.current = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return down;
}
