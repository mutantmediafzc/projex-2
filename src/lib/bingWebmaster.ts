/**
 * Server-only: Bing Webmaster Tools API (free). BING_WEBMASTER_API_KEY comes from Mutant's Bing Webmaster
 * account (Settings > API access). Only sites verified in that account can be read.
 */
const BASE = "https://ssl.bing.com/webmaster/api.svc/json";

async function call<T>(method: string, params: Record<string, string | number>) {
  const key = process.env.BING_WEBMASTER_API_KEY;
  if (!key) throw new Error("Bing is not connected yet: BING_WEBMASTER_API_KEY is missing from Cream's settings.");
  const qs = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), apikey: key });
  const res = await fetch(`${BASE}/${method}?${qs}`, { headers: { Accept: "application/json" } });
  const text = await res.text();
  if (!res.ok) throw new Error(`Bing ${method}: ${res.status} ${text.slice(0, 160)}`);
  const json = JSON.parse(text) as { d?: T };
  return (json.d ?? (json as unknown as T)) as T;
}

/** Sites verified in Mutant's Bing account. */
export async function bingSites() {
  const sites = await call<{ Url: string; IsVerified?: boolean }[]>("GetUserSites", {});
  return (sites ?? []).map((s) => s.Url);
}

export type InboundLink = { source: string; target: string; anchor: string };

/** Inbound links Bing knows about: pages on the site that have links, then the linking pages for the top ones. */
export async function bingInboundLinks(siteUrl: string, maxTargets = 40, maxPagesPerTarget = 3) {
  const targets: { Url: string; Count: number }[] = [];
  let firstRaw: unknown = null;
  for (let page = 0; page < 10; page++) {
    const r = await call<{ Links?: { Url: string; Count: number }[]; TotalPages?: number }>("GetLinkCounts", { siteUrl, page });
    if (page === 0) firstRaw = r;
    targets.push(...(r?.Links ?? []));
    if (!r?.TotalPages || page + 1 >= r.TotalPages) break;
  }
  targets.sort((a, b) => b.Count - a.Count);
  const links: InboundLink[] = [];
  for (const t of targets.slice(0, maxTargets)) {
    for (let page = 0; page < maxPagesPerTarget; page++) {
      const r = await call<{ Details?: { Url: string; AnchorText?: string }[]; TotalPages?: number }>("GetUrlLinks", { siteUrl, link: t.Url, page });
      for (const d of r?.Details ?? []) links.push({ source: d.Url, target: t.Url, anchor: d.AnchorText ?? "" });
      if (!r?.TotalPages || page + 1 >= r.TotalPages) break;
    }
  }
  return { linkedPages: targets.length, totalLinks: targets.reduce((s, t) => s + (t.Count || 0), 0), links, firstRaw };
}
