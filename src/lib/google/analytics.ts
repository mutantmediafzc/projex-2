import { googleAccessToken, SCOPES } from "@/lib/google/auth";

/** Server-only: GA4 Data API for one client property. */

type ReportRow = { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] };

async function runReport(propertyId: string, body: Record<string, unknown>) {
  const token = await googleAccessToken([SCOPES.analytics]);
  const response = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json()) as { rows?: ReportRow[]; error?: { message?: string } };
  if (!response.ok) {
    const message = payload.error?.message ?? `HTTP ${response.status}`;
    if (response.status === 403) throw new Error(`GA4: Cream has no access to property ${propertyId}. Give production@mutant.ae access to it in GA4. (${message})`);
    throw new Error(`GA4: ${message}`);
  }
  return payload.rows ?? [];
}

/** Website click groups, per the monthly report rule: Leads = forms and purchases; Website clicks = WhatsApp, Email, Calls, Address, Socials. */
export const DEFAULT_EVENT_GROUPS: Record<string, RegExp> = {
  leads: /(generate_lead|form_submit|form_submission|submit_form|purchase|enquir|inquir|^lead$|lead_form|contact_form_sent)/i,
  whatsapp: /whatsapp/i,
  email: /(email|mailto)/i,
  call: /(call|phone|(^|_)tel(_|$))/i,
  address: /(address|direction|map_click|location_click)/i,
  social: /(social|instagram|facebook|linkedin|tiktok|youtube|twitter|x_click)/i,
};

const num = (v?: string) => Number(v ?? 0) || 0;

export async function analyticsMonth(propertyId: string, startDate: string, endDate: string, overrides: Record<string, string[]> = {}) {
  const dateRanges = [{ startDate, endDate }];
  const [channels, totals, events] = await Promise.all([
    runReport(propertyId, {
      dateRanges,
      dimensions: [{ name: "sessionDefaultChannelGroup" }],
      metrics: [{ name: "sessions" }, { name: "engagementRate" }, { name: "averageSessionDuration" }],
      orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
    }),
    runReport(propertyId, { dateRanges, metrics: [{ name: "sessions" }, { name: "engagementRate" }, { name: "averageSessionDuration" }] }),
    runReport(propertyId, { dateRanges, dimensions: [{ name: "eventName" }], metrics: [{ name: "eventCount" }], limit: 500 }),
  ]);

  const eventCounts = events.map((r) => ({ name: r.dimensionValues?.[0]?.value ?? "", count: num(r.metricValues?.[0]?.value) }));
  const groups: Record<string, number> = {};
  const matched: Record<string, string[]> = {};
  for (const [group, pattern] of Object.entries(DEFAULT_EVENT_GROUPS)) {
    const names = overrides[group]?.length ? overrides[group] : eventCounts.filter((e) => pattern.test(e.name)).map((e) => e.name);
    matched[group] = names;
    groups[group] = eventCounts.filter((e) => names.includes(e.name)).reduce((s, e) => s + e.count, 0);
  }
  const t = totals[0]?.metricValues ?? [];

  return {
    propertyId,
    range: { startDate, endDate },
    totals: { sessions: num(t[0]?.value), engagementRate: Math.round(num(t[1]?.value) * 1000) / 10, avgSeconds: Math.round(num(t[2]?.value)) },
    channels: channels.map((r) => ({
      channel: r.dimensionValues?.[0]?.value ?? "",
      sessions: num(r.metricValues?.[0]?.value),
      engagementRate: Math.round(num(r.metricValues?.[1]?.value) * 1000) / 10,
      avgSeconds: Math.round(num(r.metricValues?.[2]?.value)),
    })),
    leads: groups.leads,
    websiteClicks: { whatsapp: groups.whatsapp, email: groups.email, call: groups.call, address: groups.address, social: groups.social },
    matchedEvents: matched,
    events: eventCounts,
  };
}

/** GA4 properties the connected Google account can see (Analytics Admin API), to pick from in settings. */
export async function analyticsProperties() {
  const token = await googleAccessToken([SCOPES.analytics]);
  const out: { id: string; name: string; account: string }[] = [];
  let pageToken = "";
  do {
    const response = await fetch(`https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200${pageToken ? `&pageToken=${pageToken}` : ""}`, { headers: { Authorization: `Bearer ${token}` } });
    const payload = (await response.json()) as {
      accountSummaries?: { displayName: string; propertySummaries?: { property: string; displayName: string }[] }[];
      nextPageToken?: string;
      error?: { message: string };
    };
    if (!response.ok) throw new Error(`GA4 property list: ${payload.error?.message ?? response.status}`);
    for (const a of payload.accountSummaries ?? []) for (const p of a.propertySummaries ?? []) out.push({ id: p.property.replace("properties/", ""), name: p.displayName, account: a.displayName });
    pageToken = payload.nextPageToken ?? "";
  } while (pageToken);
  return out;
}
