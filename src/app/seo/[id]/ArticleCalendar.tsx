"use client";

import { useEffect, useMemo, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import FilterPopover from "@/components/FilterPopover";
import OverdueBadge, { OVERDUE_CARD, isOverdue } from "@/components/OverdueBadge";
import ArticleModal, { type ArticleClient } from "@/components/seo/ArticleModal";
import { assetPreviewSrc, fallBackToFullImage } from "@/lib/dropbox";
import {
  ARTICLE_FIELDS,
  ARTICLE_PLATFORMS,
  ARTICLE_STATUSES,
  CONTENT_TYPES,
  type Article,
  type ArticleStatus,
  dayKey,
  formatLongDate,
  monthCells,
  monthKey,
  monthLabel,
  shiftMonth,
  articleKind,
  statusMeta,
} from "@/lib/seoArticles";

export function ArticleThumb({ url, className = "" }: { url: string | null; className?: string }) {
  if (!url) {
    return (
      <div className={`flex items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-400 ${className}`}>
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6M8 13h8M8 17h5" />
        </svg>
      </div>
    );
  }
  return (
    <img
      src={assetPreviewSrc(url, 384)}
      alt=""
      loading="lazy"
      draggable={false}
      className={`object-cover ${className}`}
      onError={(event) => fallBackToFullImage(event.currentTarget, url)}
    />
  );
}

export function StatusChip({ status }: { status: string }) {
  const meta = statusMeta(status);
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${meta.chip}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}

/** Articles & PR tab: one client's articles by month, as a calendar or a list. */
export default function ArticleCalendar({ client }: { client: ArticleClient }) {
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [view, setView] = useState<"calendar" | "list">("calendar");
  const [statusFilter, setStatusFilter] = useState<ArticleStatus | "all">("all");
  const [types, setTypes] = useState<string[]>([]);
  const [platforms, setPlatforms] = useState<string[]>([]);
  const [editing, setEditing] = useState<Article | null>(null);
  const [creatingOn, setCreatingOn] = useState<string | null | undefined>(undefined);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [dragged, setDragged] = useState<Article | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    supabaseClient
      .from("website_blogs")
      .select(ARTICLE_FIELDS)
      .eq("project_id", client.id)
      .order("scheduled_date", { ascending: true })
      .then(({ data, error: loadError }) => {
        if (cancelled) return;
        if (loadError) setError(loadError.message);
        else {
          setArticles((data ?? []) as Article[]);
          // ?open=<id> (from a notification) opens that item straight away.
          const openId = new URLSearchParams(window.location.search).get("open");
          const target = openId ? ((data ?? []) as Article[]).find((row) => row.id === openId) : null;
          if (target) setEditing(target);
        }
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [client.id]);

  const inMonth = useMemo(
    () =>
      articles
        .filter((item) => item.scheduled_date?.startsWith(month))
        .sort((a, b) => `${a.scheduled_date}${a.scheduled_time ?? ""}`.localeCompare(`${b.scheduled_date}${b.scheduled_time ?? ""}`)),
    [articles, month],
  );
  const unscheduled = useMemo(() => articles.filter((item) => !item.scheduled_date), [articles]);
  const filtered = useMemo(
    () =>
      inMonth.filter(
        (item) =>
          (statusFilter === "all" || item.status === statusFilter) &&
          (types.length === 0 || types.includes(item.content_type)) &&
          (platforms.length === 0 || (item.platforms ?? []).some((platform) => platforms.includes(platform))),
      ),
    [inMonth, statusFilter, types, platforms],
  );
  const byDay = useMemo(() => {
    const map = new Map<string, Article[]>();
    filtered.forEach((item) => {
      const key = item.scheduled_date!.slice(0, 10);
      map.set(key, [...(map.get(key) ?? []), item]);
    });
    return map;
  }, [filtered]);

  const typeOptions = CONTENT_TYPES.map((item) => ({ value: item.key, label: item.label, count: inMonth.filter((article) => article.content_type === item.key).length }));
  const platformOptions = ARTICLE_PLATFORMS.map((item) => ({ value: item.key, label: item.label, count: inMonth.filter((article) => (article.platforms ?? []).includes(item.key)).length }));
  const hasFilters = statusFilter !== "all" || types.length > 0 || platforms.length > 0;
  const today = new Date().toISOString().slice(0, 10);

  function upsert(saved: Article) {
    setArticles((items) => {
      const exists = items.some((item) => item.id === saved.id);
      const next = exists ? items.map((item) => (item.id === saved.id ? saved : item)) : [...items, saved];
      return next.sort((a, b) => (a.scheduled_date ?? "9999").localeCompare(b.scheduled_date ?? "9999"));
    });
    setEditing(null);
    setCreatingOn(undefined);
  }

  async function moveTo(article: Article, day: string) {
    if (article.scheduled_date?.slice(0, 10) === day) return;
    const previous = articles;
    setArticles((items) => items.map((item) => (item.id === article.id ? { ...item, scheduled_date: day } : item)));
    const { error: moveError } = await supabaseClient.from("website_blogs").update({ scheduled_date: day, updated_at: new Date().toISOString() }).eq("id", article.id);
    if (moveError) {
      setArticles(previous);
      setError(moveError.message);
    }
  }

  const viewButton = (mode: "calendar" | "list", label: string) => (
    <button
      type="button"
      onClick={() => setView(mode)}
      className={`px-3 py-1.5 text-sm font-medium ${view === mode ? "bg-brand-olive text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Articles &amp; PR</h2>
          <p className="text-sm text-slate-500">
            {monthLabel(month)}:{" "}
            <strong className="text-slate-800">
              {inMonth.length} {inMonth.length === 1 ? "article" : "articles"}
            </strong>
              {view === "calendar" ? ". Drag one to another day to reschedule it." : "."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMonth((current) => shiftMonth(current, -1))}
            aria-label="Previous month"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
          >
            ←
          </button>
          <span className="min-w-[150px] text-center text-base font-semibold text-slate-900">{monthLabel(month)}</span>
          <button
            type="button"
            onClick={() => setMonth((current) => shiftMonth(current, 1))}
            aria-label="Next month"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
          >
            →
          </button>
          <button
            type="button"
            onClick={() => setMonth(monthKey(new Date()))}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Today
          </button>
          <div className="ml-1 flex overflow-hidden rounded-lg border border-slate-300">
            {viewButton("calendar", "Calendar")}
            {viewButton("list", "List")}
          </div>
        </div>
      </div>

      {/* Status cards for the month; clicking one filters */}
      <div className="flex flex-wrap gap-2">
        {ARTICLE_STATUSES.map((item) => {
          const count = inMonth.filter((article) => article.status === item.key).length;
          const active = statusFilter === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setStatusFilter(active ? "all" : item.key)}
              title={item.hint}
              className={`inline-flex items-center gap-3 rounded-2xl border bg-white px-3.5 py-2.5 text-left transition-colors ${
                active ? "border-brand-olive ring-1 ring-inset ring-brand-olive" : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <span className="flex items-center gap-2 whitespace-nowrap text-sm text-slate-700">
                <span className={`h-2 w-2 shrink-0 rounded-full ${item.dot}`} />
                {item.label}
              </span>
              <span className={`rounded-full px-2 py-0.5 text-sm font-semibold ring-1 ring-inset ${item.chip}`}>{count}</span>
            </button>
          );
        })}
      </div>

      {/* Filters and actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <FilterPopover label="All content types" noun="content type" options={typeOptions} selected={types} onChange={setTypes} />
          <FilterPopover label="All platforms" noun="platform" options={platformOptions} selected={platforms} onChange={setPlatforms} />
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setTypes([]);
                setPlatforms([]);
                setStatusFilter("all");
              }}
              className="text-sm font-semibold text-brand-olive hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCreatingOn(null)}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-brown px-4 text-sm font-semibold text-white hover:opacity-90"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
          New article
        </button>
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand-olive border-t-transparent" />
        </div>
      ) : view === "calendar" ? (
        <div className="overflow-x-auto">
          <div className="min-w-[800px] overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="grid grid-cols-7 border-b border-slate-200">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                <div key={day} className="px-2 py-3 text-center text-xs font-semibold uppercase tracking-wide text-slate-900">
                  {day}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {monthCells(month).map((day, index) => {
                const key = day ? dayKey(month, day) : "";
                const items = day ? byDay.get(key) ?? [] : [];
                const open = expanded.has(key);
                return (
                  <div
                    key={index}
                    className={`group/day min-h-[140px] border-b border-r border-slate-100 p-2 ${day ? "bg-white" : "bg-slate-50/50"} ${
                      day && dragOver === key ? "bg-brand-cream ring-2 ring-inset ring-brand-olive" : ""
                    }`}
                    onDragOver={(event) => {
                      event.preventDefault();
                      if (day) setDragOver(key);
                    }}
                    onDragLeave={() => setDragOver(null)}
                    onDrop={() => {
                      if (day && dragged) void moveTo(dragged, key);
                      setDragged(null);
                      setDragOver(null);
                    }}
                  >
                    {day && (
                      <>
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className={`text-sm font-medium ${key === today ? "flex h-7 w-7 items-center justify-center rounded-full bg-brand-olive text-white" : "text-slate-700"}`}>
                            {day}
                          </span>
                          <button
                            type="button"
                            onClick={() => setCreatingOn(key)}
                            aria-label={`Add on ${day} ${monthLabel(month)}`}
                            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 opacity-0 hover:bg-slate-100 hover:text-brand-olive focus:opacity-100 group-hover/day:opacity-100"
                          >
                            +
                          </button>
                        </div>
                        <div className="space-y-1">
                          {(open ? items : items.slice(0, 3)).map((article) => {
                            const meta = statusMeta(article.status);
                            const overdue = isOverdue(article.scheduled_date, article.status === "live");
                            return (
                              <button
                                key={article.id}
                                type="button"
                                draggable
                                onDragStart={() => setDragged(article)}
                                onDragEnd={() => {
                                  setDragged(null);
                                  setDragOver(null);
                                }}
                                onClick={() => setEditing(article)}
                                title={`${article.title || "Untitled"} · ${articleKind(article, false)} · ${meta.label}`}
                                className={`block w-full overflow-hidden rounded-lg border text-left transition-all hover:shadow-md ${overdue ? OVERDUE_CARD : "border-slate-200 bg-white"} ${dragged?.id === article.id ? "opacity-50" : ""}`}
                                style={{ borderLeftWidth: 3, borderLeftColor: client.brand_color || "#66683F" }}
                              >
                                <ArticleThumb url={article.image_url} className="h-12 w-full" />
                                <div className="px-1.5 py-1">
                                  <div className="mb-0.5 flex items-center gap-1">
                                    <span className="flex-1 truncate text-[9px] font-medium text-slate-600">
                                      {article.scheduled_time ? `${article.scheduled_time.slice(0, 5)} · ` : ""}
                                      {articleKind(article)}
                                    </span>
                                    {overdue && <OverdueBadge />}
                                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dot}`} title={meta.label} />
                                  </div>
                                  <p className="line-clamp-2 text-[10px] font-medium leading-snug text-slate-900">{article.title || "Untitled"}</p>
                                </div>
                              </button>
                            );
                          })}
                          {items.length > 3 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpanded((current) => {
                                  const next = new Set(current);
                                  if (next.has(key)) next.delete(key);
                                  else next.add(key);
                                  return next;
                                })
                              }
                              className="pl-1 text-[11px] font-semibold text-brand-olive hover:underline"
                            >
                              {open ? "Show less" : `+${items.length - 3} more`}
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Nothing {hasFilters ? "matches these filters" : "planned"} for {monthLabel(month)}.
            </div>
          ) : (
            filtered.map((article) => <ArticleRow key={article.id} article={article} writer={article.author ?? undefined} onOpen={() => setEditing(article)} />)
          )}
        </div>
      )}

      {!loading && unscheduled.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-900">
            No date yet <span className="font-normal normal-case tracking-normal text-slate-500">{unscheduled.length}</span>
          </p>
          {unscheduled.map((article) => (
            <ArticleRow key={article.id} article={article} writer={article.author ?? undefined} onOpen={() => setEditing(article)} />
          ))}
        </div>
      )}

      {(editing || creatingOn !== undefined) && (
        <ArticleModal
          client={client}
          article={editing}
          defaultDate={creatingOn}
          onClose={() => {
            setEditing(null);
            setCreatingOn(undefined);
          }}
          onSaved={upsert}
          onDeleted={(id) => {
            setArticles((items) => items.filter((item) => item.id !== id));
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function ArticleRow({ article, writer, onOpen }: { article: Article; writer?: string; onOpen: () => void }) {
  const faqCount = (article.faqs ?? []).length;
  const hasArabic = Boolean(article.title_ar || article.content_ar);
  const overdue = isOverdue(article.scheduled_date, article.status === "live");
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`flex w-full overflow-hidden rounded-2xl border text-left transition-shadow hover:shadow-lg ${overdue ? OVERDUE_CARD : "border-slate-200 bg-white"}`}
    >
      <ArticleThumb url={article.image_url} className="h-24 w-36 shrink-0" />
      <div className="min-w-0 flex-1 p-4">
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          {overdue && <OverdueBadge size="md" />}
          <StatusChip status={article.status} />
          <span className="text-xs font-medium text-slate-500">{articleKind(article, false)}</span>
        </div>
        <p className="truncate text-sm font-semibold text-slate-900">{article.title || "Untitled"}</p>
        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
          <span>
            {formatLongDate(article.scheduled_date)}
            {article.scheduled_time ? `, ${article.scheduled_time.slice(0, 5)}` : ""}
          </span>
          {writer && <span>Author: {writer}</span>}
          {faqCount > 0 && <span>{faqCount === 1 ? "1 FAQ" : `${faqCount} FAQs`}</span>}
          <span>{hasArabic ? "English and Arabic" : "English only"}</span>
        </p>
      </div>
    </button>
  );
}
