/** Shared shapes for Performance Marketing figures from Meta Ads and Google Ads (browser-safe). */

export type AdPlatform = "meta" | "google";

export type AdAccount = { id: string; name: string; currency: string | null; owner: string | null; status: string | null };
export type AdCampaignOption = { id: string; name: string; status: string | null; start: string | null; end: string | null };

/** How a Cream campaign maps to campaigns in the ad platforms (marketing_campaigns.ad_links). */
export type AdLink = { platform: AdPlatform; account_id: string; account_name: string; currency?: string | null; campaigns: { id: string; name: string }[] };

export type Totals = { spend: number; impressions: number; reach: number | null; clicks: number; leads: number; messages: number };
export type DayRow = { d: string; spend: number; impressions: number; clicks: number; leads: number; messages: number };
export type AdRow = { id: string; name: string; platform: AdPlatform; image: string | null; adset?: string | null; spend: number; impressions: number; clicks: number; leads: number; messages: number };
/** An ad set (Meta) or ad group (Google Ads). */
export type AdsetRow = { id: string; name: string; platform: AdPlatform; campaign?: string | null; spend: number; impressions: number; clicks: number; leads: number; messages: number };
export type PlatformFigures = { platform: AdPlatform; totals: Totals; days: DayRow[]; ads: AdRow[]; adsets?: AdsetRow[] };

/** One link's figures, or why they couldn't be read. */
export type LinkFigures = { link: AdLink; figures: PlatformFigures | null; error: string | null };

export const AD_PLATFORM_LABEL: Record<AdPlatform, string> = { meta: "Meta Ads", google: "Google Ads" };

export const emptyTotals = (): Totals => ({ spend: 0, impressions: 0, reach: null, clicks: 0, leads: 0, messages: 0 });

export function addTotals(a: Totals, b: Totals): Totals {
  return {
    spend: a.spend + b.spend,
    impressions: a.impressions + b.impressions,
    // Reach can't be added across platforms (the same person may be counted twice); keep it only when one platform has it.
    reach: a.reach == null ? b.reach : b.reach == null ? a.reach : a.reach + b.reach,
    clicks: a.clicks + b.clicks,
    leads: a.leads + b.leads,
    messages: a.messages + b.messages,
  };
}

/** Day rows from several platforms added together by date. */
export function mergeDays(lists: DayRow[][]): DayRow[] {
  const map = new Map<string, DayRow>();
  for (const list of lists)
    for (const row of list) {
      const cur = map.get(row.d) ?? { d: row.d, spend: 0, impressions: 0, clicks: 0, leads: 0, messages: 0 };
      map.set(row.d, { d: row.d, spend: cur.spend + row.spend, impressions: cur.impressions + row.impressions, clicks: cur.clicks + row.clicks, leads: cur.leads + row.leads, messages: cur.messages + row.messages });
    }
  return [...map.values()].sort((a, b) => a.d.localeCompare(b.d));
}
