import { createHash, randomBytes } from "crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { blocksToHtml, htmlToBlocks, htmlToText, slugify } from "@/lib/siteBlocks";
import { dubaiDate } from "@/lib/dubaiDate";

/**
 * Cream publishes SEO & GEO articles to Mutant-built websites (Next.js + Supabase CMS).
 *
 * Each connected site exposes POST /api/cream/posts. There is no shared password: Cream sends a one-time token,
 * and the site asks Cream (POST /api/site-publish/verify) to confirm it issued that token for that site and that
 * exact request body. Tokens last five minutes and work once.
 *
 * Cream is where articles are written and approved. Marked Scheduled, an article is sent to the site straight away
 * and waits there hidden; the site's own 00:02 run publishes it on its date, and Cream's daily check marks it Live.
 */

export type SiteConnection = {
  project_id: string;
  site_url: string;
  kind: string;
  enabled: boolean;
  categories: string[];
  authors: { id: string; name: string; role?: string }[];
};

type SiteFields = {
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
  sources?: { text: string }[];
  featured?: boolean;
  schema?: unknown;
};

type ArticleRow = {
  id: string;
  project_id: string;
  status: string;
  content_type: string;
  platforms: string[] | null;
  scheduled_date: string | null;
  title: string | null;
  title_ar: string | null;
  content: string | null;
  content_ar: string | null;
  faqs: { question: string; answer: string }[] | null;
  faqs_ar: { question: string; answer: string }[] | null;
  image_url: string | null;
  author: string | null;
  author_title?: string | null;
  site_post_id: string | null;
  site_slug: string | null;
  site_fields: SiteFields | null;
  site_status: string | null;
  site_image_source: string | null;
  site_image_url: string | null;
};

const ARTICLE_SELECT =
  "id, project_id, status, content_type, platforms, scheduled_date, title, title_ar, content, content_ar, faqs, faqs_ar, image_url, author, author_title, site_post_id, site_slug, site_fields, site_status, site_image_source, site_image_url";

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const hostOf = (siteUrl: string) => new URL(siteUrl).host;

// ── Tokens ───────────────────────────────────────────────────────────────────

/** Confirms a token for a site: issued by Cream, for this host and this body, unexpired, and not used before. */
export async function verifySiteToken(token: string, host: string, digest: string) {
  if (!token || !host || !/^[a-f0-9]{64}$/.test(digest)) return false;
  const { data } = await supabaseAdmin
    .from("site_publish_tokens")
    .update({ used_at: new Date().toISOString() })
    .eq("token_hash", sha256(token))
    .eq("host", host.toLowerCase())
    .eq("digest", digest)
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString())
    .select("token_hash");
  return Boolean(data?.length);
}

/** Sends one request to a connected site's Cream endpoint. Throws with the site's own message on failure. */
async function callSite<T>(connection: SiteConnection, payload: Record<string, unknown>): Promise<T> {
  const body = JSON.stringify(payload);
  const token = randomBytes(32).toString("base64url");
  const host = hostOf(connection.site_url).toLowerCase();
  const { error } = await supabaseAdmin.from("site_publish_tokens").insert({
    token_hash: sha256(token),
    host,
    digest: sha256(body),
    expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
  });
  if (error) throw new Error(`Couldn't prepare the request: ${error.message}`);
  // Old tokens are only clutter.
  void supabaseAdmin.from("site_publish_tokens").delete().lt("expires_at", new Date(Date.now() - 86_400_000).toISOString());

  const response = await fetch(`${connection.site_url.replace(/\/$/, "")}/api/cream/posts`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Cream-Token": token },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(45_000),
  });
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !data) throw new Error(data?.error || `The website answered ${response.status}.`);
  return data;
}

export async function getConnection(projectId: string): Promise<SiteConnection | null> {
  const { data } = await supabaseAdmin
    .from("seo_site_connections")
    .select("project_id, site_url, kind, enabled, categories, authors")
    .eq("project_id", projectId)
    .maybeSingle();
  if (!data || !data.enabled) return null;
  return {
    ...(data as SiteConnection),
    categories: (data.categories as string[] | null) ?? [],
    authors: (data.authors as SiteConnection["authors"] | null) ?? [],
  };
}

// ── Building the site's post from a Cream article ───────────────────────────

/** A meta-description length summary: the opening sentences, cut on a word. */
function excerptFrom(html: string | null) {
  const text = htmlToText(html).replace(/^\s*(focus|summary)\s*:\s*/i, "");
  if (text.length <= 160) return text;
  const cut = text.slice(0, 157);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:.\s]+$/, "")}…`;
}

const faqOut = (items: ArticleRow["faqs"]) =>
  (items ?? []).filter((faq) => faq.question?.trim() && faq.answer?.trim()).map((faq) => ({ q: faq.question.trim(), a: faq.answer.trim() }));

/** Everything the site needs, derived from the article with the Website tab's overrides. */
export function sitePostFor(article: ArticleRow, connection: SiteConnection, status: "draft" | "scheduled" | "published") {
  const fields = article.site_fields ?? {};
  const title = article.title?.trim() ?? "";
  const words = htmlToText(article.content).split(/\s+/).filter(Boolean).length;
  const author = fields.author_id
    ? fields.author_id
    : connection.authors.find((item) => item.name.trim().toLowerCase() === (article.author ?? "").trim().toLowerCase())?.id ?? null;
  const image =
    article.image_url && article.image_url === article.site_image_source && article.site_image_url ? article.site_image_url : article.image_url ?? "";
  return {
    slug: article.site_slug || slugify(title),
    title,
    title_ar: article.title_ar?.trim() ?? "",
    excerpt: fields.excerpt?.trim() || excerptFrom(article.content),
    excerpt_ar: fields.excerpt_ar?.trim() || excerptFrom(article.content_ar),
    seo_title: fields.seo_title ?? "",
    seo_description: fields.seo_description ?? "",
    seo_title_ar: fields.seo_title_ar ?? "",
    seo_description_ar: fields.seo_description_ar ?? "",
    author_id: author,
    // Sites that store the author's name rather than an id read this.
    author_name: article.author?.trim() ?? "",
    author_title: article.author_title?.trim() ?? "",
    category: fields.category || connection.categories[0] || "News",
    service: fields.service ?? "",
    read_minutes: Math.max(1, Math.round(words / 220)),
    image_url: image,
    image_alt: fields.image_alt?.trim() || title,
    image_alt_ar: fields.image_alt_ar?.trim() || article.title_ar?.trim() || "",
    body: htmlToBlocks(article.content),
    body_ar: htmlToBlocks(article.content_ar),
    // Sites that store HTML rather than blocks (Host Libya and the other ATEX International Exhibitions sites) read these.
    body_html: blocksToHtml(htmlToBlocks(article.content)),
    body_ar_html: blocksToHtml(htmlToBlocks(article.content_ar)),
    faq: faqOut(article.faqs),
    faq_ar: faqOut(article.faqs_ar),
    sources: fields.sources ?? [],
    featured: Boolean(fields.featured),
    schema: fields.schema ?? null,
    status,
    published_at: article.scheduled_date?.slice(0, 10) || dubaiDate(),
  };
}

type SitePostSummary = { id: string; slug: string; status: "draft" | "scheduled" | "published"; date: string | null; url: string | null; image_url?: string };

// ── Sync one article ─────────────────────────────────────────────────────────

/**
 * Brings the website in line with the article in Cream:
 *   Scheduled            sent (created or updated) as Scheduled; the site publishes it on its date
 *   Live                 sent as Published (an edit to a live article, or publishing it now)
 *   Draft / approvals    taken back to Draft on the site if it was sent and isn't live yet
 * Only articles with the Website platform, for a client with a connected site.
 */
export async function syncArticle(articleId: string) {
  const { data } = await supabaseAdmin.from("website_blogs").select(ARTICLE_SELECT).eq("id", articleId).maybeSingle();
  const article = data as ArticleRow | null;
  if (!article) throw new Error("Article not found.");
  const connection = await getConnection(article.project_id);
  if (!connection) return { skipped: "This client's website isn't connected to Cream." };
  if (!(article.platforms ?? []).includes("website")) return { skipped: "Website isn't one of this article's platforms." };

  const now = new Date().toISOString();
  try {
    let post: SitePostSummary | null = null;
    if (article.status === "scheduled" || article.status === "live") {
      const status = article.status === "live" ? "published" : "scheduled";
      const result = await callSite<{ post: SitePostSummary }>(connection, {
        action: "upsert",
        id: article.site_post_id,
        post: sitePostFor(article, connection, status),
      });
      post = result.post;
    } else if (article.site_post_id && article.site_status !== "published") {
      const result = await callSite<{ post: SitePostSummary }>(connection, { action: "unschedule", id: article.site_post_id });
      post = result.post;
    } else {
      return { skipped: "Nothing to send until the article is Scheduled." };
    }

    const update: Record<string, unknown> = {
      site_post_id: post.id,
      site_slug: post.slug,
      site_status: post.status,
      site_synced_at: now,
      site_sync_error: null,
      live_url: post.url,
    };
    if (post.image_url !== undefined && article.image_url) {
      update.site_image_source = article.image_url;
      update.site_image_url = post.image_url;
    }
    await supabaseAdmin.from("website_blogs").update(update).eq("id", article.id);
    return { post };
  } catch (error) {
    const message = error instanceof Error ? error.message : "The website didn't accept the article.";
    await supabaseAdmin.from("website_blogs").update({ site_sync_error: message, site_synced_at: now }).eq("id", article.id);
    throw new Error(message);
  }
}

// ── Import what is already on the site ──────────────────────────────────────

type SiteListPost = {
  id: string;
  slug: string;
  status: "draft" | "scheduled" | "published";
  url: string | null;
  title: string;
  title_ar?: string | null;
  excerpt?: string;
  excerpt_ar?: string | null;
  seo_title?: string;
  seo_description?: string;
  seo_title_ar?: string | null;
  seo_description_ar?: string | null;
  author_id?: string | null;
  category?: string;
  service?: string;
  image_url?: string;
  image_alt?: string;
  image_alt_ar?: string | null;
  body?: unknown;
  body_ar?: unknown;
  body_html?: string;
  body_ar_html?: string;
  faq?: { q: string; a: string }[];
  faq_ar?: { q: string; a: string }[] | null;
  sources?: { text: string }[];
  featured?: boolean;
  schema?: unknown;
  published_at: string;
};

const normalise = (title: string | null | undefined) => (title ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Pulls every post already on the site into the client's SEO & GEO articles, so Cream holds the full list.
 * Matched to Cream articles by site id, then by English title; anything new is added. Live and Scheduled posts
 * are ticked for LinkedIn and Google Business Profile, which the team has already done for them.
 */
export async function importFromSite(projectId: string) {
  const connection = await getConnection(projectId);
  if (!connection) throw new Error("This client's website isn't connected to Cream.");
  const { posts, authors } = await callSite<{ posts: SiteListPost[]; authors: SiteConnection["authors"] }>(connection, { action: "list" });

  const categories = [...new Set([...connection.categories, ...posts.map((post) => post.category).filter((c): c is string => Boolean(c))])];
  await supabaseAdmin
    .from("seo_site_connections")
    .update({ authors, categories, last_import_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("project_id", projectId);

  const { data: existing } = await supabaseAdmin.from("website_blogs").select("id, title, site_post_id, platforms").eq("project_id", projectId);
  const bySiteId = new Map((existing ?? []).filter((row) => row.site_post_id).map((row) => [row.site_post_id as string, row]));
  const byTitle = new Map((existing ?? []).filter((row) => !row.site_post_id && row.title).map((row) => [normalise(row.title as string), row]));
  const authorName = new Map(authors.map((author) => [author.id, author.name]));

  // Sites store their own images as paths ("/assets/news/x.jpg"). Cream shows the full address, and keeps the
  // site's own value in site_image_url so an unchanged cover is sent back exactly as the site had it.
  const absolute = (src?: string | null) => {
    if (!src) return null;
    try {
      return new URL(src, connection.site_url).toString();
    } catch {
      return src;
    }
  };

  let added = 0;
  let updated = 0;
  for (const post of posts) {
    const match = bySiteId.get(post.id) ?? byTitle.get(normalise(post.title));
    const distributed = post.status !== "draft";
    const platforms = [...new Set([...((match?.platforms as string[] | null) ?? []), "website", ...(distributed ? ["linkedin", "google_business_profile"] : [])])];
    const row = {
      project_id: projectId,
      status: post.status === "published" ? "live" : post.status === "scheduled" ? "scheduled" : "draft",
      content_type: "on_page",
      platforms,
      publication_type: "website_blog",
      scheduled_date: post.published_at?.slice(0, 10) ?? null,
      title: post.title,
      title_ar: post.title_ar || null,
      content: post.body_html || blocksToHtml(post.body) || null,
      content_ar: post.body_ar_html || blocksToHtml(post.body_ar) || null,
      faqs: (post.faq ?? []).map((faq) => ({ question: faq.q, answer: faq.a })),
      faqs_ar: (post.faq_ar ?? []).map((faq) => ({ question: faq.q, answer: faq.a })),
      image_url: absolute(post.image_url),
      author: (post.author_id && authorName.get(post.author_id)) || null,
      site_post_id: post.id,
      site_slug: post.slug,
      site_status: post.status,
      site_image_source: absolute(post.image_url),
      site_image_url: post.image_url || null,
      site_fields: {
        excerpt: post.excerpt ?? "",
        excerpt_ar: post.excerpt_ar ?? "",
        seo_title: post.seo_title ?? "",
        seo_description: post.seo_description ?? "",
        seo_title_ar: post.seo_title_ar ?? "",
        seo_description_ar: post.seo_description_ar ?? "",
        category: post.category ?? "",
        service: post.service ?? "",
        image_alt: post.image_alt ?? "",
        image_alt_ar: post.image_alt_ar ?? "",
        author_id: post.author_id ?? null,
        sources: post.sources ?? [],
        featured: Boolean(post.featured),
        schema: post.schema ?? null,
      },
      live_url: post.url,
      site_synced_at: new Date().toISOString(),
      site_sync_error: null,
      updated_at: new Date().toISOString(),
    };
    if (match) {
      const { error } = await supabaseAdmin.from("website_blogs").update(row).eq("id", match.id);
      if (error) throw new Error(error.message);
      updated += 1;
    } else {
      const { error } = await supabaseAdmin.from("website_blogs").insert(row);
      if (error) throw new Error(error.message);
      added += 1;
    }
  }
  return { posts: posts.length, added, updated };
}

// ── Daily live check ─────────────────────────────────────────────────────────

export type LiveCheckResult = {
  live: { articleId: string; projectId: string; title: string; url: string | null; platforms: string[]; contentType: string }[];
  missing: { articleId: string; projectId: string; title: string; reason: string }[];
};

/**
 * For connected sites: every article Scheduled for today or earlier is checked on the site. Published ones are
 * marked Live in Cream with their link; anything not live is reported (once a day) so the team can act.
 */
export async function checkScheduledLive(today = dubaiDate()): Promise<LiveCheckResult> {
  const result: LiveCheckResult = { live: [], missing: [] };
  const { data: connections } = await supabaseAdmin.from("seo_site_connections").select("project_id").eq("enabled", true);
  for (const { project_id: projectId } of (connections ?? []) as { project_id: string }[]) {
    const connection = await getConnection(projectId);
    if (!connection) continue;
    const { data: due } = await supabaseAdmin
      .from("website_blogs")
      .select("id, title, site_post_id, platforms, content_type, live_alerted_at, site_sync_error")
      .eq("project_id", projectId)
      .eq("status", "scheduled")
      .lte("scheduled_date", today)
      .contains("platforms", ["website"]);
    if (!due?.length) continue;

    const ids = due.map((row) => row.site_post_id).filter((id): id is string => Boolean(id));
    let statuses = new Map<string, SitePostSummary>();
    try {
      const { posts } = ids.length ? await callSite<{ posts: SitePostSummary[] }>(connection, { action: "status", ids }) : { posts: [] };
      statuses = new Map(posts.map((post) => [post.id, post]));
    } catch (error) {
      for (const row of due) {
        result.missing.push({ articleId: row.id, projectId, title: row.title ?? "Untitled", reason: `Couldn't reach the website: ${error instanceof Error ? error.message : "unknown error"}` });
      }
      continue;
    }

    const now = new Date().toISOString();
    for (const row of due) {
      const post = row.site_post_id ? statuses.get(row.site_post_id) : undefined;
      if (post?.status === "published") {
        await supabaseAdmin
          .from("website_blogs")
          .update({ status: "live", site_status: "published", live_url: post.url, live_checked_at: now, updated_at: now })
          .eq("id", row.id)
          .eq("status", "scheduled");
        result.live.push({ articleId: row.id, projectId, title: row.title ?? "Untitled", url: post.url, platforms: (row.platforms as string[]) ?? [], contentType: row.content_type as string });
        continue;
      }
      if (row.live_alerted_at && (row.live_alerted_at as string).slice(0, 10) === now.slice(0, 10)) continue;
      const reason = !row.site_post_id
        ? row.site_sync_error
          ? `It never reached the website: ${row.site_sync_error}`
          : "It was never sent to the website."
        : !post
          ? "It is no longer on the website."
          : post.status === "draft"
            ? "It is a Draft on the website."
            : "It is still waiting on the website.";
      await supabaseAdmin.from("website_blogs").update({ live_checked_at: now, live_alerted_at: now }).eq("id", row.id);
      result.missing.push({ articleId: row.id, projectId, title: row.title ?? "Untitled", reason });
    }
  }
  return result;
}
