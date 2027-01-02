/** Shared definitions for SEO & GEO articles and PR (stored in website_blogs). */

export type ArticleStatus = "draft" | "content_approval" | "client_approval" | "scheduled" | "live";
export type ContentType = "on_page" | "press_release";
export type ArticlePlatform = "website" | "linkedin" | "press_distribution" | "google_business_profile";
export type Faq = { question: string; answer: string };

export type Article = {
  id: string;
  project_id: string;
  publication_type: string | null;
  content_type: ContentType;
  platforms: ArticlePlatform[];
  status: ArticleStatus;
  scheduled_date: string | null;
  scheduled_time: string | null;
  title: string | null;
  title_ar: string | null;
  content: string | null;
  content_ar: string | null;
  faqs: Faq[];
  faqs_ar: Faq[];
  image_url: string | null;
  author_id: string | null;
  /** Author name as typed on the card. */
  author: string | null;
  /** The author's job title, shown with their name. */
  author_title?: string | null;
  /** Media contact for press releases. */
  contact_phone?: string | null;
  contact_email?: string | null;
  /** When someone confirmed it was submitted to Google, Bing and Yandex for indexing (set on going Live). */
  indexing_confirmed_at: string | null;
  /** Connected website (src/lib/sitePublish.ts): the post there, its state and the last sync. */
  site_post_id?: string | null;
  site_slug?: string | null;
  site_status?: "draft" | "scheduled" | "published" | null;
  site_fields?: SiteFields | null;
  site_synced_at?: string | null;
  site_sync_error?: string | null;
  live_url?: string | null;
  /** Google Business Profile post text (GBP tab). */
  gbp_post?: string | null;
  /** When Cream posted it to the client's Google Business Profile, and the post's public link. */
  gbp_posted_at?: string | null;
  gbp_post_url?: string | null;
  linkedin_post?: string | null;
  linkedin_url?: string | null;
  press_release?: PressRelease | null;
  press_url?: string | null;
  /** Title, content and FAQs in languages other than English and Arabic, keyed by language code. */
  translations?: Record<string, { title?: string; content?: string; faqs?: { question: string; answer: string }[] }> | null;
  created_at: string;
  updated_at: string | null;
};

/** A press release version of the article (EIN Presswire). */
export type PressRelease = { headline: string; summary: string; body: string };

export type SiteFields = {
  excerpt?: string;
  excerpt_ar?: string;
  seo_title?: string;
  seo_description?: string;
  seo_title_ar?: string;
  seo_description_ar?: string;
  category?: string;
  service?: string;
  image_alt?: string;
  image_alt_ar?: string;
  author_id?: string | null;
  [key: string]: unknown;
};

export const ARTICLE_FIELDS =
  "id, project_id, publication_type, content_type, platforms, status, scheduled_date, scheduled_time, title, title_ar, content, content_ar, faqs, faqs_ar, image_url, author_id, author, author_title, contact_phone, contact_email, indexing_confirmed_at, site_post_id, site_slug, site_status, site_fields, site_synced_at, site_sync_error, live_url, gbp_post, gbp_posted_at, gbp_post_url, linkedin_post, linkedin_url, press_release, press_url, translations, created_at, updated_at";

export const ARTICLE_STATUSES: { key: ArticleStatus; label: string; chip: string; dot: string; hint: string }[] = [
  { key: "draft", label: "Draft", chip: "bg-slate-100 text-slate-700 ring-slate-200", dot: "bg-slate-400", hint: "Being written" },
  { key: "content_approval", label: "Content Approval", chip: "bg-blue-50 text-blue-700 ring-blue-200", dot: "bg-blue-500", hint: "Internal review" },
  { key: "client_approval", label: "Client Approval", chip: "bg-amber-50 text-amber-800 ring-amber-200", dot: "bg-amber-500", hint: "Waiting for the client" },
  { key: "scheduled", label: "Scheduled", chip: "bg-violet-50 text-violet-700 ring-violet-200", dot: "bg-violet-500", hint: "Approved, set to publish" },
  { key: "live", label: "Live", chip: "bg-green-50 text-green-700 ring-green-200", dot: "bg-green-500", hint: "Published" },
];

export const CONTENT_TYPES: { key: ContentType; label: string; pill: string }[] = [
  { key: "on_page", label: "On-page", pill: "bg-sky-100 text-sky-800 ring-sky-300" },
  { key: "press_release", label: "Press Release", pill: "bg-rose-100 text-rose-800 ring-rose-300" },
];

export function contentTypePill(type: string | null | undefined) {
  return (CONTENT_TYPES.find((item) => item.key === type) ?? CONTENT_TYPES[0]).pill;
}

export const ARTICLE_PLATFORMS: { key: ArticlePlatform; label: string; short: string }[] = [
  { key: "website", label: "Website", short: "Web" },
  { key: "linkedin", label: "LinkedIn", short: "LinkedIn" },
  { key: "press_distribution", label: "Press Distribution", short: "Press" },
  { key: "google_business_profile", label: "Google Business Profile", short: "GBP" },
];

/** Platforms a new article starts with: the website, LinkedIn and Google Business Profile; a press release also goes to press distribution. */
export function defaultPlatforms(contentType: ContentType): ArticlePlatform[] {
  return contentType === "press_release"
    ? ["press_distribution", "website", "linkedin", "google_business_profile"]
    : ["website", "linkedin", "google_business_profile"];
}

export function statusMeta(status: string | null | undefined) {
  return ARTICLE_STATUSES.find((item) => item.key === status) ?? ARTICLE_STATUSES[0];
}

export function contentTypeLabel(type: string | null | undefined) {
  return CONTENT_TYPES.find((item) => item.key === type)?.label ?? "On-page";
}

export function platformLabels(platforms: string[] | null | undefined, short = false) {
  return (platforms ?? [])
    .map((key) => ARTICLE_PLATFORMS.find((item) => item.key === key))
    .filter(Boolean)
    .map((item) => (short ? item!.short : item!.label));
}

/** One line for cards: "On-page · Web, LinkedIn". */
export function articleKind(article: Pick<Article, "content_type" | "platforms">, short = true) {
  const platforms = platformLabels(article.platforms, short);
  return [contentTypeLabel(article.content_type), platforms.join(", ")].filter(Boolean).join(" · ");
}

/** The older publication_type column, kept in step for anything still reading it. */
export function legacyPublicationType(contentType: ContentType, platforms: ArticlePlatform[]) {
  if (contentType === "press_release") return "press_release";
  if (platforms.length > 0 && platforms.every((item) => item === "linkedin")) return "linkedin_article";
  return "website_blog";
}

export function htmlIsEmpty(html: string | null | undefined) {
  return !html || html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim().length === 0;
}

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** First and last day (YYYY-MM-DD) of a YYYY-MM month. */
export function monthRange(key: string) {
  const [year, month] = key.split("-").map(Number);
  const last = new Date(year, month, 0).getDate();
  return { start: `${key}-01`, end: `${key}-${String(last).padStart(2, "0")}` };
}

export function shiftMonth(key: string, delta: number) {
  const [year, month] = key.split("-").map(Number);
  return monthKey(new Date(year, month - 1 + delta, 1));
}

export function monthLabel(key: string) {
  const [year, month] = key.split("-").map(Number);
  return `${MONTHS[month - 1]} ${year}`;
}

/** Calendar cells for a month: leading blanks (weeks start Sunday, like the social calendars) then the day numbers. */
export function monthCells(key: string) {
  const [year, month] = key.split("-").map(Number);
  const first = new Date(year, month - 1, 1);
  const lead = first.getDay();
  const days = new Date(year, month, 0).getDate();
  return [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)] as (number | null)[];
}

export function dayKey(month: string, day: number) {
  return `${month}-${String(day).padStart(2, "0")}`;
}

export function formatLongDate(value: string | null) {
  if (!value) return "No date";
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}
