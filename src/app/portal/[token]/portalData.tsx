"use client";

import { createContext, useContext } from "react";
import type { PortalOverview, PortalService } from "@/lib/portal";

export type { PortalOverview };

export type PortalSection = "home" | PortalService | "ads" | "website" | "invoices";

export const SECTIONS: { key: PortalSection; label: string; path: string }[] = [
  { key: "home", label: "Home", path: "" },
  { key: "social", label: "Social Media", path: "/social" },
  { key: "seo", label: "SEO & GEO", path: "/seo" },
  { key: "email", label: "Email & WhatsApp", path: "/email" },
  { key: "ads", label: "Performance Marketing", path: "/ads" },
  { key: "website", label: "Website Development", path: "/website" },
  { key: "invoices", label: "Invoices", path: "/invoices" },
];

/** Short names for the phone tab bar. */
export const SHORT: Record<PortalSection, string> = { home: "Home", social: "Social", seo: "SEO", email: "Email", ads: "Ads", website: "Website", invoices: "Invoices" };

type Ctx = { token: string; data: PortalOverview | null; error: string | null; reload: () => void };
export const PortalContext = createContext<Ctx>({ token: "", data: null, error: null, reload: () => {} });
export const usePortal = () => useContext(PortalContext);

/** The sections this client has something in (Home always). */
export function availableSections(data: PortalOverview | null) {
  if (!data) return SECTIONS.filter((s) => s.key === "home");
  return SECTIONS.filter((s) => {
    if (s.key === "home") return true;
    if (s.key === "social" || s.key === "seo" || s.key === "email") return data.calendars.some((c) => c.service === s.key);
    if (s.key === "ads") return data.ads.length > 0;
    if (s.key === "website") return data.websites.length > 0;
    return data.invoices.length > 0;
  });
}

export function waitingFor(data: PortalOverview | null, key: PortalSection) {
  if (!data) return 0;
  return data.calendars.filter((c) => key === "home" || c.service === key).reduce((n, c) => n + c.waiting, 0);
}

export function money(amount: number, currency = "AED") {
  return `${currency} ${amount.toLocaleString("en-GB", { maximumFractionDigits: amount < 100 ? 2 : 0 })}`;
}
