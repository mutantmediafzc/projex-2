import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { graph } from "@/lib/social/meta";
import type { AdAccount, AdCampaignOption, AdRow, DayRow, PlatformFigures } from "@/lib/ads/types";

/**
 * Server-only: Meta Ads reporting through the one Meta login connected in Cream (Mutant Media, a
 * partner on the clients' ad accounts). Needs the ads_read permission on Cream's Meta app.
 */

export async function metaAdsToken() {
  const { data } = await supabaseAdmin.from("ads_connections").select("user_token, token_expires_at").eq("provider", "meta").maybeSingle();
  if (!data?.user_token) return null;
  return data.user_token as string;
}

export async function metaAdsStatus() {
  const { data } = await supabaseAdmin.from("ads_connections").select("account_name, token_expires_at, connected_at").eq("provider", "meta").maybeSingle();
  return data ? { name: data.account_name as string | null, expires: data.token_expires_at as string | null, connectedAt: data.connected_at as string } : null;
}

async function token() {
  const value = await metaAdsToken();
  if (!value) throw new Error("Meta Ads isn't connected yet. Connect it once in Performance Marketing.");
  return value;
}

type Paged<T> = { data?: T[]; paging?: { cursors?: { after?: string }; next?: string } };

async function all<T>(path: string, params: Record<string, string | number>, max = 1000) {
  const access_token = await token();
  const out: T[] = [];
  let after: string | undefined;
  do {
    const res = await graph<Paged<T>>(path, { ...params, limit: 200, access_token, ...(after ? { after } : {}) });
    out.push(...(res.data ?? []));
    after = res.paging?.next ? res.paging.cursors?.after : undefined;
  } while (after && out.length < max);
  return out;
}

const STATUS: Record<number, string> = { 1: "Active", 2: "Disabled", 3: "Unsettled", 7: "Pending review", 9: "In grace period", 100: "Pending closure", 101: "Closed" };

export async function metaAccounts(): Promise<AdAccount[]> {
  const rows = await all<{ id: string; name: string; currency?: string; account_status?: number; business?: { name?: string } }>("me/adaccounts", {
    fields: "id,name,currency,account_status,business{name}",
  });
  return rows
    .map((r) => ({ id: r.id, name: r.name, currency: r.currency ?? null, owner: r.business?.name ?? null, status: r.account_status ? (STATUS[r.account_status] ?? null) : null }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function metaCampaigns(accountId: string): Promise<AdCampaignOption[]> {
  const rows = await all<{ id: string; name: string; effective_status?: string; start_time?: string; stop_time?: string; objective?: string }>(`${accountId}/campaigns`, {
    fields: "id,name,effective_status,start_time,stop_time,objective",
  });
  return rows.map((r) => ({ id: r.id, name: r.name, status: r.effective_status ?? null, start: r.start_time?.slice(0, 10) ?? null, end: r.stop_time?.slice(0, 10) ?? null }));
}

type Action = { action_type: string; value: string };
type InsightRow = {
  date_start?: string;
  campaign_id?: string;
  ad_id?: string;
  ad_name?: string;
  spend?: string;
  impressions?: string;
  reach?: string;
  clicks?: string;
  inline_link_clicks?: string;
  actions?: Action[];
};

// What counts as a result, by objective: leads from forms and the site, conversations started, and link clicks for traffic.
const LEAD_TYPES = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead", "onsite_web_lead"];
const MESSAGE_TYPES = ["onsite_conversion.messaging_conversation_started_7d"];

function count(actions: Action[] | undefined, types: string[]) {
  if (!actions?.length) return 0;
  // Meta reports the same lead under several action types; take the largest rather than adding them up.
  return types.reduce((best, type) => Math.max(best, Number(actions.find((a) => a.action_type === type)?.value ?? 0)), 0);
}

const num = (v?: string) => Number(v ?? 0) || 0;

/** Figures for the chosen Meta campaigns in one ad account over a date range. */
export async function metaFigures(accountId: string, campaignIds: string[], from: string, to: string): Promise<PlatformFigures> {
  const access_token = await token();
  const filtering = JSON.stringify([{ field: "campaign.id", operator: "IN", value: campaignIds }]);
  const time_range = JSON.stringify({ since: from, until: to });
  const fields = "spend,impressions,reach,clicks,inline_link_clicks,actions";

  const [totalRes, days, ads] = await Promise.all([
    graph<{ data?: InsightRow[] }>(`${accountId}/insights`, { level: "account", filtering, time_range, fields, access_token }),
    all<InsightRow>(`${accountId}/insights`, { level: "account", filtering, time_range, time_increment: 1, fields: `date_start,${fields}` }, 2000),
    all<InsightRow>(`${accountId}/insights`, { level: "ad", filtering, time_range, fields: `ad_id,ad_name,${fields}` }, 500),
  ]);

  // Thumbnails for the ads table.
  const thumbs = new Map<string, string>();
  const ids = ads.map((a) => a.ad_id).filter((id): id is string => Boolean(id)).slice(0, 50);
  if (ids.length) {
    const res = await graph<Record<string, { creative?: { thumbnail_url?: string; image_url?: string } }>>("", {
      ids: ids.join(","),
      fields: "creative{thumbnail_url,image_url}",
      access_token,
    }).catch(() => ({}) as Record<string, { creative?: { thumbnail_url?: string; image_url?: string } }>);
    for (const [id, value] of Object.entries(res)) {
      const url = value.creative?.image_url || value.creative?.thumbnail_url;
      if (url) thumbs.set(id, url);
    }
  }

  const t = totalRes.data?.[0];
  const dayRows: DayRow[] = days.map((d) => ({
    d: d.date_start ?? "",
    spend: num(d.spend),
    impressions: num(d.impressions),
    clicks: num(d.inline_link_clicks ?? d.clicks),
    leads: count(d.actions, LEAD_TYPES),
    messages: count(d.actions, MESSAGE_TYPES),
  }));
  const adRows: AdRow[] = ads.map((a) => ({
    id: a.ad_id ?? "",
    name: a.ad_name ?? "",
    platform: "meta",
    image: a.ad_id ? (thumbs.get(a.ad_id) ?? null) : null,
    spend: num(a.spend),
    impressions: num(a.impressions),
    clicks: num(a.inline_link_clicks ?? a.clicks),
    leads: count(a.actions, LEAD_TYPES),
    messages: count(a.actions, MESSAGE_TYPES),
  }));
  return {
    platform: "meta",
    totals: {
      spend: num(t?.spend),
      impressions: num(t?.impressions),
      reach: t?.reach != null ? num(t.reach) : null,
      clicks: num(t?.inline_link_clicks ?? t?.clicks),
      leads: count(t?.actions, LEAD_TYPES),
      messages: count(t?.actions, MESSAGE_TYPES),
    },
    days: dayRows,
    ads: adRows,
  };
}
