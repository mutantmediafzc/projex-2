"use client";

import { useEffect, useMemo, useState } from "react";
import { formatTime12 } from "@/lib/social/time";
import { assetPreviewSrc, downloadUrl, fallBackToFullImage } from "@/lib/dropbox";
import { articleKind, dayKey, monthCells, monthLabel, type Faq } from "@/lib/seoArticles";
import { channelLabel } from "@/lib/emailCampaigns";

export type SharedArticle = {
  id: string;
  scheduled_date: string | null;
  scheduled_time: string | null;
  title: string | null;
  title_ar: string | null;
  content: string | null;
  content_ar: string | null;
  faqs: Faq[] | null;
  faqs_ar: Faq[] | null;
  image_url: string | null;
  content_type: "on_page" | "press_release" | "email" | "whatsapp";
  platforms: ("website" | "linkedin" | "press_distribution" | "google_business_profile")[];
  status: string;
};

export type ArticleFeedback = { id: string; blog_id: string; action: "approved" | "changes_requested"; client_name: string; comment: string | null; created_at: string };

export type SharedArticlesData = { articles: SharedArticle[]; feedback: ArticleFeedback[] };

/** "On-page · Website" for articles, "Email" or "WhatsApp" for campaigns. */
function kindLabel(article: SharedArticle) {
  const type = article.content_type;
  if (type === "email" || type === "whatsapp") return channelLabel(type);
  return articleKind({ content_type: type, platforms: article.platforms }, false);
}

/** What the client sees instead of the team's internal stages. */
function clientStatus(status: string) {
  if (status === "live") return { label: "Live", tone: "bg-green-100 text-green-800", dot: "bg-green-600" };
  if (status === "scheduled") return { label: "Scheduled", tone: "bg-blue-100 text-blue-800", dot: "bg-blue-600" };
  if (status === "client_approval") return { label: "Ready for your review", tone: "bg-amber-100 text-amber-800", dot: "bg-amber-500" };
  return { label: "In progress", tone: "bg-slate-100 text-slate-700", dot: "bg-slate-400" };
}

/** Keeps formatting from the editor and drops anything that could run code. */
function safeHtml(html: string) {
  if (typeof window === "undefined") return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, style, iframe, object, embed, form, link, meta").forEach((node) => node.remove());
  doc.querySelectorAll("*").forEach((node) => {
    for (const attribute of [...node.attributes]) {
      const name = attribute.name.toLowerCase();
      if (name.startsWith("on") || ((name === "href" || name === "src") && /^\s*javascript:/i.test(attribute.value))) node.removeAttribute(attribute.name);
    }
    if (node.tagName === "A") {
      node.setAttribute("target", "_blank");
      node.setAttribute("rel", "noreferrer");
    }
  });
  return doc.body.innerHTML;
}

export default function SharedArticles({
  token,
  month,
  view,
  loading,
  data,
  onFeedback,
  noun = "article",
  initialOpenId = null,
}: {
  noun?: "article" | "campaign";
  token: string;
  month: string;
  view: "calendar" | "list";
  loading: boolean;
  data: SharedArticlesData | null;
  onFeedback: (item: ArticleFeedback) => void;
  /** Opens this article or campaign on arrival (a link from the client portal's notifications). */
  initialOpenId?: string | null;
}) {
  const [openId, setOpenId] = useState<string | null>(initialOpenId);
  const articles = useMemo(() => data?.articles ?? [], [data]);
  const latest = useMemo(() => {
    const map = new Map<string, ArticleFeedback>();
    for (const item of data?.feedback ?? []) if (!map.has(item.blog_id)) map.set(item.blog_id, item);
    return map;
  }, [data]);
  const byDay = useMemo(() => {
    const map = new Map<string, SharedArticle[]>();
    for (const article of articles) {
      if (!article.scheduled_date) continue;
      const key = article.scheduled_date.slice(0, 10);
      map.set(key, [...(map.get(key) ?? []), article]);
    }
    return map;
  }, [articles]);
  const waiting = articles.filter((article) => article.status === "client_approval" && !latest.has(article.id)).length;
  const open = articles.find((article) => article.id === openId) ?? null;
  const now = new Date();
  const today = dayKey(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`, now.getDate());
  const cells = monthCells(month);
  while (cells.length % 7) cells.push(null);

  return (
    <>
      {loading ? (
        <span className="block h-4 w-72 max-w-full animate-pulse rounded bg-slate-200/70" />
      ) : (
        <p className="text-sm text-slate-600">
          {`${articles.length} ${articles.length === 1 ? noun : `${noun}s`} in ${monthLabel(month)}.`}
          {waiting > 0 && <strong className="text-amber-800"> {waiting} ready for your review.</strong>} Open {noun === "article" ? "an article" : "a campaign"} to read it in full and approve it or ask for changes.
        </p>
      )}

      {loading && view !== "calendar" ? (
        // Same pulsing placeholders as the reports while the month loads.
        <div className="grid animate-pulse grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="aspect-[16/9] bg-slate-100" />
              <div className="space-y-2 p-4">
                <div className="h-3 w-1/3 rounded bg-slate-100" />
                <div className="h-4 w-11/12 rounded bg-slate-100" />
                <div className="h-4 w-2/3 rounded bg-slate-100" />
              </div>
            </div>
          ))}
        </div>
      ) : view === "calendar" ? (
        <div className="overflow-x-auto">
          <div className="min-w-[760px] overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="grid grid-cols-7 border-b border-slate-200">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                <div key={day} className="px-2 py-3 text-center text-xs font-semibold uppercase tracking-wide text-slate-900">
                  {day}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {cells.map((day, index) => {
                const key = day ? dayKey(month, day) : "";
                const items = day ? byDay.get(key) ?? [] : [];
                return (
                  <div key={index} className={`min-h-[130px] border-b border-r border-slate-100 p-2 ${day ? "bg-white" : "bg-slate-50/50"}`}>
                    {day && (
                      <>
                        <span className={`mb-1.5 inline-flex text-sm font-medium ${key === today ? "h-7 w-7 items-center justify-center rounded-full bg-brand-olive text-white" : "text-slate-700"}`}>{day}</span>
                        {loading ? (
                          (day + index) % 3 === 0 && <div className="h-[72px] animate-pulse rounded-lg bg-slate-100" />
                        ) : (
                          <div className="space-y-1">
                            {items.map((article) => (
                              <ArticleCard key={article.id} article={article} feedback={latest.get(article.id)} onOpen={() => setOpenId(article.id)} compact />
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : articles.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {articles.map((article) => (
            <ArticleCard key={article.id} article={article} feedback={latest.get(article.id)} onOpen={() => setOpenId(article.id)} />
          ))}
        </div>
      ) : (
        !loading && (
          <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Nothing planned for {monthLabel(month)}. Use the arrows to see other months.
          </p>
        )
      )}

      {open && (
        <ArticlePanel
          token={token}
          article={open}
          history={(data?.feedback ?? []).filter((item) => item.blog_id === open.id)}
          onClose={() => setOpenId(null)}
          onSaved={onFeedback}
          noun={noun}
        />
      )}
    </>
  );
}

function ArticleCard({ article, feedback, onOpen, compact = false }: { article: SharedArticle; feedback?: ArticleFeedback; onOpen: () => void; compact?: boolean }) {
  const status = clientStatus(article.status);
  const thumb = article.image_url ? assetPreviewSrc(article.image_url, compact ? 256 : 640) : null;
  return (
    <button type="button" onClick={onOpen} className="block w-full overflow-hidden rounded-lg border border-slate-200 bg-white text-left transition-shadow hover:shadow-md">
      <div className={`flex items-center justify-center overflow-hidden bg-slate-100 ${compact ? "h-12" : "aspect-video"}`}>
        {thumb ? (
          <img src={thumb} alt="" loading="lazy" onError={(event) => fallBackToFullImage(event.currentTarget, article.image_url)} className="h-full w-full object-cover" />
        ) : (
          <span className="text-[10px] font-medium text-slate-400">Article</span>
        )}
      </div>
      <div className={compact ? "px-1.5 py-1" : "space-y-1 p-3"}>
        {!compact && article.scheduled_date && (
          <p className="text-xs text-slate-500">
            {new Date(`${article.scheduled_date.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} · {kindLabel(article)}
          </p>
        )}
        <div className="flex items-start gap-1.5">
          <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${feedback ? (feedback.action === "approved" ? "bg-green-600" : "bg-rose-500") : status.dot}`} />
          <span className={`font-medium text-slate-900 ${compact ? "line-clamp-2 text-[10px] leading-snug" : "line-clamp-2 text-sm"}`}>{article.title || "Untitled"}</span>
        </div>
        {!compact && (
          <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${feedback ? (feedback.action === "approved" ? "bg-green-100 text-green-800" : "bg-rose-100 text-rose-700") : status.tone}`}>
            {feedback ? (feedback.action === "approved" ? "You approved this" : "Changes requested") : status.label}
          </span>
        )}
      </div>
    </button>
  );
}

function ArticlePanel({
  token,
  article,
  history,
  onClose,
  onSaved,
  noun,
}: {
  token: string;
  article: SharedArticle;
  history: ArticleFeedback[];
  onClose: () => void;
  onSaved: (item: ArticleFeedback) => void;
  noun: "article" | "campaign";
}) {
  const hasArabic = Boolean(article.title_ar || article.content_ar || article.faqs_ar?.length);
  const [lang, setLang] = useState<"en" | "ar">("en");
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem(`cream_share_name_${token}`) ?? "";
    } catch {
      return "";
    }
  });
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const status = clientStatus(article.status);
  const ar = lang === "ar";
  const title = ar ? article.title_ar : article.title;
  const html = ar ? article.content_ar : article.content;
  const faqs = (ar ? article.faqs_ar : article.faqs) ?? [];
  const content = useMemo(() => (html ? safeHtml(html) : ""), [html]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function send(action: "approved" | "changes_requested") {
    setError(null);
    setBusy(true);
    try {
      localStorage.setItem(`cream_share_name_${token}`, name.trim());
    } catch {
      /* private browsing */
    }
    const response = await fetch(`/api/share/calendar/${encodeURIComponent(token)}/feedback`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ [noun === "campaign" ? "campaignId" : "blogId"]: article.id, action, name, comment }),
    });
    const body = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) {
      setError(body.error ?? "Could not send. Try again.");
      return;
    }
    onSaved(body.feedback as ArticleFeedback);
    setComment("");
    setSaved(action === "approved" ? "Approved. Thank you." : `Sent. The team will update this ${noun}.`);
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <aside className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold text-slate-900">{article.title || "Untitled"}</h2>
            <p className="text-xs text-slate-500">
              {article.scheduled_date && new Date(`${article.scheduled_date.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
              {article.scheduled_time ? `, ${formatTime12(article.scheduled_time)}` : ""} · {kindLabel(article)}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-xl leading-none text-slate-500 hover:bg-slate-100">
            ×
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {article.image_url && (
            <div>
              <img src={assetPreviewSrc(article.image_url, 640)} alt="" onError={(event) => fallBackToFullImage(event.currentTarget, article.image_url)} className="w-full rounded-xl border border-slate-200 object-cover" />
              <a href={downloadUrl(article.image_url)} className="mt-2 inline-block text-sm font-semibold text-brand-olive hover:underline">
                Download image
              </a>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${status.tone}`}>{status.label}</span>
            {hasArabic && (
              <div className="ml-auto flex overflow-hidden rounded-lg border border-slate-300">
                {(["en", "ar"] as const).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setLang(key)}
                    className={`px-3 py-1 text-xs font-medium ${lang === key ? "bg-brand-olive text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                  >
                    {key === "en" ? "English" : "العربية"}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div dir={ar ? "rtl" : "ltr"} className="space-y-4">
            {title && <h3 className="text-xl font-semibold leading-snug text-slate-900">{title}</h3>}
            {content ? (
              <div
                className="space-y-3 text-sm leading-relaxed text-slate-800 [&_a]:text-brand-olive [&_a]:underline [&_blockquote]:border-l-4 [&_blockquote]:border-slate-200 [&_blockquote]:pl-3 [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-slate-900 [&_h3]:mt-3 [&_h3]:font-semibold [&_h3]:text-slate-900 [&_ol]:list-decimal [&_ol]:ps-5 [&_ul]:list-disc [&_ul]:ps-5"
                dangerouslySetInnerHTML={{ __html: content }}
              />
            ) : (
              <p className="rounded-xl border border-slate-200 bg-slate-50 py-10 text-center text-sm text-slate-500">The content is still being written.</p>
            )}
            {faqs.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-900">{ar ? "الأسئلة الشائعة" : "FAQs"}</p>
                <dl className="space-y-3">
                  {faqs.map((faq, index) => (
                    <div key={index} className="rounded-xl border border-slate-200 p-3">
                      <dt className="text-sm font-semibold text-slate-900">{faq.question}</dt>
                      <dd className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{faq.answer}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </div>

          {history.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-900">Replies</p>
              <ul className="space-y-2">
                {history.map((item) => (
                  <li key={item.id} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                    <span className="font-medium text-slate-900">{item.client_name}</span>{" "}
                    <span className={item.action === "approved" ? "text-green-700" : "text-rose-700"}>{item.action === "approved" ? "approved" : "asked for changes"}</span>
                    <span className="text-xs text-slate-400"> · {new Date(item.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                    {item.comment && <p className="mt-1 text-slate-700">{item.comment}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {article.status !== "live" && (
          <div className="space-y-3 border-t border-slate-200 px-5 py-4">
            <div className="grid gap-2 sm:grid-cols-2">
              <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" className="h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
              <input value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Comment (needed for changes)" className="h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
            </div>
            {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
            {saved && <p className="rounded-lg bg-green-50 px-3 py-2 text-xs text-green-800">{saved}</p>}
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => void send("changes_requested")} className="flex-1 rounded-full border border-slate-300 bg-white py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">
                Request changes
              </button>
              <button type="button" disabled={busy} onClick={() => void send("approved")} className="flex-1 rounded-full bg-brand-brown py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
                {busy ? "Sending..." : "Approve"}
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
