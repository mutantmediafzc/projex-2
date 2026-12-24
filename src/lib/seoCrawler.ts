/**
 * Server-only: Cream's own site check for the monthly report's "Website and AI search health" sections.
 * Reads robots.txt, llms.txt and the sitemap, then every sitemap page (up to a cap), and scores the checks.
 */

const UA = "Mozilla/5.0 (compatible; CreamSiteCheck/1.0; +https://www.creamcrm.io)";

export const AI_CRAWLERS = [
  { bot: "OAI-SearchBot", owner: "OpenAI" },
  { bot: "ChatGPT-User", owner: "OpenAI" },
  { bot: "GPTBot", owner: "OpenAI" },
  { bot: "ClaudeBot", owner: "Anthropic" },
  { bot: "Claude-SearchBot", owner: "Anthropic" },
  { bot: "PerplexityBot", owner: "Perplexity" },
  { bot: "Google-Extended", owner: "Google Gemini" },
  { bot: "Applebot-Extended", owner: "Apple" },
  { bot: "Bingbot", owner: "Microsoft" },
  { bot: "CCBot", owner: "Common Crawl" },
  { bot: "Meta-ExternalAgent", owner: "Meta" },
];

async function get(url: string, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { headers: { "User-Agent": UA }, redirect: "follow", signal: controller.signal });
    const text = await response.text();
    return { status: response.status, url: response.url, text };
  } catch (error) {
    return { status: 0, url, text: "", error: error instanceof Error ? error.message : String(error) };
  } finally {
    clearTimeout(timer);
  }
}

/** Is a bot allowed to fetch "/" under robots.txt? Group matching by user-agent, longest-match Allow/Disallow. */
export function robotsAllows(robots: string, bot: string) {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let current: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2].trim();
    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((field === "allow" || field === "disallow") && current) {
      current.rules.push({ allow: field === "allow", path: value });
      lastWasAgent = false;
    } else {
      lastWasAgent = false;
    }
  }
  const name = bot.toLowerCase();
  const group = groups.find((g) => g.agents.includes(name)) ?? groups.find((g) => g.agents.includes("*"));
  if (!group) return { allowed: true, named: false };
  const hits = group.rules.filter((r) => r.path !== "" && "/".startsWith(r.path.replace(/\*$/, "")));
  const best = hits.sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow))[0];
  return { allowed: best ? best.allow : true, named: group.agents.includes(name) };
}

function sitemapUrls(xml: string) {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
}

function pageChecks(html: string, url: string) {
  const head = html.slice(0, 200_000);
  const title = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? "";
  const description = head.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i)?.[1] ?? head.match(/<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i)?.[1] ?? "";
  const h1 = (html.match(/<h1[\s>]/gi) ?? []).length;
  const canonical = head.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)?.[1] ?? head.match(/<link[^>]+href=["']([^"']+)["'][^>]*rel=["']canonical["']/i)?.[1] ?? "";
  const hreflangs = [...head.matchAll(/<link[^>]+hreflang=["']([^"']+)["']/gi)].map((m) => m[1].toLowerCase());
  const noindex = /<meta[^>]+name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(head);
  const jsonLd = [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const types = new Set<string>();
  for (const block of jsonLd) {
    for (const t of block.matchAll(/"@type"\s*:\s*(\[[^\]]*\]|"[^"]+")/g)) {
      t[1].replace(/[[\]"]/g, "").split(",").forEach((x) => x.trim() && types.add(x.trim()));
    }
  }
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
  const missingAlt = imgs.filter((tag) => !/\balt=["'][^"']+["']/i.test(tag)).length;
  return {
    url,
    title,
    description,
    h1,
    canonical,
    canonicalSelf: !!canonical && canonical.replace(/\/$/, "") === url.replace(/\/$/, ""),
    hreflangs,
    noindex,
    schemaTypes: [...types],
    images: imgs.length,
    missingAlt,
    arabic: /\/ar(\/|$)/.test(new URL(url).pathname),
  };
}

export async function crawlSite(website: string, maxPages = 400) {
  const origin = new URL(website).origin;
  const [robots, llms] = await Promise.all([get(`${origin}/robots.txt`), get(`${origin}/llms.txt`)]);

  // Sitemap: from robots.txt, else /sitemap.xml; follow one level of sitemap indexes.
  const fromRobots = [...robots.text.matchAll(/^\s*sitemap\s*:\s*(\S+)/gim)].map((m) => m[1]);
  const roots = fromRobots.length ? fromRobots : [`${origin}/sitemap.xml`];
  const pageUrls = new Set<string>();
  for (const root of roots.slice(0, 5)) {
    const index = await get(root);
    const locs = sitemapUrls(index.text);
    if (/<sitemapindex/i.test(index.text)) {
      for (const child of locs.slice(0, 30)) sitemapUrls((await get(child)).text).forEach((u) => pageUrls.add(u));
    } else {
      locs.forEach((u) => pageUrls.add(u));
    }
  }
  const urls = [...pageUrls].slice(0, maxPages);

  const pages: ReturnType<typeof pageChecks>[] = [];
  const broken: { url: string; status: number }[] = [];
  for (let i = 0; i < urls.length; i += 8) {
    const batch = await Promise.all(urls.slice(i, i + 8).map((u) => get(u)));
    batch.forEach((res, j) => {
      if (res.status !== 200) broken.push({ url: urls[i + j], status: res.status });
      else pages.push(pageChecks(res.text, urls[i + j]));
    });
  }

  const titles = new Map<string, number>();
  pages.forEach((p) => p.title && titles.set(p.title, (titles.get(p.title) ?? 0) + 1));
  const llmsLinks = (llms.text.match(/https?:\/\/[^\s)]+/g) ?? []).length;
  const checked = pages.length;

  const site = {
    sitemapPages: urls.length,
    pagesLoad: checked,
    broken,
    uniqueTitles: pages.filter((p) => p.title && titles.get(p.title) === 1).length,
    duplicateTitles: [...titles.entries()].filter(([, n]) => n > 1).map(([t, n]) => ({ title: t, pages: n })),
    descriptions: pages.filter((p) => p.description.trim().length > 0).length,
    oneH1: pages.filter((p) => p.h1 === 1).length,
    canonicalSelf: pages.filter((p) => p.canonicalSelf).length,
    languagesLinked: pages.filter((p) => p.hreflangs.length >= 2).length,
    structuredData: pages.filter((p) => p.schemaTypes.length > 0).length,
    businessMarkup: pages.filter((p) => p.schemaTypes.some((t) => /Organization|LocalBusiness|Store|ProfessionalService/i.test(t))).length,
    faqMarkup: pages.filter((p) => p.schemaTypes.includes("FAQPage")).length,
    articleMarkup: pages.filter((p) => p.schemaTypes.some((t) => /Article|BlogPosting|NewsArticle/.test(t))).length,
    noindex: pages.filter((p) => p.noindex).length,
    arabicPages: pages.filter((p) => p.arabic).length,
    imagesMissingAlt: pages.reduce((s, p) => s + p.missingAlt, 0),
    images: pages.reduce((s, p) => s + p.images, 0),
  };

  const crawlers = AI_CRAWLERS.map((c) => ({ ...c, ...robotsAllows(robots.text, c.bot) }));
  const ai = {
    robotsFound: robots.status === 200,
    sitemapInRobots: fromRobots.length > 0,
    crawlers,
    llmsTxt: { found: llms.status === 200 && llms.text.trim().length > 0, links: llmsLinks },
  };

  // Scores: share of passing checks, each check weighted equally.
  const ratio = (n: number) => (checked ? n / checked : 0);
  const healthChecks = [
    urls.length ? checked / urls.length : 0,
    ratio(site.uniqueTitles),
    ratio(site.descriptions),
    ratio(site.oneH1),
    ratio(site.canonicalSelf),
    checked ? 1 - site.noindex / checked : 0,
    site.images ? 1 - site.imagesMissingAlt / site.images : 1,
  ];
  const aiChecks = [
    crawlers.filter((c) => c.allowed).length / crawlers.length,
    ai.llmsTxt.found ? 1 : 0,
    ratio(site.structuredData),
    site.businessMarkup > 0 ? 1 : 0,
    ai.sitemapInRobots ? 1 : 0,
  ];
  const pct = (xs: number[]) => Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 100);

  return {
    checkedAt: new Date().toISOString(),
    origin,
    site,
    ai,
    scores: { websiteHealth: pct(healthChecks), aiReadiness: pct(aiChecks) },
    pages: pages.map((p) => ({ url: p.url, title: p.title, h1: p.h1, description: !!p.description, canonicalSelf: p.canonicalSelf, schema: p.schemaTypes, missingAlt: p.missingAlt })),
  };
}
