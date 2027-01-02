/**
 * The languages a client's articles are written in (SEO & GEO Settings: primary + secondary). English lives in the
 * article's own fields, Arabic in the *_ar fields, and any other language in `translations` (title, content, FAQs)
 * and `site_fields` keys ending in _<code> (summary, meta title, meta description, cover alt), the same pattern
 * as Arabic.
 */

export const LANGUAGES: { code: string; name: string; rtl?: boolean }[] = [
  { code: "en", name: "English" },
  { code: "ar", name: "Arabic", rtl: true },
  { code: "ru", name: "Russian" },
  { code: "fr", name: "French" },
  { code: "de", name: "German" },
  { code: "es", name: "Spanish" },
  { code: "it", name: "Italian" },
  { code: "pt", name: "Portuguese" },
  { code: "nl", name: "Dutch" },
  { code: "tr", name: "Turkish" },
  { code: "fa", name: "Persian", rtl: true },
  { code: "ur", name: "Urdu", rtl: true },
  { code: "hi", name: "Hindi" },
  { code: "ml", name: "Malayalam" },
  { code: "bn", name: "Bengali" },
  { code: "tl", name: "Filipino" },
  { code: "zh", name: "Chinese" },
  { code: "ja", name: "Japanese" },
  { code: "ko", name: "Korean" },
  { code: "he", name: "Hebrew", rtl: true },
];

/** Clients with no languages set keep what every article had before: English, then Arabic. */
export const DEFAULT_LANGUAGES = { primary: "en", secondary: ["ar"] };

export const languageName = (code: string) => LANGUAGES.find((l) => l.code === code)?.name ?? code.toUpperCase();
export const isRtl = (code: string) => Boolean(LANGUAGES.find((l) => l.code === code)?.rtl);

/** Primary first, then the secondary languages, without repeats. */
export function articleLanguages(primary?: string | null, secondary?: string[] | null) {
  const first = primary || DEFAULT_LANGUAGES.primary;
  const rest = secondary ?? (primary ? [] : DEFAULT_LANGUAGES.secondary);
  return [first, ...rest.filter((code) => code && code !== first)].filter((code, i, all) => all.indexOf(code) === i);
}

/** The site_fields key for a field in one language: "seo_title" for English, "seo_title_ar", "seo_title_ru"... */
export const siteKey = (base: string, code: string) => (code === "en" ? base : `${base}_${code}`);

export type Translation = { title?: string; content?: string; faqs?: { question: string; answer: string }[] };
export type Translations = Record<string, Translation>;
