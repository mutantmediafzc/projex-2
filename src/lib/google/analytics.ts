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

/** Enquiry pages win over the list below, e.g. /account/wholesaler-requests. */
const LEAD_FORM_PAGES = /(wholesal|enquir|inquir|contact|quote|sample|booking)/i;
/** Pages whose forms are not enquiries: admin, sign-in, accounts, password and two-factor screens,
    careers and job applications, shop listings, product pages, cart, checkout and search. */
const NON_LEAD_FORM_PAGES =
  /^\/(?:[a-z]{2}\/)?(admin|login|log-in|signin|sign-in|register|signup|sign-up|password|forgot|reset|two-factor|2fa|account|my-account|profile|careers?|jobs?|vacanc|apply|products?|product-details|products-details|shop|store|collections?|catalog|category|cart|basket|checkout|search)(?:[\/?#-]|$)/i;

type ClickGroup = "whatsapp" | "email" | "call" | "address" | "social";

/** A contact_method value ("whatsapp", "phone", "email", "address", "social") to its group. */
function groupOfMethod(v: string): ClickGroup | null {
  const t = v.toLowerCase();
  if (/whats/.test(t)) return "whatsapp";
  if (/mail/.test(t)) return "email";
  if (/phone|call|tel/.test(t)) return "call";
  if (/address|map|direction|location/.test(t)) return "address";
  if (/social|instagram|facebook|linkedin|tiktok|youtube|twitter|^x$|snapchat/.test(t)) return "social";
  return null;
}

/** An outbound link (GA4's automatic "click" event) to its group by where it goes. */
function groupOfUrl(url: string): ClickGroup | null {
  const u = url.toLowerCase();
  if (/wa\.me|whatsapp\.com/.test(u)) return "whatsapp";
  if (u.startsWith("mailto:")) return "email";
  if (u.startsWith("tel:")) return "call";
  if (/google\.[a-z.]+\/maps|maps\.google|maps\.app\.goo\.gl|goo\.gl\/maps|waze\.com|maps\.apple\.com/.test(u)) return "address";
  if (/instagram\.com|facebook\.com|fb\.com|linkedin\.com|tiktok\.com|youtube\.com|twitter\.com|\/\/x\.com|snapchat\.com|pinterest\.com/.test(u)) return "social";
  return null;
}

/** Reports that need a custom dimension or an optional breakdown: an empty result instead of an error when it isn't available. */
async function optionalReport(propertyId: string, body: Record<string, unknown>) {
  try {
    return await runReport(propertyId, body);
  } catch {
    return [];
  }
}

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

  // GA4's automatic form_submit fires on every form: sign-in, password reset, two-factor, job applications,
  // shop filters and add to cart. Only enquiry forms are leads, so form_submit on those pages comes off the total.
  if (!overrides.leads?.length && matched.leads.includes("form_submit")) {
    const rows = await optionalReport(propertyId, {
      dateRanges,
      dimensions: [{ name: "pagePath" }],
      metrics: [{ name: "eventCount" }],
      dimensionFilter: { filter: { fieldName: "eventName", stringFilter: { value: "form_submit" } } },
      limit: 1000,
    });
    const excluded = rows
      .filter((r) => {
        const path = r.dimensionValues?.[0]?.value ?? "";
        return NON_LEAD_FORM_PAGES.test(path) && !LEAD_FORM_PAGES.test(path);
      })
      .reduce((s, r) => s + num(r.metricValues?.[0]?.value), 0);
    if (excluded) {
      groups.leads = Math.max(0, groups.leads - excluded);
      matched.leads = matched.leads.map((n) => (n === "form_submit" ? "form_submit (enquiry pages only)" : n));
    }
  }

  // Sites that send one contact_click event for every contact link (Mutant's build): split it by its
  // contact_method parameter where GA4 has it as a custom dimension; what can't be split stays in the total.
  const contactEvents = eventCounts.filter((e) => /contact_click/i.test(e.name));
  const contactTotal = contactEvents.reduce((s, e) => s + e.count, 0);
  let unsorted = 0;
  const auto = (group: ClickGroup) => !overrides[group]?.length;
  if (contactTotal) {
    const rows = await optionalReport(propertyId, {
      dateRanges,
      dimensions: [{ name: "eventName" }, { name: "customEvent:contact_method" }],
      metrics: [{ name: "eventCount" }],
      dimensionFilter: { filter: { fieldName: "eventName", inListFilter: { values: contactEvents.map((e) => e.name) } } },
      limit: 100,
    });
    let sorted = 0;
    for (const r of rows) {
      const group = groupOfMethod(r.dimensionValues?.[1]?.value ?? "");
      const count = num(r.metricValues?.[0]?.value);
      if (group && auto(group)) {
        groups[group] += count;
        sorted += count;
        matched[group] = [...new Set([...matched[group], "contact_click"])];
      }
    }
    unsorted = Math.max(0, contactTotal - sorted);
  } else {
    // Otherwise GA4's automatic outbound "click" event, sorted by the link it went to (wa.me, maps, Instagram...).
    // Only for groups no event name already covers, so nothing is counted twice.
    const rows = await optionalReport(propertyId, {
      dateRanges,
      dimensions: [{ name: "linkUrl" }],
      metrics: [{ name: "eventCount" }],
      dimensionFilter: { filter: { fieldName: "eventName", stringFilter: { value: "click" } } },
      limit: 1000,
    });
    for (const r of rows) {
      const group = groupOfUrl(r.dimensionValues?.[0]?.value ?? "");
      if (group && auto(group) && !matched[group].length) groups[`${group}_links`] = (groups[`${group}_links`] ?? 0) + num(r.metricValues?.[0]?.value);
    }
    for (const g of ["whatsapp", "email", "call", "address", "social"] as ClickGroup[]) {
      if (groups[`${g}_links`]) {
        groups[g] += groups[`${g}_links`];
        matched[g] = ["click (outbound links)"];
      }
    }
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
    websiteClicks: { whatsapp: groups.whatsapp, email: groups.email, call: groups.call, address: groups.address, social: groups.social, ...(unsorted ? { unsorted } : {}) },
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

/** Sessions per day (YYYY-MM-DD) for the Analytics tab's chart. */
export async function analyticsDaily(propertyId: string, startDate: string, endDate: string) {
  const rows = await runReport(propertyId, { dateRanges: [{ startDate, endDate }], dimensions: [{ name: "date" }], metrics: [{ name: "sessions" }], limit: 1000 });
  return rows.map((r) => {
    const d = r.dimensionValues?.[0]?.value ?? "";
    return { d: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, sessions: num(r.metricValues?.[0]?.value) };
  });
}

/** Sessions that came from AI assistants (ChatGPT, Perplexity, Gemini, Copilot, Claude), by source. */
export async function analyticsAiReferrals(propertyId: string, startDate: string, endDate: string) {
  const rows = await optionalReport(propertyId, {
    dateRanges: [{ startDate, endDate }],
    dimensions: [{ name: "sessionSource" }],
    metrics: [{ name: "sessions" }],
    dimensionFilter: { filter: { fieldName: "sessionSource", stringFilter: { matchType: "FULL_REGEXP", value: ".*(chatgpt|openai|perplexity|gemini|bard|copilot|claude|anthropic|deepseek|you\\.com|meta\\.ai).*", caseSensitive: false } } },
    orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
    limit: 50,
  });
  return rows.map((r) => ({ source: r.dimensionValues?.[0]?.value ?? "", sessions: num(r.metricValues?.[0]?.value) }));
}
