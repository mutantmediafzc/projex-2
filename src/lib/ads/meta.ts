import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { graph } from "@/lib/social/meta";
import type { AdAccount, AdCampaignOption, AdRow, AdsetRow, DayRow, PlatformFigures } from "@/lib/ads/types";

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

type AccountRow = { id: string; name: string; currency?: string; account_status?: number; business?: { name?: string } };
const ACCOUNT_FIELDS = "id,name,currency,account_status,business{name}";

/** The permissions the connected Meta login actually has, to explain a refusal. */
async function grantedPermissions() {
  try {
    const res = await graph<{ data?: { permission: string; status: string }[] }>("me/permissions", { access_token: await token() });
    return (res.data ?? []).filter((p) => p.status === "granted").map((p) => p.permission);
  } catch {
    return null;
  }
}

/**
 * Ad accounts the login can read. A Facebook Login for Business token may not support /me/adaccounts, so the
 * accounts are also read through the businesses it can see (their own ad accounts and their clients' ones).
 */
export async function metaAccounts(): Promise<AdAccount[]> {
  let rows: AccountRow[] = [];
  let firstError: unknown = null;
  try {
    rows = await all<AccountRow>("me/adaccounts", { fields: ACCOUNT_FIELDS });
  } catch (error) {
    firstError = error;
  }
  if (!rows.length) {
    try {
      const businesses = await all<{ id: string; name: string }>("me/businesses", { fields: "id,name" });
      const lists = await Promise.all(
        businesses.flatMap((b) => [
          all<AccountRow>(`${b.id}/owned_ad_accounts`, { fields: ACCOUNT_FIELDS }).catch(() => [] as AccountRow[]),
          all<AccountRow>(`${b.id}/client_ad_accounts`, { fields: ACCOUNT_FIELDS }).catch(() => [] as AccountRow[]),
        ]),
      );
      const seen = new Map<string, AccountRow>();
      for (const row of lists.flat()) seen.set(row.id, row);
      rows = [...seen.values()];
    } catch (error) {
      firstError ??= error;
    }
  }
  if (!rows.length && firstError) {
    const granted = await grantedPermissions();
    if (granted && !granted.includes("ads_read") && !granted.includes("ads_management"))
      throw new Error("The Meta login hasn't given Cream the ads_read permission. Add ads_read to Cream's Facebook Login for Business configuration, then click Connect Meta Ads again.");
    throw firstError instanceof Error ? firstError : new Error("Couldn't read the Meta ad accounts.");
  }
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
  adset_id?: string;
  adset_name?: string;
  campaign_name?: string;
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

  type AdNode = { id: string; creative?: { thumbnail_url?: string; image_url?: string } };
  const [totalRes, days, ads, adsets, adNodes] = await Promise.all([
    graph<{ data?: InsightRow[] }>(`${accountId}/insights`, { level: "account", filtering, time_range, fields, access_token }),
    all<InsightRow>(`${accountId}/insights`, { level: "account", filtering, time_range, time_increment: 1, fields: `date_start,${fields}` }, 2000),
    all<InsightRow>(`${accountId}/insights`, { level: "ad", filtering, time_range, fields: `ad_id,ad_name,adset_name,${fields}` }, 500),
    all<InsightRow>(`${accountId}/insights`, { level: "adset", filtering, time_range, fields: `adset_id,adset_name,campaign_name,${fields}` }, 500),
    // The ads' creatives, for the thumbnails (a square preview of each ad).
    all<AdNode>(`${accountId}/ads`, { filtering, fields: "id,creative{thumbnail_url,image_url}", thumbnail_width: 320, thumbnail_height: 320 }, 500).catch((e: unknown) => {
      console.warn("[meta ads] thumbnails", e instanceof Error ? e.message : e);
      return [] as AdNode[];
    }),
  ]);

  const thumbs = new Map<string, string>();
  for (const node of adNodes) {
    const url = node.creative?.thumbnail_url || node.creative?.image_url;
    if (url) thumbs.set(node.id, url);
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
    adset: a.adset_name ?? null,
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
    adsets: adsets.map(
      (a): AdsetRow => ({
        id: a.adset_id ?? "",
        name: a.adset_name ?? "",
        platform: "meta",
        campaign: a.campaign_name ?? null,
        spend: num(a.spend),
        impressions: num(a.impressions),
        clicks: num(a.inline_link_clicks ?? a.clicks),
        leads: count(a.actions, LEAD_TYPES),
        messages: count(a.actions, MESSAGE_TYPES),
      }),
    ),
  };
}

/** Just the totals, for the campaign list's preview (one request). */
export async function metaTotals(accountId: string, campaignIds: string[], from: string, to: string) {
  const access_token = await token();
  const res = await graph<{ data?: InsightRow[] }>(`${accountId}/insights`, {
    level: "account",
    filtering: JSON.stringify([{ field: "campaign.id", operator: "IN", value: campaignIds }]),
    time_range: JSON.stringify({ since: from, until: to }),
    fields: "spend,impressions,reach,clicks,inline_link_clicks,actions",
    access_token,
  });
  const t = res.data?.[0];
  return {
    spend: num(t?.spend),
    impressions: num(t?.impressions),
    reach: t?.reach != null ? num(t.reach) : null,
    clicks: num(t?.inline_link_clicks ?? t?.clicks),
    leads: count(t?.actions, LEAD_TYPES),
    messages: count(t?.actions, MESSAGE_TYPES),
  };
}
