/** Performance Marketing campaigns (table marketing_campaigns). */

import { formatMoney as sharedFormatMoney } from "@/lib/money";
import type { AdLink } from "@/lib/ads/types";

export type CampaignObjective = "brand_awareness" | "lead_generation" | "messaging" | "website_traffic";

export type PlatformBudget = { platform: string; amount: number };

export type AdCampaign = {
  id: string;
  project_id: string;
  name: string;
  objective: CampaignObjective | null;
  start_date: string | null;
  end_date: string | null;
  platform_budgets: PlatformBudget[];
  currency: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  /** The Meta / Google Ads campaigns this campaign is made of, for its Analytics and Report tabs. */
  ad_links?: AdLink[];
  project?: { id: string; name: string; company: { id: string; name: string; logo_url: string | null } | null } | null;
};

export const CAMPAIGN_SELECT =
  "id, project_id, name, objective, start_date, end_date, platform_budgets, currency, description, is_active, created_at, ad_links, project:projects(id, name, company:companies(id, name, logo_url))";

export const OBJECTIVES: { key: CampaignObjective; label: string; chip: string }[] = [
  { key: "brand_awareness", label: "Brand Awareness", chip: "bg-violet-50 text-violet-700 ring-violet-200" },
  { key: "lead_generation", label: "Lead Generation", chip: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  { key: "messaging", label: "Messaging", chip: "bg-sky-50 text-sky-700 ring-sky-200" },
  { key: "website_traffic", label: "Website Traffic", chip: "bg-amber-50 text-amber-800 ring-amber-200" },
];

export const PLATFORMS: { key: string; label: string; colour: string }[] = [
  { key: "meta", label: "Meta (Facebook & Instagram)", colour: "#1877F2" },
  { key: "google", label: "Google Ads", colour: "#34A853" },
  { key: "tiktok", label: "TikTok", colour: "#111111" },
  { key: "snapchat", label: "Snapchat", colour: "#E6CC00" },
  { key: "linkedin", label: "LinkedIn", colour: "#0A66C2" },
  { key: "youtube", label: "YouTube", colour: "#FF0000" },
  { key: "chatgpt", label: "ChatGPT", colour: "#10A37F" },
  { key: "x", label: "X", colour: "#64748B" },
];

export function platformMeta(key: string) {
  return PLATFORMS.find((platform) => platform.key === key) ?? { key, label: key, colour: "#94A3B8" };
}

export function objectiveMeta(key: string | null) {
  return OBJECTIVES.find((objective) => objective.key === key) ?? null;
}

export function totalBudget(campaign: Pick<AdCampaign, "platform_budgets">) {
  return (campaign.platform_budgets ?? []).reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
}

export type CampaignStatus = "Upcoming" | "Live" | "Ended" | "Paused" | "No dates";

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function campaignStatus(campaign: Pick<AdCampaign, "start_date" | "end_date" | "is_active">): CampaignStatus {
  if (!campaign.is_active) return "Paused";
  const today = todayKey();
  if (!campaign.start_date) return "No dates";
  if (campaign.start_date > today) return "Upcoming";
  if (campaign.end_date && campaign.end_date < today) return "Ended";
  return "Live";
}

export const STATUS_PILL: Record<CampaignStatus, string> = {
  Live: "bg-green-50 text-green-700 ring-green-200",
  Upcoming: "bg-sky-50 text-sky-700 ring-sky-200",
  Ended: "bg-slate-100 text-slate-600 ring-slate-200",
  Paused: "bg-amber-50 text-amber-800 ring-amber-200",
  "No dates": "bg-slate-50 text-slate-500 ring-slate-200",
};

export function money(amount: number, currency = "AED") {
  return sharedFormatMoney(Math.round(amount), currency, 0);
}

export function formatRange(start: string | null, end: string | null) {
  const fmt = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  if (!start && !end) return "No dates";
  if (start && !end) return `From ${fmt(start)}`;
  if (!start && end) return `Until ${fmt(end)}`;
  return `${fmt(start!)} to ${fmt(end!)}`;
}
