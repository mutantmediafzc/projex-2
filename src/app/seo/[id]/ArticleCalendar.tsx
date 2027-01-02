"use client";

import { languageName } from "@/lib/articleLanguages";
import ArticleKind from "@/components/seo/ArticleKind";
import { formatTime12 } from "@/lib/social/time";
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
  formatLongDate,
  monthKey,
  monthLabel,
  shiftMonth,
  statusMeta,
} from "@/lib/seoArticles";
import { tryCreamProxy } from "@/lib/playable";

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
      onError={(event) => fallBackToFullImage(event.currentTarget, url) || tryCreamProxy(event.currentTarget, url)}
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

const TARGET_KEYS = ["on_page", "linkedin", "gmb", "pr"] as const;
type TargetKey = (typeof TARGET_KEYS)[number];
/** One month's targets per type. */
type ArticleTargets = Partial<Record<TargetKey, number>>;
/** social_projects.article_targets: each month ("YYYY-MM") has its own targets. */
type TargetsByMonth = Record<string, ArticleTargets>;

function readTargetsByMonth(raw: unknown): TargetsByMonth {
  if (!raw || typeof raw !== "object") return {};
  const out: TargetsByMonth = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (/^\d{4}-\d{2}$/.test(key) && value && typeof value === "object") out[key] = value as ArticleTargets;
  }
  return out;
}

/** Articles & PR tab: one client's articles by month, as a calendar or a list. */
export default function ArticleCalendar({ client }: { client: ArticleClient }) {
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [statusFilter, setStatusFilter] = useState<ArticleStatus | "all">("all");
  const [types, setTypes] = useState<string[]>([]);
  const [platforms, setPlatforms] = useState<string[]>([]);
  const [editing, setEditing] = useState<Article | null>(null);
  const [creatingOn, setCreatingOn] = useState<string | null | undefined>(undefined);
  const [targetsByMonth, setTargetsByMonth] = useState<TargetsByMonth>({});
  const targets: ArticleTargets = targetsByMonth[month] ?? {};
  const [targetDraft, setTargetDraft] = useState<Record<TargetKey, string> | null>(null);
  const [savingTargets, setSavingTargets] = useState(false);

  useEffect(() => {
    let cancelled = false;
    supabaseClient
      .from("social_projects")
      .select("article_targets")
      .eq("id", client.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setTargetsByMonth(readTargetsByMonth(data?.article_targets));
      });
    return () => {
      cancelled = true;
    };
  }, [client.id]);

  /** Changing month closes an open targets draft, since a draft belongs to one month. */
  function goToMonth(next: string | ((current: string) => string)) {
    setTargetDraft(null);
    setMonth(next);
  }

  async function saveTargets() {
    if (!targetDraft) return;
    const next: ArticleTargets = {};
    for (const key of TARGET_KEYS) {
      const value = targetDraft[key].trim();
      if (value !== "" && Number.isFinite(Number(value)) && Number(value) >= 0) next[key] = Math.round(Number(value));
    }
    // Only this month changes; other months keep their own targets.
    const all: TargetsByMonth = { ...targetsByMonth };
    if (Object.keys(next).length) all[month] = next;
    else delete all[month];
    setSavingTargets(true);
    const { error: saveError } = await supabaseClient.from("social_projects").update({ article_targets: all }).eq("id", client.id);
    setSavingTargets(false);
    if (saveError) {
      setError(saveError.message);
      return;
    }
    setTargetsByMonth(all);
    setTargetDraft(null);
  }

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
  const typeOptions = CONTENT_TYPES.map((item) => ({ value: item.key, label: item.label, count: inMonth.filter((article) => article.content_type === item.key).length }));
  const platformOptions = ARTICLE_PLATFORMS.map((item) => ({ value: item.key, label: item.label, count: inMonth.filter((article) => (article.platforms ?? []).includes(item.key)).length }));
  const hasFilters = statusFilter !== "all" || types.length > 0 || platforms.length > 0;
  // Month summary: each piece counts once per place it goes out (an on-page article also posted to LinkedIn counts in both).
  const summary = (
    [
      // Anything ticked for Website counts as on-page, whatever its type (a PR published on the site counts too).
      { key: "on_page", label: "On-page articles", items: inMonth.filter((item) => (item.platforms ?? []).includes("website") || (item.content_type === "on_page" && (item.platforms ?? []).length === 0)) },
      { key: "linkedin", label: "LinkedIn articles", items: inMonth.filter((item) => (item.platforms ?? []).includes("linkedin")) },
      { key: "gmb", label: "GMB articles", items: inMonth.filter((item) => (item.platforms ?? []).includes("google_business_profile")) },
      { key: "pr", label: "PRs", items: inMonth.filter((item) => item.content_type === "press_release") },
    ] as { key: TargetKey; label: string; items: Article[] }[]
  ).map((row) => {
    const live = row.items.filter((item) => item.status === "live").length;
    // The client's monthly target when one is set, otherwise what is planned this month.
    const target = targets[row.key];
    const total = typeof target === "number" ? target : row.items.length;
    return { key: row.key, label: row.label, planned: row.items.length, hasTarget: typeof target === "number", total, live, percent: total ? Math.min(100, Math.round((live / total) * 100)) : null };
  });

  function upsert(saved: Article) {
    setArticles((items) => {
      const exists = items.some((item) => item.id === saved.id);
      const next = exists ? items.map((item) => (item.id === saved.id ? saved : item)) : [...items, saved];
      return next.sort((a, b) => (a.scheduled_date ?? "9999").localeCompare(b.scheduled_date ?? "9999"));
    });
    setEditing(null);
    setCreatingOn(undefined);
  }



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
.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => goToMonth((current) => shiftMonth(current, -1))}
            aria-label="Previous month"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
          >
            ←
          </button>
          <span className="min-w-[150px] text-center text-base font-semibold text-slate-900">{monthLabel(month)}</span>
          <button
            type="button"
            onClick={() => goToMonth((current) => shiftMonth(current, 1))}
            aria-label="Next month"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
          >
            →
          </button>
          <button
            type="button"
            onClick={() => goToMonth(monthKey(new Date()))}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Today
          </button>
        </div>
      </div>

      {/* How much of the month's target is live, per type */}
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Monthly targets</span>
          {targetDraft ? (
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setTargetDraft(null)} className="h-8 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
                Cancel
              </button>
              <button type="button" onClick={() => void saveTargets()} disabled={savingTargets} className="h-8 rounded-lg bg-brand-brown px-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
                {savingTargets ? "Saving..." : "Save targets"}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setTargetDraft(Object.fromEntries(TARGET_KEYS.map((key) => [key, typeof targets[key] === "number" ? String(targets[key]) : ""])) as Record<TargetKey, string>)}
              className="h-8 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Edit targets
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {summary.map((row) => (
            <div key={row.label} className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm text-slate-600">{row.label}</span>
                <span className="text-sm font-semibold text-slate-900">{row.percent === null ? "–" : `${row.percent}%`}</span>
              </div>
              {targetDraft ? (
                <label className="mt-2 flex items-center gap-2 text-sm text-slate-600">
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={targetDraft[row.key]}
                    onChange={(event) => setTargetDraft({ ...targetDraft, [row.key]: event.target.value })}
                    placeholder={String(row.planned)}
                    className="h-9 w-20 rounded-lg border border-slate-300 px-2 text-base font-semibold text-slate-900"
                  />
                  in {monthLabel(month).split(" ")[0]}
                </label>
              ) : (
                <p className="mt-1 text-2xl font-semibold text-slate-900">
                  {row.live}
                  <span className="text-base font-normal text-slate-500"> of {row.total} live</span>
                </p>
              )}
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#F1F0EC]">
                <div className={`h-full rounded-full ${row.percent !== null && row.percent >= 100 ? "bg-green-500" : "bg-amber-400"}`} style={{ width: `${row.percent ?? 0}%` }} />
              </div>
              {!targetDraft && row.hasTarget && row.planned !== row.total && (
                <p className="mt-1.5 text-xs text-slate-500">{row.planned} planned</p>
              )}
            </div>
          ))}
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
              className={`inline-flex items-center gap-2 rounded-full border bg-white py-1 pl-3 pr-1.5 text-left transition-colors ${
                active ? "border-brand-olive ring-1 ring-inset ring-brand-olive" : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <span className="flex items-center gap-1.5 whitespace-nowrap text-[13px] text-slate-700">
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${item.dot}`} />
                {item.label}
              </span>
              <span className={`min-w-[1.375rem] rounded-full px-1.5 text-center text-[11px] font-semibold leading-[1.375rem] ring-1 ring-inset ${item.chip}`}>{count}</span>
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
  // The languages the article is written in so far.
  const written = [
    article.title || article.content ? "en" : null,
    article.title_ar || article.content_ar ? "ar" : null,
    ...Object.entries(article.translations ?? {}).filter(([, t]) => t?.title || t?.content).map(([code]) => code),
  ].filter((code): code is string => Boolean(code));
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
          <ArticleKind contentType={article.content_type} platforms={article.platforms} />
        </div>
        <p className="truncate text-sm font-semibold text-slate-900">{article.title || "Untitled"}</p>
        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
          <span>
            {formatLongDate(article.scheduled_date)}
            {article.scheduled_time ? `, ${formatTime12(article.scheduled_time)}` : ""}
          </span>
          {writer && <span>Author: {writer}</span>}
          {faqCount > 0 && <span>{faqCount === 1 ? "1 FAQ" : `${faqCount} FAQs`}</span>}
          {written.length > 0 && <span>{written.length === 1 ? `${languageName(written[0])} only` : written.map(languageName).join(", ").replace(/, ([^,]*)$/, " and $1")}</span>}
        </p>
      </div>
    </button>
  );
}
