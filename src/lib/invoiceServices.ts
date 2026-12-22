/** The service each quote/invoice line item is for. It decides which team the revenue counts towards in Finance > Revenue Tracker. */

export type RevenueTeam = "integrated" | "growth" | "digital";

export const REVENUE_TEAMS: { key: RevenueTeam; label: string }[] = [
  { key: "integrated", label: "Integrated Marketing & Creative" },
  { key: "growth", label: "Growth Marketing" },
  { key: "digital", label: "Digital Products" },
];

export const INVOICE_SERVICES = [
  { key: "social_media", label: "Social Media Management", team: "integrated" },
  { key: "content", label: "Content Creation & Shoots", team: "integrated" },
  { key: "branding", label: "Branding & Design", team: "integrated" },
  { key: "email_whatsapp", label: "Email & WhatsApp Marketing", team: "integrated" },
  { key: "seo_geo", label: "SEO & GEO", team: "growth" },
  { key: "performance", label: "Performance Marketing (Ads)", team: "growth" },
  { key: "web_app", label: "Website & App Development", team: "digital" },
  { key: "amc", label: "AMC, Hosting & Maintenance", team: "digital" },
] as const satisfies readonly { key: string; label: string; team: RevenueTeam }[];

export type InvoiceService = (typeof INVOICE_SERVICES)[number]["key"];

export function serviceLabel(key: string | null | undefined) {
  return INVOICE_SERVICES.find((service) => service.key === key)?.label ?? "No service";
}

export function serviceTeam(key: string | null | undefined): RevenueTeam | null {
  return INVOICE_SERVICES.find((service) => service.key === key)?.team ?? null;
}
