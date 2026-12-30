"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

/** Plays the portal's gentle entrance each time a page opens (keyed by path, so it reruns on navigation). */
export default function PageEnter({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="cream-enter">
      {children}
    </div>
  );
}
