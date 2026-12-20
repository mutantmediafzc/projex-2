"use client";

import { supabaseClient } from "@/lib/supabaseClient";
import { REQUEST_SELECT, SOCIAL_POST_SELECT, requestToItem, socialPostToItem, type CreativeItem } from "@/lib/creatives";

/**
 * Loads Creatives items: social media posts (from active and paused Social Media calendars), ad creatives and branding requests.
 * Filter by client (companyId) or by project (projectId: requests made for that project only).
 */
export async function loadCreativeItems(filter: { companyId?: string | null; projectId?: string | null } = {}) {
  const { companyId = null, projectId = null } = filter;

  let social = supabaseClient.from("social_posts").select(SOCIAL_POST_SELECT).eq("project.service", "social").in("project.status", ["active", "paused"]);
  if (companyId) social = social.eq("project.company_id", companyId);
  if (projectId) social = social.eq("creative_brief->>project_id", projectId);

  let ads = supabaseClient.from("ad_creatives").select(REQUEST_SELECT);
  let branding = supabaseClient.from("branding_requests").select(REQUEST_SELECT);
  if (companyId) {
    ads = ads.eq("company_id", companyId);
    branding = branding.eq("company_id", companyId);
  }
  if (projectId) {
    ads = ads.eq("project_id", projectId);
    branding = branding.eq("project_id", projectId);
  }

  const [socialRes, adsRes, brandingRes] = await Promise.all([social.order("scheduled_date", { ascending: true }), ads, branding]);
  const error = socialRes.error?.message ?? adsRes.error?.message ?? brandingRes.error?.message ?? null;
  const items: CreativeItem[] = [
    ...((socialRes.data ?? []) as Record<string, unknown>[]).map(socialPostToItem),
    ...((adsRes.data ?? []) as Record<string, unknown>[]).map((row) => requestToItem("ad", row)),
    ...((brandingRes.data ?? []) as Record<string, unknown>[]).map((row) => requestToItem("branding", row)),
  ].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
  return { items, error };
}

export async function loadUserNames() {
  const { data } = await supabaseClient.from("users").select("id, full_name, email");
  const names: Record<string, string> = {};
  ((data ?? []) as { id: string; full_name: string | null; email: string | null }[]).forEach((user) => {
    names[user.id] = user.full_name || user.email || "Unknown";
  });
  return names;
}
