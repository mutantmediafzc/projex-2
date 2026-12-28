import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { connectionAccessToken } from "@/lib/google/oauth";
import type { AdAccount, AdCampaignOption, AdRow, AdsetRow, DayRow, PlatformFigures } from "@/lib/ads/types";

/**
 * Server-only: Google Ads reporting through Cream's Google reporting login (Mutant's production
 * account, which clients add to their Google Ads accounts). Needs the adwords scope on that login and
 * Google Ads API access on Cream's Google Cloud project. A developer token is optional (GOOGLE_ADS_DEVELOPER_TOKEN).
 */

const API = "https://googleads.googleapis.com/v26";
const ADWORDS = "https://www.googleapis.com/auth/adwords";

export async function googleAdsStatus() {
  const { data } = await supabaseAdmin.from("seo_google_connection").select("google_email, scopes").eq("id", "default").maybeSingle();
  if (!data) return null;
  return { email: data.google_email as string, ready: String(data.scopes ?? "").includes(ADWORDS) };
}

async function headers(loginCustomerId?: string | null) {
  const status = await googleAdsStatus();
  if (!status) throw new Error("Google isn't connected in Cream yet.");
  if (!status.ready) throw new Error("Reconnect Google in Cream and allow Google Ads, so Cream can read the ad accounts.");
  const token = await connectionAccessToken();
  if (!token) throw new Error("Google isn't connected in Cream yet.");
  const h: Record<string, string> = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  if (process.env.GOOGLE_ADS_DEVELOPER_TOKEN) h["developer-token"] = process.env.GOOGLE_ADS_DEVELOPER_TOKEN;
  if (loginCustomerId) h["login-customer-id"] = loginCustomerId;
  return h;
}

type GoogleError = { error?: { message?: string; details?: { errors?: { message?: string }[] }[] } };
const reason = (body: GoogleError, status: number) => body.error?.details?.[0]?.errors?.[0]?.message || body.error?.message || `Google Ads answered ${status}.`;

/** Runs a GAQL query, every page. */
async function search<T>(customerId: string, query: string, loginCustomerId?: string | null): Promise<T[]> {
  const out: T[] = [];
  let pageToken: string | undefined;
  do {
    const res = await fetch(`${API}/customers/${customerId}/googleAds:search`, {
      method: "POST",
      headers: await headers(loginCustomerId),
      body: JSON.stringify({ query, ...(pageToken ? { pageToken } : {}) }),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => ({}))) as GoogleError & { results?: T[]; nextPageToken?: string };
    if (!res.ok) throw new Error(reason(body, res.status));
    out.push(...(body.results ?? []));
    pageToken = body.nextPageToken;
  } while (pageToken && out.length < 20_000);
  return out;
}

const clean = (id: string) => id.replace(/\D/g, "");

/** Every Google Ads account the login can open directly (managers are listed too, so their accounts show). */
export async function googleAccounts(): Promise<AdAccount[]> {
  const res = await fetch(`${API}/customers:listAccessibleCustomers`, { headers: await headers(), cache: "no-store" });
  const body = (await res.json().catch(() => ({}))) as GoogleError & { resourceNames?: string[] };
  if (!res.ok) throw new Error(reason(body, res.status));
  const ids = (body.resourceNames ?? []).map((r) => r.split("/")[1]);
  const rows = await Promise.all(
    ids.map(async (id): Promise<AdAccount | null> => {
      try {
        const [row] = await search<{ customer: { id: string; descriptiveName?: string; currencyCode?: string; manager?: boolean; status?: string } }>(
          id,
          "SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.manager, customer.status FROM customer",
        );
        if (!row || row.customer.manager) return null;
        return { id, name: row.customer.descriptiveName || id, currency: row.customer.currencyCode ?? null, owner: null, status: row.customer.status ?? null };
      } catch {
        return null;
      }
    }),
  );
  return rows.filter((r): r is AdAccount => Boolean(r)).sort((a, b) => a.name.localeCompare(b.name));
}

export async function googleCampaigns(customerId: string): Promise<AdCampaignOption[]> {
  const rows = await search<{ campaign: { id: string; name: string; status?: string; startDate?: string; endDate?: string } }>(
    clean(customerId),
    "SELECT campaign.id, campaign.name, campaign.status, campaign.start_date, campaign.end_date FROM campaign WHERE campaign.status != 'REMOVED' ORDER BY campaign.name",
  );
  return rows.map((r) => ({ id: r.campaign.id, name: r.campaign.name, status: r.campaign.status ?? null, start: r.campaign.startDate ?? null, end: r.campaign.endDate ?? null }));
}

type Metrics = { costMicros?: string; impressions?: string; clicks?: string; conversions?: number };
const n = (v?: string | number) => Number(v ?? 0) || 0;
const spendOf = (m?: Metrics) => n(m?.costMicros) / 1_000_000;

/** Figures for the chosen Google Ads campaigns in one account. Results are Google Ads conversions. */
export async function googleFigures(customerId: string, campaignIds: string[], from: string, to: string): Promise<PlatformFigures> {
  const id = clean(customerId);
  const list = campaignIds.map((c) => clean(c)).filter(Boolean).join(",");
  const where = `campaign.id IN (${list}) AND segments.date BETWEEN '${from}' AND '${to}'`;
  const [days, ads] = await Promise.all([
    search<{ segments: { date: string }; metrics: Metrics }>(id, `SELECT segments.date, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM campaign WHERE ${where}`),
    search<{ adGroup?: { name?: string }; adGroupAd: { ad: { id: string; name?: string; type?: string; responsiveSearchAd?: { headlines?: { text?: string }[] } } }; metrics: Metrics }>(
      id,
      `SELECT ad_group.name, ad_group_ad.ad.id, ad_group_ad.ad.name, ad_group_ad.ad.type, ad_group_ad.ad.responsive_search_ad.headlines, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM ad_group_ad WHERE ${where}`,
    ),
  ]);
  const groups = await search<{ campaign?: { name?: string }; adGroup: { id: string; name?: string }; metrics: Metrics }>(
    id,
    `SELECT campaign.name, ad_group.id, ad_group.name, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM ad_group WHERE ${where}`,
  ).catch(() => []);
  const byGroup = new Map<string, AdsetRow>();
  for (const r of groups) {
    const cur = byGroup.get(r.adGroup.id) ?? { id: r.adGroup.id, name: r.adGroup.name ?? r.adGroup.id, platform: "google" as const, campaign: r.campaign?.name ?? null, spend: 0, impressions: 0, clicks: 0, leads: 0, messages: 0 };
    cur.spend += spendOf(r.metrics);
    cur.impressions += n(r.metrics.impressions);
    cur.clicks += n(r.metrics.clicks);
    cur.leads += n(r.metrics.conversions);
    byGroup.set(r.adGroup.id, cur);
  }

  const byDay = new Map<string, DayRow>();
  for (const r of days) {
    const cur = byDay.get(r.segments.date) ?? { d: r.segments.date, spend: 0, impressions: 0, clicks: 0, leads: 0, messages: 0 };
    cur.spend += spendOf(r.metrics);
    cur.impressions += n(r.metrics.impressions);
    cur.clicks += n(r.metrics.clicks);
    cur.leads += n(r.metrics.conversions);
    byDay.set(r.segments.date, cur);
  }
  const byAd = new Map<string, AdRow>();
  for (const r of ads) {
    const ad = r.adGroupAd.ad;
    const name = ad.name || ad.responsiveSearchAd?.headlines?.[0]?.text || `${(ad.type ?? "Ad").replace(/_/g, " ").toLowerCase()} ${ad.id}`;
    const cur = byAd.get(ad.id) ?? { id: ad.id, name, platform: "google" as const, image: null, adset: r.adGroup?.name ?? null, spend: 0, impressions: 0, clicks: 0, leads: 0, messages: 0 };
    cur.spend += spendOf(r.metrics);
    cur.impressions += n(r.metrics.impressions);
    cur.clicks += n(r.metrics.clicks);
    cur.leads += n(r.metrics.conversions);
    byAd.set(ad.id, cur);
  }
  const dayRows = [...byDay.values()].sort((a, b) => a.d.localeCompare(b.d));
  const sum = (key: "spend" | "impressions" | "clicks" | "leads") => dayRows.reduce((s, r) => s + r[key], 0);
  return {
    platform: "google",
    totals: { spend: sum("spend"), impressions: sum("impressions"), reach: null, clicks: sum("clicks"), leads: Math.round(sum("leads") * 10) / 10, messages: 0 },
    days: dayRows,
    ads: [...byAd.values()],
    adsets: [...byGroup.values()],
  };
}

/** Just the totals, for the campaign list's preview (one query). */
export async function googleTotals(customerId: string, campaignIds: string[], from: string, to: string) {
  const list = campaignIds.map((c) => clean(c)).filter(Boolean).join(",");
  const rows = await search<{ metrics: Metrics }>(
    clean(customerId),
    `SELECT campaign.id, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM campaign WHERE campaign.id IN (${list}) AND segments.date BETWEEN '${from}' AND '${to}'`,
  );
  const sum = (f: (m: Metrics) => number) => rows.reduce((s, r) => s + f(r.metrics), 0);
  return { spend: sum(spendOf), impressions: sum((m) => n(m.impressions)), reach: null, clicks: sum((m) => n(m.clicks)), leads: Math.round(sum((m) => n(m.conversions)) * 10) / 10, messages: 0 };
}
