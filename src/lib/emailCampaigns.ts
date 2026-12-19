/** Shared definitions for Email & WhatsApp campaigns (stored in email_campaigns). */
import type { ArticleStatus } from "@/lib/seoArticles";

export type Channel = "email" | "whatsapp";

export type Campaign = {
  id: string;
  project_id: string;
  campaign_type: Channel;
  status: ArticleStatus;
  scheduled_date: string | null;
  scheduled_time: string | null;
  title: string | null;
  title_ar: string | null;
  content: string | null;
  content_ar: string | null;
  image_url: string | null;
  created_at: string;
  updated_at: string | null;
};

export const CAMPAIGN_FIELDS =
  "id, project_id, campaign_type, status, scheduled_date, scheduled_time, title, title_ar, content, content_ar, image_url, created_at, updated_at";

export const CHANNELS: { key: Channel; label: string }[] = [
  { key: "email", label: "Email" },
  { key: "whatsapp", label: "WhatsApp" },
];

export function channelLabel(channel: string | null | undefined) {
  return CHANNELS.find((item) => item.key === channel)?.label ?? "Email";
}
