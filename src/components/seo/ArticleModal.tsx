"use client";

import { articleLanguages, isRtl, languageName, siteKey, type Translation, type Translations } from "@/lib/articleLanguages";
import { isSuperRole } from "@/lib/roles";
import { formatTime12 } from "@/lib/social/time";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import { previewedRole } from "@/lib/viewAs";
import RichTextEditor from "@/components/RichTextEditor";
import {
  IMAGE_EXTENSIONS,
  assetPreviewSrc,
  chooseFromDropbox,
  fallBackToFullImage,
  isDropboxConfigured,
  toDropboxRawLink,
} from "@/lib/dropbox";
import {
  defaultPlatforms,
  ARTICLE_FIELDS,
  ARTICLE_PLATFORMS,
  ARTICLE_STATUSES,
  CONTENT_TYPES,
  type Article,
  type ArticlePlatform,
  type ArticleStatus,
  type ContentType,
  type Faq,
  type SiteFields,
  type PressRelease,
  contentTypeLabel,
  htmlIsEmpty,
  legacyPublicationType,
} from "@/lib/seoArticles";
import TimeField from "@/components/TimeField";
import { tryCreamProxy } from "@/lib/playable";

export type ArticleClient = {
  id: string;
  name: string;
  brand_color: string | null;
  logo_url: string | null;
};

type Feedback = {
  id: string;
  action: string;
  client_name: string | null;
  comment: string | null;
  created_at: string;
};

type Props = {
  client: ArticleClient;
  article: Article | null;
  defaultDate?: string | null;
  onClose: () => void;
  onSaved: (article: Article) => void;
  onDeleted: (id: string) => void;
};

const sectionTitle =
  "text-xs font-semibold uppercase tracking-wide text-slate-900";
const field =
  "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none";
const label = "mb-1.5 block text-xs font-medium text-slate-600";

function cleanFaqs(faqs: Faq[]) {
  return faqs
    .map((faq) => ({
      question: faq.question.trim(),
      answer: faq.answer.trim(),
    }))
    .filter((faq) => faq.question || faq.answer);
}

/** Create or edit one SEO & GEO piece (on-page article or press release) in English and Arabic. */
export default function ArticleModal({
  client,
  article,
  defaultDate,
  onClose,
  onSaved,
  onDeleted,
}: Props) {
  const [tab, setTab] = useState<"publishing" | "website" | "press" | "linkedin" | "gbp">("publishing");
  const [lang, setLang] = useState<string>("en");
  // The client's article languages (SEO & GEO Settings): primary first. Before they load, English and Arabic.
  const [langs, setLangs] = useState<string[]>(() => articleLanguages());
  // Connected website (Settings > Website): Cream sends the article there when it is Scheduled.
  const [site, setSite] = useState<{ site_url: string; categories: string[]; authors: { id: string; name: string }[] } | null>(null);
  const [siteFields, setSiteFields] = useState<SiteFields>(article?.site_fields ?? {});
  const [siteSlug, setSiteSlug] = useState(article?.site_slug ?? "");
  const [gbpPost, setGbpPost] = useState(article?.gbp_post ?? "");
  const [gbpPosted, setGbpPosted] = useState<{ at: string; url: string | null } | null>(article?.gbp_posted_at ? { at: article.gbp_posted_at, url: article.gbp_post_url ?? null } : null);
  const [gbpPosting, setGbpPosting] = useState(false);
  const [gbpBusy, setGbpBusy] = useState(false);
  const [gbpNote, setGbpNote] = useState<string | null>(null);
  const [linkedinPost, setLinkedinPost] = useState(article?.linkedin_post ?? "");
  const [linkedinUrl, setLinkedinUrl] = useState(article?.linkedin_url ?? "");
  const [linkedinNote, setLinkedinNote] = useState<string | null>(null);
  const [press, setPress] = useState<PressRelease>(article?.press_release ?? { headline: "", summary: "", body: "" });
  const [pressUrl, setPressUrl] = useState(article?.press_url ?? "");
  const [pressBusy, setPressBusy] = useState(false);
  const [pressNote, setPressNote] = useState<string | null>(null);
  // Saved here but the website refused it: the pop-up stays open, and closing it still refreshes the list.
  const [savedRow, setSavedRow] = useState<Article | null>(null);
  const current = savedRow ?? article;
  const close = () => (savedRow ? onSaved(savedRow) : onClose());
  const [status, setStatus] = useState<ArticleStatus>(
    article?.status ?? "draft",
  );
  const [date, setDate] = useState(
    article?.scheduled_date?.slice(0, 10) ?? defaultDate ?? "",
  );
  const [time, setTime] = useState(article?.scheduled_time?.slice(0, 5) ?? "");
  const [contentType, setContentType] = useState<ContentType>(
    article?.content_type ?? "on_page",
  );
  const [platforms, setPlatforms] = useState<ArticlePlatform[]>(
    article?.platforms ?? defaultPlatforms(article?.content_type ?? "on_page"),
  );
  const [author, setAuthor] = useState(article?.author ?? "");
  const [authorTitle, setAuthorTitle] = useState(article?.author_title ?? "");
  const [contactPhone, setContactPhone] = useState(article?.contact_phone ?? "");
  const [contactEmail, setContactEmail] = useState(article?.contact_email ?? "");
  const [imageUrl, setImageUrl] = useState(article?.image_url ?? "");
  const [title, setTitle] = useState(article?.title ?? "");
  const [titleAr, setTitleAr] = useState(article?.title_ar ?? "");
  const [content, setContent] = useState(article?.content ?? "");
  const [contentAr, setContentAr] = useState(article?.content_ar ?? "");
  const [faqs, setFaqs] = useState<Faq[]>(article?.faqs ?? []);
  const [faqsAr, setFaqsAr] = useState<Faq[]>(article?.faqs_ar ?? []);
  const [translations, setTranslations] = useState<Translations>(article?.translations ?? {});
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);
  const [indexCheck, setIndexCheck] = useState<"ask" | "refused" | null>(null);
  // The Super Admin assigned to Client Approval (Team Management) can approve this piece on the client's behalf.
  const [canApproveForClient, setCanApproveForClient] = useState(false);
  const [approving, setApproving] = useState(false);
  const [approveNote, setApproveNote] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data: auth } = await supabaseClient.auth.getUser();
      if (!auth.user) return;
      const [me, owner] = await Promise.all([
        supabaseClient.from("users").select("role").eq("id", auth.user.id).maybeSingle(),
        supabaseClient.from("social_projects").select("client_approver_ids").eq("id", client.id).maybeSingle(),
      ]);
      const ids = ((owner.data as { client_approver_ids?: string[] | null } | null)?.client_approver_ids ?? []) as string[];
      if (!cancelled) setCanApproveForClient(ids.includes(auth.user.id) && isSuperRole(previewedRole((me.data as { role?: string } | null)?.role)));
    })();
    return () => {
      cancelled = true;
    };
  }, [client.id]);

  async function approveForClient() {
    if (!article) return;
    setApproving(true);
    setApproveNote(null);
    try {
      const { data } = await supabaseClient.auth.getSession();
      const res = await fetch(`/api/seo/${client.id}/approve-article`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
        body: JSON.stringify({ articleId: article.id }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; status?: ArticleStatus };
      if (!res.ok) throw new Error(body.error ?? "Could not approve");
      if (body.status) setStatus(body.status);
      const { data: rows } = await supabaseClient
        .from("social_content_feedback")
        .select("id, action, client_name, comment, created_at")
        .eq("blog_id", article.id)
        .order("created_at", { ascending: false });
      setFeedback((rows ?? []) as Feedback[]);
      setApproveNote(body.status === "scheduled" ? "Approved on behalf of the client and moved to Scheduled." : "Approved on behalf of the client. Set the date and platforms to schedule it.");
    } catch (e) {
      setApproveNote(e instanceof Error ? e.message : "Could not approve");
    } finally {
      setApproving(false);
    }
  }
  const [indexingConfirmedAt, setIndexingConfirmedAt] = useState<string | null>(
    article?.indexing_confirmed_at ?? null,
  );

  useEffect(() => {
    let cancelled = false;
    if (article) {
      supabaseClient
        .from("social_content_feedback")
        .select("id, action, client_name, comment, created_at")
        .eq("blog_id", article.id)
        .order("created_at", { ascending: false })
        .then(({ data }) => {
          if (!cancelled) setFeedback((data ?? []) as Feedback[]);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [article]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    let alive = true;
    supabaseClient
      .from("seo_site_connections")
      .select("site_url, enabled, categories, authors")
      .eq("project_id", client.id)
      .maybeSingle()
      .then(({ data }) => {
        if (alive && data?.enabled) setSite({ site_url: data.site_url as string, categories: (data.categories as string[]) ?? [], authors: (data.authors as { id: string; name: string }[]) ?? [] });
      });
    return () => {
      alive = false;
    };
  }, [client.id]);

  useEffect(() => {
    let alive = true;
    supabaseClient
      .from("seo_report_settings")
      .select("primary_language, secondary_languages")
      .eq("client_id", client.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (alive && !error && data) setLangs(articleLanguages(data.primary_language as string | null, data.secondary_languages as string[] | null));
      });
    return () => {
      alive = false;
    };
  }, [client.id]);

  // One field in one language: English in the article's own fields, Arabic in *_ar, the rest in translations.
  const titleIn = (code: string) => (code === "en" ? title : code === "ar" ? titleAr : translations[code]?.title ?? "");
  const contentIn = (code: string) => (code === "en" ? content : code === "ar" ? contentAr : translations[code]?.content ?? "");
  const faqsIn = (code: string) => (code === "en" ? faqs : code === "ar" ? faqsAr : translations[code]?.faqs ?? []);
  const setTranslation = (code: string, patch: Partial<Translation>) => setTranslations((all) => ({ ...all, [code]: { ...all[code], ...patch } }));
  const setTitleIn = (code: string, value: string) => (code === "en" ? setTitle(value) : code === "ar" ? setTitleAr(value) : setTranslation(code, { title: value }));
  const setContentIn = (code: string, value: string) => (code === "en" ? setContent(value) : code === "ar" ? setContentAr(value) : setTranslation(code, { content: value }));
  const setFaqsIn = (code: string, update: (list: Faq[]) => Faq[]) =>
    code === "en" ? setFaqs(update) : code === "ar" ? setFaqsAr(update) : setTranslations((all) => ({ ...all, [code]: { ...all[code], faqs: update(all[code]?.faqs ?? []) } }));
  const primaryLang = langs[0] ?? "en";
  const activeLang = lang === "faq" || langs.includes(lang) ? lang : primaryLang;
  const listNames = (codes: string[]) => codes.map(languageName).join(codes.length > 2 ? ", " : " and ").replace(/, ([^,]*)$/, " and $1");

  /** Why a stage can't be picked yet ("" when it can). */
  function blockedReason(key: ArticleStatus) {
    const order = ARTICLE_STATUSES.findIndex((item) => item.key === key);
    if (order >= 1 && (!titleIn(primaryLang).trim() || htmlIsEmpty(contentIn(primaryLang))))
      return `Write the ${languageName(primaryLang)} title and content first`;
    if (order >= 3 && !date) return "Set the publish date first";
    if (order >= 3 && platforms.length === 0)
      return "Pick at least one platform first";
    if (order >= 3 && platforms.includes("website") && langs.some((code) => ["seo_title", "seo_description"].some((base) => !String(siteFields[siteKey(base, code)] ?? "").trim())))
      return `Fill in the ${listNames(langs)} Meta Title and Meta Description (Website tab) first`;
    return "";
  }

  const currentIndex = ARTICLE_STATUSES.findIndex(
    (item) => item.key === status,
  );
  const nextStep = ARTICLE_STATUSES[currentIndex + 1];
  const nextBlocked = nextStep ? blockedReason(nextStep.key) : "";

  async function pickCover() {
    setPickError(null);
    try {
      const [file] = await chooseFromDropbox({ extensions: IMAGE_EXTENSIONS });
      if (file) setImageUrl(toDropboxRawLink(file.link));
    } catch (pickFailure) {
      setPickError(
        pickFailure instanceof Error
          ? pickFailure.message
          : "Could not open Dropbox.",
      );
    }
  }

  function togglePlatform(key: ArticlePlatform) {
    setPlatforms((current) =>
      current.includes(key)
        ? current.filter((item) => item !== key)
        : [...current, key],
    );
  }

  const isPress = contentType === "press_release" || platforms.includes("press_distribution");

  async function save() {
    if (!titleIn(primaryLang).trim()) {
      setTab("website");
      setLang(primaryLang);
      setError(`Give it a${/^[aeiou]/i.test(languageName(primaryLang)) ? "n" : ""} ${languageName(primaryLang)} title.`);
      return;
    }
    // Older articles may predate these fields, so only check a stage the user is moving to.
    const reason = status !== article?.status ? blockedReason(status) : "";
    if (reason) {
      setError(`${reason} or pick an earlier stage.`);
      return;
    }
    setSaving(true);
    setError(null);
    const payload = {
      project_id: client.id,
      status,
      scheduled_date: date || null,
      scheduled_time: time || null,
      content_type: contentType,
      platforms,
      publication_type: legacyPublicationType(contentType, platforms),
      author: author.trim() || null,
      author_title: authorTitle.trim() || null,
      // The media contact only applies to press releases.
      contact_phone: isPress ? contactPhone.trim() || null : null,
      contact_email: isPress ? contactEmail.trim() || null : null,
      image_url: imageUrl || null,
      // English is the article's main title; a client without English keeps its primary language's title there.
      title: title.trim() || titleIn(primaryLang).trim(),
      title_ar: titleAr.trim() || null,
      content: htmlIsEmpty(content) ? null : content,
      content_ar: htmlIsEmpty(contentAr) ? null : contentAr,
      faqs: cleanFaqs(faqs),
      faqs_ar: cleanFaqs(faqsAr),
      translations: Object.fromEntries(
        Object.entries(translations)
          .map(([code, t]) => [code, { title: t.title?.trim() || undefined, content: t.content && !htmlIsEmpty(t.content) ? t.content : undefined, faqs: cleanFaqs(t.faqs ?? []) ?? undefined }] as const)
          .filter(([, t]) => t.title || t.content || t.faqs?.length),
      ),
      indexing_confirmed_at: status === "live" ? indexingConfirmedAt : null,
      site_fields: siteFields,
      site_slug: siteSlug.trim() || null,
      gbp_post: gbpPost.trim() || null,
      linkedin_post: htmlIsEmpty(linkedinPost) ? null : linkedinPost,
      linkedin_url: linkedinUrl.trim() || null,
      press_release: press.headline.trim() || press.body.trim() ? press : null,
      press_url: pressUrl.trim() || null,
      updated_at: new Date().toISOString(),
    };
    const result = current
      ? await supabaseClient
          .from("website_blogs")
          .update(payload)
          .eq("id", current.id)
          .select(ARTICLE_FIELDS)
          .single()
      : await supabaseClient
          .from("website_blogs")
          .insert(payload)
          .select(ARTICLE_FIELDS)
          .single();
    setSaving(false);
    if (result.error || !result.data) {
      setError(result.error?.message || "Could not save. Try again.");
      return;
    }
    let saved = result.data as unknown as Article;

    // Connected website: send it (Scheduled or Live), or take it back to Draft there.
    if (site && platforms.includes("website") && (saved.status === "scheduled" || saved.status === "live" || saved.site_post_id)) {
      setSaving(true);
      try {
        const { data: session } = await supabaseClient.auth.getSession();
        const res = await fetch(`/api/seo/articles/${saved.id}/site-sync`, {
          method: "POST",
          headers: { Authorization: `Bearer ${session.session?.access_token ?? ""}` },
        });
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        const { data: fresh } = await supabaseClient.from("website_blogs").select(ARTICLE_FIELDS).eq("id", saved.id).single();
        if (fresh) saved = fresh as unknown as Article;
        if (!res.ok) {
          setSavedRow(saved);
          setTab("website");
          setError(`Saved in Cream, but the website didn't take it: ${body.error ?? "unknown error"}`);
          return;
        }
      } finally {
        setSaving(false);
      }
    }
    onSaved(saved);
  }

  async function remove() {
    if (!article) return;
    setSaving(true);
    // Sent to a connected website and not live yet: take it back to Draft there first, so it never publishes.
    if (current?.site_post_id && current.site_status !== "published") {
      await supabaseClient.from("website_blogs").update({ status: "draft" }).eq("id", article.id);
      const { data: session } = await supabaseClient.auth.getSession();
      const res = await fetch(`/api/seo/articles/${article.id}/site-sync`, { method: "POST", headers: { Authorization: `Bearer ${session.session?.access_token ?? ""}` } });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setSaving(false);
        setError(`Couldn't take it off the website, so it wasn't deleted: ${body.error ?? "unknown error"}`);
        return;
      }
    }
    const { error: deleteError } = await supabaseClient
      .from("website_blogs")
      .delete()
      .eq("id", article.id);
    setSaving(false);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    onDeleted(article.id);
  }

  const brand = client.brand_color || "#66683F";
  const ar = activeLang === "ar";
  // Other languages than English and Arabic: English labels with the language's name.
  const other = activeLang !== "en" && activeLang !== "ar" ? ` (${languageName(activeLang)})` : "";

  function faqEditor(code: string) {
    const isAr = code === "ar";
    const list = faqsIn(code);
    const setList = (update: (current: Faq[]) => Faq[]) => setFaqsIn(code, update);
    const suffix = code !== "en" && code !== "ar" ? ` (${languageName(code)})` : "";
    return (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <p className={sectionTitle}>
                      {isAr ? "الأسئلة الشائعة" : `FAQs${suffix}`}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setList((current) => [
                          ...current,
                          { question: "", answer: "" },
                        ])
                      }
                      className="text-sm font-semibold text-brand-olive hover:underline"
                    >
                      {isAr ? "+ إضافة سؤال" : "+ Add a question"}
                    </button>
                  </div>
                  {list.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-sm text-slate-500">
                      {isAr
                        ? "لا توجد أسئلة بعد"
                        : "No FAQs yet. Add the questions people ask about this topic."}
                    </p>
                  ) : (
                    <ol className="space-y-3">
                      {list.map((faq, index) => (
                        <li
                          key={index}
                          className="rounded-xl border border-slate-200 p-3"
                        >
                          <div className="mb-2 flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-500">
                              {isAr
                                ? `سؤال ${index + 1}`
                                : `Question ${index + 1}`}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setList((current) =>
                                  current.filter(
                                    (_, position) => position !== index,
                                  ),
                                )
                              }
                              className="text-xs font-semibold text-rose-600 hover:underline"
                            >
                              {isAr ? "حذف" : "Remove"}
                            </button>
                          </div>
                          <input
                            value={faq.question}
                            onChange={(event) =>
                              setList((current) =>
                                current.map((item, position) =>
                                  position === index
                                    ? { ...item, question: event.target.value }
                                    : item,
                                ),
                              )
                            }
                            placeholder={isAr ? "السؤال" : "Question"}
                            className={`${field} mb-2`}
                          />
                          <textarea
                            value={faq.answer}
                            onChange={(event) =>
                              setList((current) =>
                                current.map((item, position) =>
                                  position === index
                                    ? { ...item, answer: event.target.value }
                                    : item,
                                ),
                              )
                            }
                            rows={3}
                            placeholder={isAr ? "الإجابة" : "Answer"}
                            className="w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
                          />
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
    );
  }


  const siteTab = platforms.includes("website") ? site : null;
  const tabs: { key: typeof tab; label: string }[] = [
    { key: "publishing", label: "Publishing" },
    { key: "website", label: platforms.includes("website") ? "Website" : "Content" },
    ...(platforms.includes("press_distribution") ? [{ key: "press" as const, label: "Press Release" }] : []),
    ...(platforms.includes("linkedin") ? [{ key: "linkedin" as const, label: "LinkedIn" }] : []),
    ...(platforms.includes("google_business_profile") ? [{ key: "gbp" as const, label: "GBP" }] : []),
  ];
  const activeTab = tabs.some((item) => item.key === tab) ? tab : "publishing";
  const articleLink =
    current?.live_url ||
    (siteTab ? `${siteTab.site_url}/insights/${siteSlug || title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}` : "");

  /**
   * The LinkedIn Article: the English article without empty paragraphs (LinkedIn has no tables, so each table
   * becomes a list), its FAQs, and the closing line with the article title as the link.
   */
  function linkedinFromArticle() {
    const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const doc = new DOMParser().parseFromString(content || "", "text/html");
    doc.querySelectorAll("table").forEach((table) => {
      const rows = Array.from(table.querySelectorAll("tr")).map((row) => Array.from(row.querySelectorAll("th, td")).map((cell) => (cell.textContent ?? "").trim()));
      const [head, ...body] = table.querySelector("th") || rows.length > 1 ? rows : [[], ...rows];
      const list = doc.createElement("ul");
      for (const cells of body) {
        if (!cells.some(Boolean)) continue;
        const item = doc.createElement("li");
        const rest = cells.slice(1).map((cell, index) => (head[index + 1] ? `${head[index + 1]}: ${cell}` : cell)).filter((part) => !part.endsWith(": "));
        item.innerHTML = `<strong>${escape(cells[0])}</strong>${rest.length ? `: ${escape(rest.join("; "))}` : ""}`;
        list.appendChild(item);
      }
      table.replaceWith(list);
    });
    let html = doc.body.innerHTML.replace(/<p>(\s|&nbsp;|<br\s*\/?>)*<\/p>/g, "");
    const list = cleanFaqs(faqs);
    if (list.length) html += `<h2>FAQs</h2>${list.map((faq) => `<h3>${escape(faq.question)}</h3><p>${escape(faq.answer)}</p>`).join("")}`;
    if (articleLink) html += `<p>For the full guide, read <a href="${escape(articleLink)}">${escape(title.trim())}</a> on the ${escape(client.name)} blog.</p>`;
    return html;
  }

  const [linkCopied, setLinkCopied] = useState(false);
  async function copyRich(html: string) {
    const plain = new DOMParser().parseFromString(html, "text/html").body.innerText;
    if (typeof ClipboardItem !== "undefined") {
      await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([plain], { type: "text/plain" }) })]);
    } else {
      await navigator.clipboard.writeText(plain);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 p-2 sm:p-6"
      onClick={(event) => event.target === event.currentTarget && close()}
    >
      <div className="flex h-full max-h-[920px] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            {client.logo_url ? (
              <img
                src={client.logo_url}
                alt=""
                className="h-10 w-10 shrink-0 rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] object-cover"
              />
            ) : (
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                style={{ backgroundColor: brand }}
              >
                {client.name.charAt(0)}
              </span>
            )}
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold text-slate-900">
                {title.trim() || (article ? "Untitled" : "New article")}
              </h2>
              <p className="truncate text-xs text-slate-500">
                <Link
                  href={`/seo/${client.id}`}
                  className="font-medium text-brand-olive hover:underline"
                >
                  {client.name}
                </Link>
                {date
                  ? ` · ${new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}${time ? `, ${formatTime12(time)}` : ""}`
                  : ""}
                {` · ${contentTypeLabel(contentType)}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="rounded-lg p-2 text-xl leading-none text-slate-500 hover:bg-slate-100"
          >
            ×
          </button>
        </div>

        {/* Workflow stepper */}
        <div className="shrink-0 border-b border-slate-200 bg-brand-cream/40 px-5 py-3">
          <ol className="flex items-start gap-1 overflow-x-auto overflow-y-hidden pb-1 scrollbar-hide">
            {ARTICLE_STATUSES.map((step, index) => {
              const reason = step.key === status ? "" : blockedReason(step.key);
              const done = index < currentIndex;
              const current = index === currentIndex;
              return (
                <li
                  key={step.key}
                  className="flex min-w-[104px] flex-1 flex-col items-center"
                >
                  <div className="flex w-full items-center">
                    <span
                      className={`h-0.5 flex-1 ${index === 0 ? "bg-transparent" : done || current ? "bg-brand-olive" : "bg-slate-200"}`}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (reason) return;
                        // Going live needs the indexing checklist first.
                        if (step.key === "live" && status !== "live")
                          setIndexCheck("ask");
                        else setStatus(step.key);
                      }}
                      disabled={Boolean(reason)}
                      title={reason || `Move to ${step.label}`}
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold transition-colors ${
                        current
                          ? "border-brand-olive bg-brand-olive text-white"
                          : done
                            ? "border-brand-olive bg-white text-brand-olive hover:bg-brand-olive-tint"
                            : reason
                              ? "cursor-not-allowed border-slate-200 bg-white text-slate-300"
                              : "border-slate-300 bg-white text-slate-500 hover:border-brand-olive hover:text-brand-olive"
                      }`}
                    >
                      {done ? (
                        <svg
                          className="h-3.5 w-3.5"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="3"
                          aria-hidden
                        >
                          <path d="m5 12 5 5L20 7" />
                        </svg>
                      ) : (
                        index + 1
                      )}
                    </button>
                    <span
                      className={`h-0.5 flex-1 ${index === ARTICLE_STATUSES.length - 1 ? "bg-transparent" : done ? "bg-brand-olive" : "bg-slate-200"}`}
                    />
                  </div>
                  <span
                    className={`mt-1.5 text-center text-[11px] leading-tight ${current ? "font-semibold text-slate-900" : reason ? "text-slate-300" : "text-slate-600"}`}
                  >
                    {step.label}
                  </span>
                </li>
              );
            })}
          </ol>
          {article && canApproveForClient && (status === "content_approval" || status === "client_approval") && (
            <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={approving}
                onClick={() => void approveForClient()}
                className="rounded-full bg-brand-olive px-4 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {approving ? "Approving…" : "Approve on behalf of the client"}
              </button>
            </div>
          )}
          {approveNote && <p className="mt-1 text-center text-xs text-slate-600">{approveNote}</p>}
          {nextStep && nextBlocked && (
            <p className="mt-1 text-center text-xs font-medium text-amber-700">
              To move to {nextStep.label}:{" "}
              {nextBlocked.charAt(0).toLowerCase() + nextBlocked.slice(1)}.
            </p>
          )}
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto sm:flex-row sm:overflow-hidden">
          {/* Left: image and details shared by both languages */}
          <aside className="shrink-0 space-y-5 border-b border-slate-200 bg-slate-50 p-4 sm:w-80 sm:overflow-y-auto sm:border-b-0 sm:border-r">
            <div>
              <p className={`${sectionTitle} mb-2`}>Creative</p>
              {imageUrl ? (
                <>
                  <div className="group relative aspect-video w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                    <img
                      ref={imageRef}
                      src={assetPreviewSrc(imageUrl, 640)}
                      alt=""
                      onClick={() =>
                        void imageRef.current?.requestFullscreen?.()
                      }
                      onError={(event) =>
                        fallBackToFullImage(event.currentTarget, imageUrl) || tryCreamProxy(event.currentTarget, imageUrl)
                      }
                      className="h-full w-full cursor-zoom-in object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void imageRef.current?.requestFullscreen?.()
                      }
                      aria-label="View full screen"
                      title="Full screen"
                      className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-lg bg-white/90 text-slate-700 shadow hover:bg-white"
                    >
                      <svg
                        className="h-4 w-4"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        aria-hidden
                      >
                        <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
                      </svg>
                    </button>
                  </div>
                  <div className="mt-2 flex gap-2 text-sm font-semibold">
                    <button
                      type="button"
                      onClick={() => void pickCover()}
                      className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-slate-900 hover:bg-slate-50"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => setImageUrl("")}
                      className="px-2 text-rose-600 hover:text-rose-700"
                    >
                      Remove
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => void pickCover()}
                  disabled={!isDropboxConfigured()}
                  className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-white text-sm text-slate-500 hover:border-brand-olive hover:text-brand-olive disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <svg
                    className="h-6 w-6"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden
                  >
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <path d="M21 15l-5-5L5 21" />
                  </svg>
                  {isDropboxConfigured()
                    ? "Choose from Dropbox"
                    : "Dropbox isn't connected"}
                </button>
              )}
              {pickError && (
                <p className="mt-2 text-xs text-rose-600">{pickError}</p>
              )}
            </div>

            {feedback.length > 0 && (
              <div>
                <p className={`${sectionTitle} mb-2`}>Client feedback</p>
                <ul className="space-y-2">
                  {feedback.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs"
                    >
                      <p
                        className={`font-semibold ${item.action === "approved" ? "text-green-700" : "text-amber-800"}`}
                      >
                        {item.action === "approved"
                          ? "Approved"
                          : "Asked for changes"}
                        <span className="font-normal text-slate-500">
                          {" "}
                          · {item.client_name || "Client"} ·{" "}
                          {new Date(item.created_at).toLocaleDateString(
                            "en-GB",
                            { day: "numeric", month: "short" },
                          )}
                        </span>
                      </p>
                      {item.comment && (
                        <p className="mt-1 whitespace-pre-wrap text-slate-700">
                          {item.comment}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>

          {/* Right: content per language */}
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex shrink-0 gap-1 border-b border-slate-200 px-5">
              {tabs.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={`-mb-px flex items-center gap-2 border-b-2 px-3 py-3 text-sm font-medium ${
                    activeTab === item.key
                      ? "border-brand-olive text-brand-olive"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {activeTab === "website" ? (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="flex shrink-0 gap-1 border-b border-slate-100 bg-slate-50/60 px-5 py-2">
                  {[...langs.map((code) => [code, languageName(code)] as const), ["faq", "FAQ"] as const].map(([key, text]) => (
                    <button key={key} type="button" onClick={() => setLang(key)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${activeLang === key ? "bg-brand-olive text-white" : "text-slate-600 hover:bg-slate-100"}`}>
                      {text}
                    </button>
                  ))}
                </div>
                <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
                  {siteTab && (
                    <>
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
                          <p className="font-semibold text-slate-900">
                            {current?.site_status === "published"
                              ? "Live on the website"
                              : current?.site_status === "scheduled"
                                ? "On the website, waiting for its date"
                                : current?.site_status === "draft"
                                  ? "On the website as a Draft"
                                  : "Not on the website yet"}
                          </p>
                          <p className="mt-1 text-slate-600">
                            {current?.live_url ? (
                              <a href={current.live_url} target="_blank" rel="noreferrer" className="font-medium text-brand-olive hover:underline">
                                {current.live_url}
                              </a>
                            ) : (
                              <>Marked Scheduled, it is sent to {siteTab.site_url.replace(/^https:\/\//, "")} straight away and the site publishes it at 00:02 on its date. Cream then marks it Live.</>
                            )}
                          </p>
                          {current?.site_sync_error && <p className="mt-2 font-medium text-rose-600">Last send failed: {current.site_sync_error}</p>}
                          {current?.site_synced_at && !current.site_sync_error && (
                            <p className="mt-2 text-xs text-slate-500">Last sent {new Date(current.site_synced_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase())}</p>
                          )}
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <div>
                            <label className={label}>Web address (slug)</label>
                            <input value={siteSlug} onChange={(event) => setSiteSlug(event.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, "-"))} placeholder="From the English title" disabled={current?.site_status === "published"} className={`${field} disabled:bg-slate-50 disabled:text-slate-500`} />
                          </div>
                          <div>
                            <label className={label}>Category</label>
                            <div className="flex flex-wrap gap-1.5">
                              {(siteTab.categories.length ? siteTab.categories : ["News"]).map((category) => {
                                const on = (siteFields.category || siteTab.categories[0] || "News") === category;
                                return (
                                  <button key={category} type="button" onClick={() => setSiteFields((f) => ({ ...f, category }))} aria-pressed={on} className={`rounded-full border px-3 py-1.5 text-xs font-medium ${on ? "border-brand-olive bg-brand-olive-tint text-brand-brown" : "border-slate-300 bg-white text-slate-600 hover:border-slate-400"}`}>
                                    {category}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                        {siteTab.authors.length > 0 && (
                          <div className="sm:max-w-md">
                            <p className={label}>Author</p>
                            <div className="flex flex-wrap gap-1.5">
                              {siteTab.authors.map((person) => {
                                const on = siteFields.author_id ? siteFields.author_id === person.id : person.name.trim().toLowerCase() === author.trim().toLowerCase();
                                return (
                                  <button key={person.id} type="button" onClick={() => { setSiteFields((f) => ({ ...f, author_id: person.id })); setAuthor(person.name); }} aria-pressed={on} className={`rounded-full border px-3 py-1.5 text-xs font-medium ${on ? "border-brand-olive bg-brand-olive-tint text-brand-brown" : "border-slate-300 bg-white text-slate-600 hover:border-slate-400"}`}>
                                    {person.name}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                    </>
                  )}
                  <div className="grid gap-4 sm:max-w-2xl sm:grid-cols-2">
                    {!siteTab?.authors.length && (
                      <div>
                        <label className={label}>Author</label>
                        <input value={author} onChange={(event) => setAuthor(event.target.value)} placeholder="Name shown as the author" className={field} />
                      </div>
                    )}
                    <div>
                      <label className={label}>Job title</label>
                      <input value={authorTitle} onChange={(event) => setAuthorTitle(event.target.value)} placeholder="e.g. Marketing Manager" className={field} />
                    </div>
                  </div>
                  {activeLang === "faq" ? (
                    <div className="space-y-6">
                      {langs.map((code) => (
                        <div key={code} dir={isRtl(code) ? "rtl" : "ltr"}>
                          {faqEditor(code)}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div key={activeLang} dir={isRtl(activeLang) ? "rtl" : "ltr"} className="space-y-5">
                        <div>
                          <label className={label}>
                            {ar ? "العنوان" : `Title${other}`}{" "}
                            {activeLang === primaryLang && <span className="text-rose-500">*</span>}
                          </label>
                          <input
                            value={titleIn(activeLang)}
                            onChange={(event) => setTitleIn(activeLang, event.target.value)}
                            placeholder={
                              ar
                                ? "العنوان كما سيُنشر"
                                : other ? "" : "The headline as it will be published"
                            }
                            className={field}
                          />
                        </div>

                        <div>
                          <p className={label}>{ar ? "المحتوى" : `Content${other}`}</p>
                          <RichTextEditor
                            value={contentIn(activeLang)}
                            onChange={(value: string) => setContentIn(activeLang, value)}
                            toolbar="article"
                            dir={isRtl(activeLang) ? "rtl" : "ltr"}
                            minHeight="280px"
                            placeholder={
                              ar ? "اكتب المقال هنا" : other ? "" : "Write the article here"
                            }
                          />
                        </div>

                      {platforms.includes("website") && (() => {
                        const value = (base: string) => String(siteFields[siteKey(base, activeLang)] ?? "");
                        const set = (base: string, next: string) => setSiteFields((f) => ({ ...f, [siteKey(base, activeLang)]: next }));
                        const english = activeLang === "en";
                        return (
                        <div className="grid gap-4 sm:grid-cols-2">
                          <div className="sm:col-span-2">
                            <label className={label}>{ar ? "الملخص" : `Summary${other}`}</label>
                            <textarea value={value("excerpt")} onChange={(event) => set("excerpt", event.target.value)} rows={3} placeholder={english ? "One or two sentences shown on the article card and at the top of the article. Filled in from the article when empty." : ""} className={`${field} h-auto py-2`} />
                          </div>
                          <div>
                            <label className={label}>{ar ? "عنوان الميتا" : `Meta Title${other}`} <span className="text-rose-500">*</span></label>
                            <input value={value("seo_title")} onChange={(event) => set("seo_title", event.target.value)} placeholder={english ? "The headline Google shows" : ""} className={field} />
                            <p className={`mt-1 text-xs ${value("seo_title").length > 60 ? "text-rose-600" : "text-slate-500"}`}>{value("seo_title").length}/60</p>
                          </div>
                          <div>
                            <label className={label}>{ar ? "النص البديل لصورة الغلاف" : `Cover Image Alt Text${other}`}</label>
                            <input value={value("image_alt")} onChange={(event) => set("image_alt", event.target.value)} placeholder={english ? "What the cover shows" : ""} className={field} />
                          </div>
                          <div className="sm:col-span-2">
                            <label className={label}>{ar ? "وصف الميتا" : `Meta Description${other}`} <span className="text-rose-500">*</span></label>
                            <textarea value={value("seo_description")} onChange={(event) => set("seo_description", event.target.value)} rows={2} placeholder={english ? "The text Google shows under the headline" : ""} className={`${field} h-auto py-2`} />
                            <p className={`mt-1 text-xs ${value("seo_description").length > 160 ? "text-rose-600" : "text-slate-500"}`}>{value("seo_description").length}/160</p>
                          </div>
                        </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              </div>
            ) : activeTab === "press" ? (
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Press release</p>
                    <p className="mt-0.5 text-xs text-slate-500">For EIN Presswire. Upload the cover under My Images and set it as the release&apos;s primary image.</p>
                  </div>
                  <button
                    type="button"
                    disabled={pressBusy || !current}
                    title={current ? "" : "Save the article first"}
                    onClick={async () => {
                      if (!current) return;
                      setPressBusy(true);
                      setPressNote(null);
                      try {
                        const { data: session } = await supabaseClient.auth.getSession();
                        const res = await fetch(`/api/seo/articles/${current.id}/press-draft`, { method: "POST", headers: { Authorization: `Bearer ${session.session?.access_token ?? ""}` } });
                        const body = (await res.json().catch(() => ({}))) as { release?: PressRelease; error?: string };
                        if (!res.ok || !body.release) throw new Error(body.error ?? "Couldn't write the release.");
                        setPress(body.release);
                      } catch (failure) {
                        setPressNote(failure instanceof Error ? failure.message : "Couldn't write the release.");
                      } finally {
                        setPressBusy(false);
                      }
                    }}
                    className="rounded-full bg-brand-olive px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {pressBusy ? "Writing…" : press.body ? "Write again" : "Write with Claude"}
                  </button>
                </div>
                <div>
                  <label className={label}>Headline</label>
                  <input value={press.headline} onChange={(event) => setPress((p) => ({ ...p, headline: event.target.value }))} className={field} />
                  <p className={`mt-1 text-xs ${press.headline.length > 110 ? "text-rose-600" : "text-slate-500"}`}>{press.headline.length}/110</p>
                </div>
                <div>
                  <label className={label}>Summary</label>
                  <textarea value={press.summary} onChange={(event) => setPress((p) => ({ ...p, summary: event.target.value }))} rows={2} className={`${field} h-auto py-2`} />
                  <p className={`mt-1 text-xs ${press.summary.length > 250 ? "text-rose-600" : "text-slate-500"}`}>{press.summary.length}/250</p>
                </div>
                <div>
                  <label className={label}>Release</label>
                  <textarea value={press.body} onChange={(event) => setPress((p) => ({ ...p, body: event.target.value }))} rows={14} placeholder="Write with Claude, or type the release here." className={`${field} h-auto py-2 leading-relaxed`} />
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
                  {pressNote && <span className={pressNote === "Copied" ? "text-brand-olive" : "text-rose-600"}>{pressNote}</span>}
                  <button
                    type="button"
                    disabled={!press.body}
                    onClick={() => void navigator.clipboard.writeText(`${press.headline}\n\n${press.summary}\n\n${press.body}`).then(() => setPressNote("Copied"))}
                    className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Copy release
                  </button>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className={label}>Media contact phone</label>
                    <input type="tel" value={contactPhone} onChange={(event) => setContactPhone(event.target.value)} placeholder="Phone number for journalists" className={field} />
                  </div>
                  <div>
                    <label className={label}>Media contact email</label>
                    <input type="email" value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} placeholder="Email for journalists" className={field} />
                  </div>
                </div>
                <div className="sm:max-w-xl">
                  <label className={label}>EIN Presswire link</label>
                  <input value={pressUrl} onChange={(event) => setPressUrl(event.target.value)} placeholder="Paste the release link once it is published" className={field} />
                </div>
              </div>
            ) : activeTab === "linkedin" ? (
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">LinkedIn Article</p>
                    <p className="mt-0.5 text-xs text-slate-500">Publish as a native LinkedIn Article from the company page with the same cover image, schedule it for the article&apos;s date, then share it to the page feed.</p>
                  </div>
                  <button
                    type="button"
                    disabled={htmlIsEmpty(content)}
                    onClick={() => setLinkedinPost(linkedinFromArticle())}
                    className="rounded-full bg-brand-olive px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {linkedinPost ? "Fill again from the article" : "Fill from the article"}
                  </button>
                </div>
                <div>
                  <label className={label}>Title</label>
                  <div className="flex gap-2">
                    <input value={title} readOnly className={`${field} bg-slate-50`} />
                    <button type="button" onClick={() => void navigator.clipboard.writeText(title.trim()).then(() => setLinkedinNote("Title copied"))} className="shrink-0 rounded-full border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                      Copy
                    </button>
                  </div>
                </div>
                <div>
                  <p className={label}>Article</p>
                  <RichTextEditor value={linkedinPost} onChange={setLinkedinPost} toolbar="article" minHeight="280px" placeholder="Fill from the article, or write it here." />
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
                  {linkedinNote && <span className="text-brand-olive">{linkedinNote}</span>}
                  <button
                    type="button"
                    disabled={htmlIsEmpty(linkedinPost)}
                    onClick={() => void copyRich(linkedinPost).then(() => setLinkedinNote("Article copied with its headings and link"), () => setLinkedinNote("Couldn't copy"))}
                    className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Copy article
                  </button>
                </div>
                <div className="sm:max-w-xl">
                  <label className={label}>LinkedIn link</label>
                  <input value={linkedinUrl} onChange={(event) => setLinkedinUrl(event.target.value)} placeholder="Paste the LinkedIn Article link once it is posted" className={field} />
                </div>
              </div>
            ) : activeTab === "gbp" ? (
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Google Business Profile post</p>
                    <p className="mt-0.5 text-xs text-slate-500">A shorter English version of the article, with the cover image and a Learn more button to it.</p>
                  </div>
                  <button
                    type="button"
                    disabled={gbpBusy || !current}
                    title={current ? "" : "Save the article first"}
                    onClick={async () => {
                      if (!current) return;
                      setGbpBusy(true);
                      setGbpNote(null);
                      try {
                        const { data: session } = await supabaseClient.auth.getSession();
                        const res = await fetch(`/api/seo/articles/${current.id}/gbp-draft`, { method: "POST", headers: { Authorization: `Bearer ${session.session?.access_token ?? ""}` } });
                        const body = (await res.json().catch(() => ({}))) as { post?: string; error?: string };
                        if (!res.ok || !body.post) throw new Error(body.error ?? "Couldn't write the post.");
                        setGbpPost(body.post);
                      } catch (failure) {
                        setGbpNote(failure instanceof Error ? failure.message : "Couldn't write the post.");
                      } finally {
                        setGbpBusy(false);
                      }
                    }}
                    className="rounded-full bg-brand-olive px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {gbpBusy ? "Writing…" : gbpPost ? "Write again" : "Write with Claude"}
                  </button>
                </div>
                <textarea value={gbpPost} onChange={(event) => setGbpPost(event.target.value)} rows={12} placeholder="Write with Claude, or type the post here." className={`${field} h-auto py-2 leading-relaxed`} />
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className={gbpPost.length > 1500 ? "font-semibold text-rose-600" : "text-slate-500"}>{gbpPost.length} / 1,500 characters</span>
                  <div className="flex items-center gap-2">
                    {gbpNote && <span className={gbpNote === "Copied" || gbpNote.startsWith("Posted") ? "text-brand-olive" : "text-rose-600"}>{gbpNote}</span>}
                    <button
                      type="button"
                      disabled={!gbpPost}
                      onClick={() => void navigator.clipboard.writeText(gbpPost).then(() => { setGbpNote(null); setGbpNote("Copied"); })}
                      className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Copy text
                    </button>
                    {gbpPosted ? (
                      gbpPosted.url ? (
                        <a href={gbpPosted.url} target="_blank" rel="noreferrer" className="rounded-full border border-green-200 bg-green-50 px-3 py-1.5 font-semibold text-green-700 hover:bg-green-100">
                          On Google · View post
                        </a>
                      ) : (
                        <span className="rounded-full border border-green-200 bg-green-50 px-3 py-1.5 font-semibold text-green-700">On Google</span>
                      )
                    ) : (
                      <button
                        type="button"
                        disabled={gbpPosting || !current || !gbpPost.trim() || gbpPost.length > 1500 || !current?.live_url}
                        title={!current?.live_url ? "The article has to be live on the website first" : ""}
                        onClick={async () => {
                          if (!current) return;
                          setGbpPosting(true);
                          setGbpNote(null);
                          try {
                            const { data: session } = await supabaseClient.auth.getSession();
                            const res = await fetch(`/api/seo/articles/${current.id}/gbp-post`, {
                              method: "POST",
                              headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.session?.access_token ?? ""}` },
                              body: JSON.stringify({ summary: gbpPost }),
                            });
                            const body = (await res.json().catch(() => ({}))) as { gbp_posted_at?: string; gbp_post_url?: string | null; error?: string };
                            if (!res.ok || !body.gbp_posted_at) throw new Error(body.error ?? "Google didn't take the post.");
                            setGbpPosted({ at: body.gbp_posted_at, url: body.gbp_post_url ?? null });
                            setGbpNote("Posted. Google can take a few minutes to show it.");
                          } catch (failure) {
                            setGbpNote(failure instanceof Error ? failure.message : "Google didn't take the post.");
                          } finally {
                            setGbpPosting(false);
                          }
                        }}
                        className="rounded-full bg-brand-brown px-3 py-1.5 font-semibold text-white hover:opacity-90 disabled:opacity-50"
                      >
                        {gbpPosting ? "Posting…" : "Post to Google"}
                      </button>
                    )}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="min-w-0 break-all">
                      <span className="font-semibold text-slate-800">Button link: </span>
                      {current?.live_url || (site ? `${site.site_url}/insights/${siteSlug || "(from the title)"}` : "the article's link once it is live")}
                    </p>
                    {current?.live_url && (
                      <button
                        type="button"
                        onClick={() => void navigator.clipboard.writeText(current.live_url!).then(() => { setLinkCopied(true); setTimeout(() => setLinkCopied(false), 2000); })}
                        className="shrink-0 rounded-full border border-slate-300 bg-white px-3 py-1 font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        {linkCopied ? "Copied" : "Copy link"}
                      </button>
                    )}
                  </div>
                  <p className="mt-1">Post to Google puts it on the client&apos;s Google Business Profile (chosen in SEO &amp; GEO &gt; Settings) with the cover image and a Learn more button to the live article.</p>
                </div>
              </div>
            ) : activeTab === "publishing" ? (
              <div className="min-h-0 flex-1 overflow-y-auto p-5">
                <div className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className={label}>Publish date</label>
                      <input
                        type="date"
                        value={date}
                        onChange={(event) => setDate(event.target.value)}
                        className={field}
                      />
                    </div>
                    <div>
                      <label className={label}>Publish time</label>
                      <TimeField value={time} onChange={setTime} className={field} />
                    </div>
                  </div>
                  <div className="sm:max-w-md">
                    <p className={label}>Content type</p>
                    <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-300">
                      {CONTENT_TYPES.map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => {
                            setContentType(item.key);
                            if (!article) setPlatforms(defaultPlatforms(item.key));
                          }}
                          aria-pressed={contentType === item.key}
                          className={`h-10 text-sm font-medium ${contentType === item.key ? "bg-brand-olive text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className={label}>Platforms</p>
                    <div className="flex flex-wrap gap-1.5">
                      {ARTICLE_PLATFORMS.map((item) => {
                        const on = platforms.includes(item.key);
                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => togglePlatform(item.key)}
                            aria-pressed={on}
                            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                              on
                                ? "border-brand-olive bg-brand-olive-tint text-brand-brown"
                                : "border-slate-300 bg-white text-slate-600 hover:border-slate-400"
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <PublishNotice platforms={platforms} site={site?.site_url ?? null} date={date} />
                </div>
              </div>
            ) : null}

            {/* Footer */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-3">
              <div className="text-sm">
                {article &&
                  (confirmDelete ? (
                    <span className="flex items-center gap-3">
                      <span className="text-slate-700">
                        Delete this for good?
                      </span>
                      <button
                        type="button"
                        onClick={() => void remove()}
                        disabled={saving}
                        className="font-semibold text-rose-600 hover:underline"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="font-semibold text-slate-600 hover:underline"
                      >
                        Keep
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="font-medium text-slate-500 hover:text-rose-600"
                    >
                      Delete article
                    </button>
                  ))}
              </div>
              <div className="flex items-center gap-2">
                {error && (
                  <span className="text-sm text-rose-600">{error}</span>
                )}
                <button
                  type="button"
                  onClick={close}
                  className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50"
                >
                  {savedRow ? "Close" : "Cancel"}
                </button>
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={saving}
                  className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  {saving
                    ? "Saving..."
                    : current
                      ? "Save changes"
                      : "Add article"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {indexCheck && (
        <div
          className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/30 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="indexing-check-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Before it goes live
            </p>
            <h3
              id="indexing-check-title"
              className="mt-1 text-lg font-semibold text-slate-900"
            >
              Has the article been submitted to Google, Bing and Yandex for
              indexing?
            </h3>
            {indexCheck === "refused" ? (
              <>
                <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
                  Please submit it to Google, Bing and Yandex for indexing
                  before changing the status to Live.
                </p>
                <div className="mt-5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setIndexCheck(null)}
                    className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90"
                  >
                    OK
                  </button>
                </div>
              </>
            ) : (
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIndexCheck("refused")}
                  className="rounded-full border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50"
                >
                  No
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIndexingConfirmedAt(new Date().toISOString());
                    setStatus("live");
                    setIndexCheck(null);
                  }}
                  className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90"
                >
                  Yes
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}

/**
 * Says how each chosen platform gets published: the website automatically when the client's site is
 * connected to Cream; everything else by hand. Updates as platforms are switched on and off.
 */
function PublishNotice({ platforms, site, date }: { platforms: ArticlePlatform[]; site: string | null; date: string }) {
  const auto = platforms.includes("website") && Boolean(site);
  const manual = ARTICLE_PLATFORMS.filter((item) => platforms.includes(item.key) && !(item.key === "website" && auto)).map((item) =>
    item.key === "website" ? "Website (not connected to Cream)" : item.label,
  );
  const day = date ? new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "the publish date";
  const host = site ? site.replace(/^https?:\/\//, "").replace(/\/$/, "") : "";
  if (!platforms.length) return null;
  return (
    <div className="space-y-3">
      {auto && (
        <div className="rounded-2xl border border-brand-olive/30 bg-brand-olive-tint/40 p-4">
          <label className="flex items-start gap-3">
            <input type="checkbox" checked readOnly disabled className="mt-0.5 h-5 w-5 shrink-0 accent-brand-olive" aria-label="Publishes to the website automatically" />
            <span>
              <span className="block text-sm font-semibold text-slate-900">Publishes to the website automatically</span>
              <span className="mt-0.5 block text-sm text-slate-600">
                Once it&apos;s Scheduled, Cream sends it to {host}, and the website puts it live on {day} at 00:02 (Dubai). Cream marks it Live when it&apos;s up.
              </span>
            </span>
          </label>
        </div>
      )}
      {manual.length > 0 && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4">
          <p className="text-sm font-semibold text-rose-800">Post manually: {manual.join(", ")}</p>
          <p className="mt-0.5 text-sm text-rose-700">
            Cream doesn&apos;t publish to {manual.length === 1 ? "this platform" : "these platforms"}. Post it on {day}, using the text in {manual.length === 1 ? "its tab" : "each platform's tab"}.
          </p>
        </div>
      )}
    </div>
  );
}
