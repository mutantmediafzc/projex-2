"use client";

import ArticleKind from "@/components/seo/ArticleKind";
import { formatTime12 } from "@/lib/social/time";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import FilterPopover from "@/components/FilterPopover";
import OverdueBadge, { OVERDUE_CARD, isOverdue } from "@/components/OverdueBadge";
import ArticleModal, { type ArticleClient } from "@/components/seo/ArticleModal";
import { ArticleThumb, StatusChip } from "@/app/seo/[id]/ArticleCalendar";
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
  monthRange,
  shiftMonth,
  statusMeta,
} from "@/lib/seoArticles";

type Client = ArticleClient & { status: string | null };

const TEAM_FIELDS = [
  "project_manager_ids",
  "account_manager_ids",
  "creative_team_lead_ids",
  "creative_ids",
  "videographer_ids",
  "social_media_specialist_ids",
  "performance_marketer_ids",
  "email_whatsapp_specialist_ids",
  "website_blogs_specialist_ids",
  "content_creator_ids",
  "production_traffic_coordinator_ids",
];

/** Every SEO & GEO client's articles on one calendar. */
export default function SeoAllClientsCalendar() {
  const { role, userId, loading: roleLoading } = useUserRole();
  const seesAll = role === "admin" || role === "hr";
  const [clients, setClients] = useState<Client[]>([]);
  const [clientsLoaded, setClientsLoaded] = useState(false);
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [view, setView] = useState<"calendar" | "list">("calendar");
  const [statusFilter, setStatusFilter] = useState<ArticleStatus | "all">("all");
  const [clientIds, setClientIds] = useState<string[]>([]);
  const [types, setTypes] = useState<string[]>([]);
  const [platforms, setPlatforms] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Article | null>(null);

  useEffect(() => {
    if (roleLoading) return;
    let cancelled = false;
    supabaseClient
      .from("social_projects")
      .select(`id, name, calendar_name, brand_color, logo_url, status, company:companies(name, logo_url), ${TEAM_FIELDS.join(", ")}`)
      .eq("service", "seo")
      .in("status", ["active", "paused"])
      .order("name")
      .then(({ data, error: loadError }) => {
        if (cancelled) return;
        if (loadError) {
          setError(loadError.message);
          setLoading(false);
          return;
        }
        const rows = (data ?? []) as unknown as Record<string, unknown>[];
        const visible = rows.filter((row) => seesAll || (userId && TEAM_FIELDS.some((field) => (row[field] as string[] | null)?.includes(userId))));
        setClientsLoaded(true);
        setClients(
          visible.map((row) => {
            const company = (Array.isArray(row.company) ? row.company[0] : row.company) as { name: string | null; logo_url: string | null } | null;
            return {
              id: row.id as string,
              // Calendar name if set, else the company name, else the list's own name.
              name: (row.calendar_name as string | null)?.trim() || company?.name || (row.name as string),
              brand_color: row.brand_color as string | null,
              logo_url: company?.logo_url || (row.logo_url as string | null),
              status: row.status as string | null,
            };
          }),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [roleLoading, seesAll, userId]);

  useEffect(() => {
    if (roleLoading || !clientsLoaded) return;
    let cancelled = false;
    if (!clients.length) {
      Promise.resolve().then(() => {
        if (!cancelled) setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }
    const { start, end } = monthRange(month);
    supabaseClient
      .from("website_blogs")
      .select(ARTICLE_FIELDS)
      .in(
        "project_id",
        clients.map((client) => client.id),
      )
      .gte("scheduled_date", start)
      .lte("scheduled_date", end)
      .order("scheduled_date", { ascending: true })
      .then(({ data, error: loadError }) => {
        if (cancelled) return;
        if (loadError) setError(loadError.message);
        else setArticles((data ?? []) as unknown as Article[]);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [clients, clientsLoaded, month, roleLoading]);

  const clientById = useMemo(() => new Map(clients.map((client) => [client.id, client])), [clients]);
  const scoped = useMemo(
    () =>
      articles.filter(
        (item) =>
          (clientIds.length === 0 || clientIds.includes(item.project_id)) &&
          (types.length === 0 || types.includes(item.content_type)) &&
          (platforms.length === 0 || (item.platforms ?? []).some((platform) => platforms.includes(platform))),
      ),
    [articles, clientIds, types, platforms],
  );
  const filtered = useMemo(
    () =>
      scoped
        .filter((item) => statusFilter === "all" || item.status === statusFilter)
        .sort((a, b) => `${a.scheduled_date}${a.scheduled_time ?? ""}`.localeCompare(`${b.scheduled_date}${b.scheduled_time ?? ""}`)),
    [scoped, statusFilter],
  );
  const byDay = useMemo(() => {
    const map = new Map<string, Article[]>();
    filtered.forEach((item) => {
      const key = item.scheduled_date!.slice(0, 10);
      map.set(key, [...(map.get(key) ?? []), item]);
    });
    return map;
  }, [filtered]);

  const clientOptions = clients.map((client) => ({ value: client.id, label: client.name, count: articles.filter((item) => item.project_id === client.id).length }));
  const typeOptions = CONTENT_TYPES.map((item) => ({ value: item.key, label: item.label, count: articles.filter((article) => article.content_type === item.key).length }));
  const platformOptions = ARTICLE_PLATFORMS.map((item) => ({ value: item.key, label: item.label, count: articles.filter((article) => (article.platforms ?? []).includes(item.key)).length }));
  const hasFilters = statusFilter !== "all" || clientIds.length > 0 || types.length > 0 || platforms.length > 0;
  const today = monthKey(new Date()) === month ? dayKey(month, new Date().getDate()) : "";
  const editingClient = editing ? clientById.get(editing.project_id) : null;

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
      <div className="flex items-center gap-2 text-sm">
        <Link href="/seo" className="text-slate-500 hover:text-brand-olive">
          SEO &amp; GEO
        </Link>
        <span className="text-slate-300">/</span>
        <span className="text-slate-900">All clients calendar</span>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">All clients calendar</h1>
          <p className="text-sm text-slate-500">
            {monthLabel(month)}:{" "}
            <strong className="text-slate-800">
              {scoped.length} {scoped.length === 1 ? "article" : "articles"}
            </strong>{" "}
            across {clientIds.length || clients.length} {(clientIds.length || clients.length) === 1 ? "client" : "clients"}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setMonth((current) => shiftMonth(current, -1));
            }}
            aria-label="Previous month"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
          >
            ←
          </button>
          <span className="min-w-[150px] text-center text-base font-semibold text-slate-900">{monthLabel(month)}</span>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setMonth((current) => shiftMonth(current, 1));
            }}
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

      <div className="flex flex-wrap gap-2">
        {ARTICLE_STATUSES.map((item) => {
          const count = scoped.filter((article) => article.status === item.key).length;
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

      <div className="flex flex-wrap items-center gap-2">
        <FilterPopover label="All clients" noun="client" options={clientOptions} selected={clientIds} onChange={setClientIds} searchable />
        <FilterPopover label="All content types" noun="content type" options={typeOptions} selected={types} onChange={setTypes} />
        <FilterPopover label="All platforms" noun="platform" options={platformOptions} selected={platforms} onChange={setPlatforms} />
        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setStatusFilter("all");
              setClientIds([]);
              setTypes([]);
              setPlatforms([]);
            }}
            className="text-sm font-semibold text-brand-olive hover:underline"
          >
            Clear filters
          </button>
        )}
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
                  <div key={index} className={`min-h-[140px] border-b border-r border-slate-100 p-2 ${day ? "bg-white" : "bg-slate-50/50"}`}>
                    {day && (
                      <>
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className={`text-sm font-medium ${key === today ? "flex h-7 w-7 items-center justify-center rounded-full bg-brand-olive text-white" : "text-slate-700"}`}>
                            {day}
                          </span>
                          {items.length > 0 && <span className="text-[10px] font-medium text-slate-400">{items.length}</span>}
                        </div>
                        <div className="space-y-1">
                          {(open ? items : items.slice(0, 3)).map((article) => {
                            const client = clientById.get(article.project_id);
                            const meta = statusMeta(article.status);
                            const overdue = isOverdue(article.scheduled_date, article.status === "live");
                            return (
                              <button
                                key={article.id}
                                type="button"
                                onClick={() => setEditing(article)}
                                title={`${client?.name} · ${article.title || "Untitled"} · ${meta.label}`}
                                className={`block w-full overflow-hidden rounded-lg border text-left transition-all hover:shadow-md ${overdue ? OVERDUE_CARD : "border-slate-200 bg-white"}`}
                                style={{ borderLeftWidth: 3, borderLeftColor: client?.brand_color || "#66683F" }}
                              >
                                <div className="px-1.5 py-1">
                                  <div className="mb-0.5 flex items-center gap-1">
                                    <span className="flex-1 truncate text-[9px] font-semibold text-slate-700">{client?.name}</span>
                                    {overdue && <OverdueBadge />}
                                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dot}`} title={meta.label} />
                                  </div>
                                  <p className="line-clamp-2 text-[10px] font-medium leading-snug text-slate-900">{article.title || "Untitled"}</p>
                                  <p className="flex min-w-0"><ArticleKind contentType={article.content_type} platforms={article.platforms} short size="sm" /></p>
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
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Nothing {hasFilters ? "matches these filters" : "planned"} for {monthLabel(month)}.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((article) => {
            const client = clientById.get(article.project_id);
            const overdue = isOverdue(article.scheduled_date, article.status === "live");
            return (
              <button
                key={article.id}
                type="button"
                onClick={() => setEditing(article)}
                className={`flex w-full overflow-hidden rounded-2xl border text-left transition-shadow hover:shadow-lg ${overdue ? OVERDUE_CARD : "border-slate-200 bg-white"}`}
                style={{ borderLeftWidth: 4, borderLeftColor: client?.brand_color || "#66683F" }}
              >
                <ArticleThumb url={article.image_url} className="h-24 w-36 shrink-0" />
                <div className="min-w-0 flex-1 p-4">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2">
                    {overdue && <OverdueBadge size="md" />}
                    <span className="text-xs font-semibold text-slate-900">{client?.name}</span>
                    <StatusChip status={article.status} />
                    <ArticleKind contentType={article.content_type} platforms={article.platforms} />
                  </div>
                  <p className="truncate text-sm font-semibold text-slate-900">{article.title || "Untitled"}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {formatLongDate(article.scheduled_date)}
                    {article.scheduled_time ? `, ${formatTime12(article.scheduled_time)}` : ""}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {editing && editingClient && (
        <ArticleModal
          client={editingClient}
          article={editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setArticles((items) => items.map((item) => (item.id === saved.id ? saved : item)).filter((item) => item.scheduled_date?.startsWith(month)));
            setEditing(null);
          }}
          onDeleted={(id) => {
            setArticles((items) => items.filter((item) => item.id !== id));
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}
