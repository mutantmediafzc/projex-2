"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { APPEARANCE_EVENT, APPEARANCE_KEY, applyAppearance } from "@/lib/appearance";

/** Keeps <html>'s theme and palette in step with the saved choice as the user moves between pages. */
export default function AppearanceSync() {
  const pathname = usePathname();
  useEffect(() => {
    const apply = () => {
      let raw: string | null = null;
      try {
        raw = localStorage.getItem(APPEARANCE_KEY);
      } catch {
        raw = null;
      }
      applyAppearance(pathname, raw);
    };
    apply();
    window.addEventListener(APPEARANCE_EVENT, apply);
    window.addEventListener("storage", apply);
    return () => {
      window.removeEventListener(APPEARANCE_EVENT, apply);
      window.removeEventListener("storage", apply);
    };
  }, [pathname]);
  return null;
}
