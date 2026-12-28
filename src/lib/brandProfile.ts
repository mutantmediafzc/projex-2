import { supabaseAdmin } from "@/lib/supabaseAdmin";

/** A client's brand profile: the rules every AI feature in Cream follows when it writes about or for the client. */
export type BrandProfile = {
  company_id: string;
  tone: string | null;
  banned_words: string[];
  audience: string | null;
  offers: string | null;
  key_messages: string[];
  naming_rules: string | null;
  arabic_notes: string | null;
  ctas: string[];
  hashtags: string[];
  links: string[];
  drafted_at: string | null;
  updated_at: string;
};

export const BRAND_PROFILE_FIELDS = "company_id, tone, banned_words, audience, offers, key_messages, naming_rules, arabic_notes, ctas, hashtags, links, drafted_at, updated_at";

export async function brandProfileForCompany(companyId: string | null | undefined) {
  if (!companyId) return null;
  const { data } = await supabaseAdmin.from("company_brand_profiles").select(BRAND_PROFILE_FIELDS).eq("company_id", companyId).maybeSingle();
  return (data as BrandProfile | null) ?? null;
}

/** The brand profile of the company a social, SEO & GEO or email calendar belongs to. */
export async function brandProfileForProject(projectId: string) {
  const { data } = await supabaseAdmin.from("social_projects").select("company_id").eq("id", projectId).maybeSingle();
  return brandProfileForCompany(data?.company_id as string | null);
}

/** The profile as instructions for a prompt; empty string when there is nothing to follow. */
export function brandProfilePrompt(p: BrandProfile | null) {
  if (!p) return "";
  const list = (items: string[]) => items.filter(Boolean).join("; ");
  const lines = [
    p.naming_rules && `Naming rules (always follow): ${p.naming_rules}`,
    p.tone && `Tone of voice: ${p.tone}`,
    p.banned_words.length && `Never use these words or phrases: ${list(p.banned_words)}`,
    p.audience && `Audience: ${p.audience}`,
    p.offers && `Offers and services: ${p.offers}`,
    p.key_messages.length && `Key messages: ${list(p.key_messages)}`,
    p.arabic_notes && `Arabic copy: ${p.arabic_notes}`,
    p.ctas.length && `Calls to action the client uses: ${list(p.ctas)}`,
    p.hashtags.length && `Hashtags: ${list(p.hashtags)}`,
    p.links.length && `Links: ${list(p.links)}`,
  ].filter(Boolean);
  return lines.length ? `The client's brand profile (follow it in everything you write about or for the client):\n- ${lines.join("\n- ")}` : "";
}
