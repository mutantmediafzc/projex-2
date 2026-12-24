import Anthropic from "@anthropic-ai/sdk";

/**
 * Server-only: Cream's spam check for linking domains. Rules first; Claude reviews the borderline ones.
 * Verdicts: spam (goes in the disavow file), check (a person should look), ok.
 */

export type LinkingDomain = { domain: string; links: number; anchors: string[]; verdict: "spam" | "check" | "ok"; reason: string };

const SPAM_WORDS = /(casino|poker|slot|bet(ting)?|porn|xxx|sex|escort|viagra|cialis|pharma|pills|payday|loan|crypto-?signal|replica|essay|hack|crack|torrent|warez)/i;
const SPAM_TLDS = /\.(xyz|top|icu|buzz|click|link|work|rest|cyou|monster|sbs|cfd|quest|gq|ml|cf|tk|ga|ru|cn)$/i;
const SEO_JUNK = /(seo|backlink|rank|domain-?(stats|value|info)|website-?(value|worth|info|stats)|site-?(info|worth|stats)|whois|similar-?sites|sitelike|statscrop|hypestat|siteprice|websiteoutlook|webstatsdomain|linkdirectory|webdirectory|bookmark)/i;

export function ruleVerdict(domain: string, links: number, anchors: string[]): Pick<LinkingDomain, "verdict" | "reason"> {
  if (SPAM_WORDS.test(domain) || anchors.some((a) => SPAM_WORDS.test(a))) return { verdict: "spam", reason: "Gambling, adult, pharma or similar words" };
  if (SEO_JUNK.test(domain)) return { verdict: "spam", reason: "Auto-generated SEO stats or directory site" };
  if (SPAM_TLDS.test(domain)) return { verdict: "check", reason: "Domain ending often used for spam" };
  if (/\d{4,}/.test(domain) || domain.split(".")[0].length > 30 || (domain.match(/-/g) ?? []).length >= 3) return { verdict: "check", reason: "Unusual domain name" };
  if (links >= 200) return { verdict: "check", reason: `${links} links from one site` };
  if (anchors.some((a) => /[\u0400-\u04FF\u4E00-\u9FFF]/.test(a))) return { verdict: "check", reason: "Anchor text in an unrelated language" };
  return { verdict: "ok", reason: "" };
}

/** Claude decides the "check" domains: spam or ok. Leaves them as check if Claude is unavailable. */
export async function reviewBorderline(clientName: string, website: string, items: LinkingDomain[]) {
  const borderline = items.filter((i) => i.verdict === "check").slice(0, 60);
  if (!borderline.length || !process.env.ANTHROPIC_API_KEY) return items;
  try {
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const res = await client.messages.create({
      model: process.env.CLAUDE_MODEL || "claude-sonnet-5-5",
      max_tokens: 2000,
      system:
        "You review backlinks for an SEO agency. For each linking domain, decide if it is a spam or manipulative link worth disavowing in Google, or a normal link. Be conservative: only call it spam when it is clearly a link farm, spam directory, scraper, auto-generated or unrelated junk site. Reply with JSON only: [{\"domain\":\"...\",\"verdict\":\"spam\"|\"ok\",\"reason\":\"short reason\"}].",
      messages: [{ role: "user", content: `Client: ${clientName} (${website}).\nDomains:\n${JSON.stringify(borderline.map((b) => ({ domain: b.domain, links: b.links, anchors: b.anchors.slice(0, 3), flag: b.reason })))}` }],
    });
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const verdicts = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1)) as { domain: string; verdict: "spam" | "ok"; reason: string }[];
    return items.map((i) => {
      const v = i.verdict === "check" ? verdicts.find((x) => x.domain === i.domain) : undefined;
      return v ? { ...i, verdict: v.verdict, reason: v.reason || i.reason } : i;
    });
  } catch {
    return items;
  }
}
