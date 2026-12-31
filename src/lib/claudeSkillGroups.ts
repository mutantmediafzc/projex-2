/** Groups Claude's skills by the service they belong to, from their command and name. */
export const SKILL_GROUPS: { key: string; label: string; words: RegExp }[] = [
  { key: "social", label: "Social Media", words: /\b(social|instagram|tiktok|facebook|reels?|captions?)\b/i },
  { key: "seo", label: "SEO & GEO", words: /\b(seo|geo|aeo|search|keywords?|articles?|blogs?|backlinks?)\b/i },
  { key: "email", label: "Email & WhatsApp", words: /\b(email|whatsapp|newsletters?|campaigns?)\b/i },
  { key: "ads", label: "Performance Marketing", words: /\b(ads?|meta|google ads|performance|ppc|paid)\b/i },
  { key: "web", label: "Web & App Development", words: /\b(web|website|app|landing)\b/i },
  { key: "branding", label: "Branding", words: /\b(brand|branding|logo|identity)\b/i },
  { key: "creatives", label: "Creatives", words: /\b(creatives?|design|shoot|video)\b/i },
  { key: "sales", label: "Sales", words: /\b(deals?|proposals?|quotes?|quotations?|leads?|sales|pitch)\b/i },
  { key: "finance", label: "Finance", words: /\b(invoices?|finance|revenue|expenses?|payments?)\b/i },
];

export function skillGroup(skill: { command: string; name: string }) {
  // Commands use hyphens ("seo-geo-strategy"), so they're read as words.
  const text = `${skill.command.replace(/-/g, " ")} ${skill.name}`;
  return SKILL_GROUPS.find((group) => group.words.test(text))?.key ?? "general";
}
