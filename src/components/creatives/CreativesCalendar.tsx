"use client";

import { useMemo, useState } from "react";
import OverdueBadge, { OVERDUE_CARD } from "@/components/OverdueBadge";
import { assetPreviewSrc, fallBackToFullImage, isVideoFile } from "@/lib/dropbox";
import { creativeStatusMeta, creativeTypeMeta, isCreativeOverdue, type CreativeItem } from "@/lib/creatives";
import { tryCreamProxy } from "@/lib/playable";

type Props = {
  /** First day of the month shown. */
  month: Date;
  items: CreativeItem[];
  /** Kept for callers; every card shows its client, as on Social Media. */
  showClient?: boolean;
  onOpen: (item: CreativeItem) => void;
  onAdd: (date: string) => void;
};

function key(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Month calendar of social posts (on their post date) and requests (on their final deadline). */
export default function CreativesCalendar({ month, items, onOpen, onAdd }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const days = useMemo(() => {
    const start = new Date(month);
    start.setDate(1 - month.getDay());
    const end = new Date(month.getFullYear(), month.getMonth() + 1, 0);
    end.setDate(end.getDate() + (6 - end.getDay()));
    const list: { date: Date; inMonth: boolean }[] = [];
    for (const day = new Date(start); day <= end; day.setDate(day.getDate() + 1)) {
      list.push({ date: new Date(day), inMonth: day.getMonth() === month.getMonth() });
    }
    return list;
  }, [month]);

  const byDay = useMemo(() => {
    const map: Record<string, CreativeItem[]> = {};
    items.forEach((item) => {
      if (item.date) (map[item.date] ??= []).push(item);
    });
    return map;
  }, [items]);

  const todayKey = key(new Date());

  return (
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
          {days.map(({ date, inMonth }) => {
            const dayKey = key(date);
            const dayItems = byDay[dayKey] ?? [];
            const open = expanded.has(dayKey);
            // Days of the month before or after stay blank, so their creatives don't look like duplicates.
            if (!inMonth) return <div key={dayKey} className="min-h-[130px] border-b border-r border-slate-100 bg-slate-50/50" />;
            return (
              <div key={dayKey} className={`group/day min-h-[130px] border-b border-r border-slate-100 p-2 ${inMonth ? "bg-white" : "bg-slate-50/50"}`}>
                <div className="mb-1.5 flex items-center justify-between">
                  <span
                    className={`text-sm font-medium ${
                      dayKey === todayKey ? "flex h-7 w-7 items-center justify-center rounded-full bg-brand-olive text-white" : inMonth ? "text-slate-700" : "text-slate-400"
                    }`}
                  >
                    {date.getDate()}
                  </span>
                  {dayItems.length > 0 && (
                    <span className="ml-auto mr-1 text-[10px] font-medium text-slate-400 group-hover/day:hidden">
                      {dayItems.length} {dayItems.length === 1 ? "creative" : "creatives"}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onAdd(dayKey)}
                    aria-label={`Add a request due ${dayKey}`}
                    className="hidden rounded-md px-1.5 text-base leading-none text-slate-400 hover:bg-slate-100 hover:text-brand-olive group-hover/day:block"
                  >
                    +
                  </button>
                </div>
                <div className="space-y-1">
                  {(open ? dayItems : dayItems.slice(0, 4)).map((item) => (
                    <CreativeCard key={item.key} item={item} onOpen={onOpen} />
                  ))}
                  {dayItems.length > 4 && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpanded((current) => {
                          const next = new Set(current);
                          if (next.has(dayKey)) next.delete(dayKey);
                          else next.add(dayKey);
                          return next;
                        })
                      }
                      className="text-[11px] font-semibold text-brand-olive hover:underline"
                    >
                      {open ? "Show less" : `+${dayItems.length - 4} more`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** The same card as the Social Media calendars: preview image, client logo and name, status dot, title. Requests show their type instead of an image. */
function CreativeCard({ item, onOpen }: { item: CreativeItem; onOpen: (item: CreativeItem) => void }) {
  const [hovered, setHovered] = useState(false);
  const status = creativeStatusMeta(item.status);
  const overdue = isCreativeOverdue(item);
  const project = (item.raw.project ?? null) as { brand_color?: string | null } | null;
  const brandColor = (item.kind === "social" ? project?.brand_color : null) || "#66683F";
  const image = item.kind === "social" ? ((item.raw.image_asset_url as string | null) ?? null) : null;
  const video = item.kind === "social" ? ((item.raw.video_url as string | null) ?? null) : null;
  const caption = item.kind === "social" ? ((item.raw.caption as string | null) ?? null) : null;
  const typeLabel = creativeTypeMeta(item.type).label;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(item)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen(item);
        }
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`relative cursor-pointer overflow-hidden rounded-lg border transition-all ${hovered ? "z-10 shadow-lg" : ""} ${overdue ? OVERDUE_CARD : status.card}`}
      style={{ borderLeftWidth: "3px", borderLeftColor: brandColor }}
    >
      {/* Image preview, or a placeholder */}
      <div className="relative h-10 w-full overflow-hidden bg-slate-100">
        {isVideoFile(video) && (
          <span className="absolute right-1 top-1 z-[1] flex h-4 w-4 items-center justify-center rounded-full bg-black/70 text-white" title="Video">
            <svg className="ml-px h-2 w-2" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M6 4l15 8-15 8z" />
            </svg>
          </span>
        )}
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={assetPreviewSrc(image, 256)}
            loading="lazy"
            alt=""
            className="h-full w-full object-cover"
            draggable={false}
            onError={(event) => {
              if (fallBackToFullImage(event.currentTarget, image) || tryCreamProxy(event.currentTarget, image)) return;
              event.currentTarget.style.display = "none";
              event.currentTarget.nextElementSibling?.classList.remove("hidden");
            }}
          />
        ) : null}
        <div className={`absolute inset-0 flex items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 ${image ? "hidden" : ""}`}>
          <div className="flex items-center gap-1 text-slate-400">
            {item.kind === "social" ? (
              <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <path d="M21 15l-5-5L5 21" />
              </svg>
            ) : (
              <span className={`h-2 w-2 rounded-full ${creativeTypeMeta(item.type).dot}`} />
            )}
            <span className="text-[8px] font-medium">{item.kind === "social" ? (isVideoFile(video) ? "Video" : image ? "Missing" : "No image") : `${typeLabel} request`}</span>
          </div>
        </div>
      </div>
      <div className="px-1.5 py-1">
        <div className="mb-0.5 flex items-center gap-1">
          {item.companyLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.companyLogo} alt="" className="h-3.5 w-3.5 flex-shrink-0 rounded-full object-cover" />
          ) : (
            <span className="flex h-3.5 w-3.5 flex-shrink-0 items-center justify-center rounded-full text-[8px] font-bold text-white" style={{ backgroundColor: brandColor }}>
              {item.companyName[0]}
            </span>
          )}
          <span className="flex-1 truncate text-[9px] font-medium text-slate-700">{item.companyName}</span>
          {item.isRequest && <span className="shrink-0 rounded bg-white/80 px-1 text-[8px] font-semibold text-slate-700">Request</span>}
          {overdue && <OverdueBadge />}
          <span className={`h-1.5 w-1.5 flex-shrink-0 rounded-full ${status.dot}`} title={status.label} />
        </div>
        <div className="line-clamp-1 text-[10px] font-medium text-slate-900">{item.title}</div>
      </div>

      {hovered && (
        <div className="pointer-events-none absolute left-full top-0 z-50 ml-2 w-48 rounded-lg border border-slate-200 bg-white p-2 shadow-xl">
          <p className="mb-1 text-xs font-medium text-slate-900">{item.companyName}</p>
          <p className="mb-1 line-clamp-3 text-[10px] text-slate-600">{caption || item.title}</p>
          <div className="flex items-center gap-2 text-[10px] text-slate-400">
            <span>{item.contentType ?? typeLabel}</span>
            <span>•</span>
            <span>{status.label}</span>
          </div>
        </div>
      )}
    </div>
  );
}
