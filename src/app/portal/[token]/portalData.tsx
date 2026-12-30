"use client";

import { createContext, useContext } from "react";
import { formatMoney } from "@/lib/money";
import type { PortalOverview, PortalService } from "@/lib/portal";

export type { PortalOverview };

export type PortalSection = "home" | PortalService | "ads" | "website" | "invoices" | "receipts" | "approvals" | "services" | "settings";

export const SECTIONS: { key: PortalSection; label: string; path: string }[] = [
  { key: "home", label: "Home", path: "" },
  { key: "social", label: "Social Media", path: "/social" },
  { key: "seo", label: "SEO & GEO", path: "/seo" },
  { key: "email", label: "Email & WhatsApp", path: "/email" },
  { key: "ads", label: "Performance Marketing", path: "/ads" },
  { key: "website", label: "Website Development", path: "/website" },
  { key: "invoices", label: "Invoices", path: "/invoices" },
  { key: "receipts", label: "Receipts", path: "/receipts" },
  { key: "approvals", label: "Approvals", path: "/approvals" },
  { key: "services", label: "Services", path: "/services" },
  { key: "settings", label: "Settings", path: "/settings" },
];

/** The services, in order: the Services page and the desktop sidebar list these. */
export const SERVICE_KEYS: PortalSection[] = ["social", "seo", "email", "ads", "website"];

/** Short names for the phone tab bar. */
export const SHORT: Record<PortalSection, string> = { home: "Home", social: "Social", seo: "SEO", email: "Email", ads: "Ads", website: "Website", invoices: "Finance", receipts: "Receipts", approvals: "Approvals", services: "Services", settings: "Settings" };

type Ctx = { token: string; data: PortalOverview | null; error: string | null; reload: () => void };
export const PortalContext = createContext<Ctx>({ token: "", data: null, error: null, reload: () => {} });
export const usePortal = () => useContext(PortalContext);

/** The sections this client has something in (Home always). */
export function availableSections(data: PortalOverview | null) {
  if (!data) return SECTIONS.filter((s) => s.key === "home");
  return SECTIONS.filter((s) => {
    if (s.key === "home" || s.key === "approvals" || s.key === "services" || s.key === "settings") return true;
    if (s.key === "social" || s.key === "seo" || s.key === "email") return data.calendars.some((c) => c.service === s.key);
    if (s.key === "ads") return data.ads.length > 0;
    if (s.key === "website") return data.websites.length > 0;
    if (s.key === "receipts") return (data.receipts ?? []).length > 0;
    return data.invoices.length > 0;
  });
}

export function waitingFor(data: PortalOverview | null, key: PortalSection) {
  if (!data) return 0;
  return data.calendars.filter((c) => key === "home" || c.service === key).reduce((n, c) => n + c.waiting, 0);
}

/** "⃃ 6,000" for AED (the Dirham sign), "USD 6,000" otherwise; fils only under 100. */
export function money(amount: number, currency = "AED") {
  return formatMoney(amount < 100 ? Math.round(amount * 100) / 100 : Math.round(amount), currency, amount < 100 ? "auto" : 0);
}
