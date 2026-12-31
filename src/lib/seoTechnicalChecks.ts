// SEO & GEO > client > Technical Checks: the one-time setup checklist
// (from "SEO, GEO, AEO and Tracking Setup"). Keys are stored in
// seo_technical_checks.item_key, so never rename a key once in use; change
// the label instead, and add new items with new keys.

export type TechnicalCheck = { key: string; label: string };
export type TechnicalCheckGroup = { key: string; title: string; intro?: string; items: TechnicalCheck[] };

export const TECHNICAL_CHECK_GROUPS: TechnicalCheckGroup[] = [
  {
    key: "foundation",
    title: "One-time foundation",
    intro: "The technical and structural groundwork for AI and search visibility.",
    items: [
      { key: "technical-audit", label: "Full technical SEO audit (indexation, crawl errors, Core Web Vitals, canonicals)" },
      { key: "robots-ai-crawlers", label: "Robots.txt rebuild naming current AI crawlers (GPTBot, OAI-SearchBot, ClaudeBot, Claude-SearchBot, PerplexityBot, Google-Extended, CCBot, Meta-ExternalAgent), with training vs. search bot access set per client sign-off" },
      { key: "sitemap-cleanup", label: "Sitemap clean-up (exclude thin/noindexed pages)" },
      { key: "staging-noindex-removed", label: "Staging noindex tags and password protection removed from the live site" },
      { key: "redirect-map", label: "301 redirect map from old URLs to new URLs, with no redirect chains or loops" },
      { key: "broken-links-404", label: "Broken link and 404 check after launch" },
      { key: "canonical-host", label: "HTTPS, www or non-www and trailing slash version enforced site-wide" },
      { key: "sitemap-submitted", label: "XML sitemap submitted in Google Search Console, Bing Webmaster Tools, Yandex" },
      { key: "ssr-check", label: "Server-side rendering check so search and AI crawlers can read page content without JavaScript" },
      { key: "meta-h1", label: "Unique meta title, meta description and single H1 on every indexable page" },
      { key: "image-optimisation", label: "Image optimisation (WebP, compression, descriptive alt text, lazy loading)" },
      { key: "open-graph", label: "Open Graph and social sharing tags" },
      { key: "mobile-speed", label: "Mobile usability and page speed check on key templates" },
      { key: "hreflang-arabic", label: "Hreflang and Arabic version setup, where the site is bilingual" },
      { key: "indexnow", label: "IndexNow activation (Bing, ChatGPT Search)" },
      { key: "llms-txt", label: "/llms.txt build and publish" },
      { key: "organisation-schema", label: "Organisation/LocalBusiness JSON-LD with stable identity anchor, sameAs, knowsAbout" },
      { key: "person-schema", label: "Person schema for founders/spokespeople" },
      { key: "page-schema", label: "FAQPage, BreadcrumbList, Product/Service schema on key pages" },
      { key: "answer-first-audit", label: "'Answer-first' content audit and restructure on priority pages" },
      { key: "faq-blocks", label: "FAQ blocks built for question-phrased queries" },
      { key: "two-articles", label: "Two (2) internal articles/blogs" },
      { key: "gbp-bing-yandex", label: "Google Business Profile, Bing, Yandex audit and optimisation" },
      { key: "nap-consistency", label: "NAP consistency check across directories and social media" },
      { key: "bing-apple-listings", label: "Bing Places and Apple Business Connect listings claimed and matched to Google Business Profile" },
      { key: "ai-prompt-list", label: "Priority AI prompt list agreed for ongoing citation tracking" },
      { key: "preferred-sources", label: "Add Google Preferred Sources button" },
      { key: "ai-citation-baseline", label: "Baseline AI citation audit (ChatGPT, Perplexity, Gemini, AI Overviews)" },
      { key: "gsc-bing-setup", label: "Google Search Console + Bing Webmaster Tools setup" },
      { key: "post-implementation-qa", label: "Post-implementation QA and audit once developer/technical changes are live" },
      { key: "setup-summary", label: "Setup summary and prioritised roadmap for ongoing GEO/AEO management" },
      { key: "chatgpt-business", label: "Claim ChatGPT Business" },
    ],
  },
  {
    key: "tracking",
    title: "Tracking and conversion setup",
    items: [
      { key: "gtm-installed", label: "Google Tag Manager container installed on every page" },
      { key: "ga4-filters", label: "GA4 property connected, with internal traffic and spam referrals filtered" },
      { key: "ga4-key-events", label: "GA4 key events for form submissions, WhatsApp clicks, phone clicks and email clicks" },
      { key: "form-success-tracking", label: "Form submissions tracked on a thank-you page or confirmed success event, never on page load" },
      { key: "ads-ga4-linked", label: "Google Ads and GA4 linked, with auto-tagging on" },
      { key: "ads-primary-conversions", label: "Google Ads lead conversions imported and set as Primary; page view actions kept as Secondary" },
      { key: "enhanced-conversions", label: "Enhanced conversions for leads" },
      { key: "meta-pixel-capi", label: "Meta Pixel and Conversions API (CAPI) with event deduplication" },
      { key: "consent-mode", label: "Consent Mode v2 and cookie banner" },
      { key: "ai-channel-group", label: "AI referral channel group in GA4 (ChatGPT, Perplexity, Gemini, Copilot)" },
      { key: "utm-convention", label: "UTM naming convention for social, email and ad links" },
      { key: "lead-source-capture", label: "Lead source capture (UTMs and GCLID) passed into the form and CRM" },
      { key: "clarity", label: "Microsoft Clarity for heatmaps and session recordings" },
      { key: "conversion-e2e-test", label: "End-to-end test of every conversion in Tag Assistant and GA4 DebugView before sign-off" },
    ],
  },
];

// Monthly checklist: repeats every month. Ticks are stored in
// seo_technical_checks.item_key as "monthly:<key>:<YYYY-MM>", so each month
// starts empty. Same rule as above: never rename a key once in use.
export const MONTHLY_KEY_PREFIX = "monthly:";
export const monthlyItemKey = (key: string, month: string) => `${MONTHLY_KEY_PREFIX}${key}:${month}`;

export const MONTHLY_CHECK_GROUPS: TechnicalCheckGroup[] = [
  {
    key: "monthly-technical",
    title: "Technical health",
    intro: "Checked every month so nothing breaks between reports.",
    items: [
      { key: "gsc-coverage", label: "Search Console indexing and page coverage errors reviewed and fixed" },
      { key: "crawl-404", label: "Crawl errors, broken links and 404s checked and fixed" },
      { key: "cwv-speed", label: "Core Web Vitals and page speed checked on key templates" },
      { key: "sitemap-check", label: "XML sitemap checked: new pages in, redirected and noindexed pages out" },
      { key: "robots-llms", label: "Robots.txt and /llms.txt checked against new pages and current AI crawlers" },
      { key: "schema-validated", label: "Schema validated on new and updated pages (Article, FAQPage, BreadcrumbList)" },
      { key: "indexing-submitted", label: "New and updated pages submitted to Google, Bing and Yandex (IndexNow)" },
    ],
  },
  {
    key: "monthly-content",
    title: "Content and authority",
    intro: "Articles and PR are tracked in Articles & PR.",
    items: [
      { key: "operation-rank", label: "Operation Rank: Search Console and GA4 content gap and question audit run, fixes approved" },
      { key: "content-refresh", label: "Pages losing position in Search Console refreshed" },
      { key: "new-faqs", label: "FAQ blocks added for new question searches from Search Console" },
      { key: "backlinks-review", label: "Backlinks earned this month logged; lost and toxic links reviewed" },
    ],
  },
  {
    key: "monthly-tracking",
    title: "Tracking and reporting",
    items: [
      { key: "tracked-searches", label: "Tracked searches (about 40, English and Arabic) recorded: how many in Google's top 10 and top 3" },
      { key: "ai-citations", label: "AI citation check on the priority prompt list (ChatGPT, Perplexity, Gemini, AI Overviews)" },
      { key: "ga4-review", label: "GA4 reviewed: leads, website clicks and AI referral traffic" },
      { key: "monthly-report", label: "Monthly SEO & GEO report sent to the client" },
      { key: "next-month-plan", label: "Next month's content plan and priorities agreed" },
    ],
  },
];

/**
 * Monthly items Cream ticks by itself (they can't be ticked by hand):
 *  - "monthly-report": the month's SEO & GEO report has been created (Reports, generated);
 *  - "next-month-plan": the following month's strategy has been created (Strategy).
 */
export const AUTO_MONTHLY_ITEMS: Record<string, string> = {
  "monthly-report": "Ticks itself once this month's report has been created in Reports.",
  "next-month-plan": "Ticks itself once next month's strategy has been created in Strategy.",
};

/** "YYYY-MM" one month after the given one. */
export function nextMonthOf(month: string) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Whether an automatic monthly item is done for the month, from the months that have a created report and a strategy. */
export function autoMonthlyDone(itemKey: string, month: string, created: { reports: Set<string>; strategies: Set<string> }) {
  if (itemKey === "monthly-report") return created.reports.has(month);
  if (itemKey === "next-month-plan") return created.strategies.has(nextMonthOf(month));
  return false;
}

/** A report counts as created once it has been generated (not the empty placeholder). */
export function isCreatedReport(kpi: unknown) {
  const data = (kpi ?? {}) as { generated?: boolean; draft?: boolean };
  return data.generated === true && data.draft !== true;
}
