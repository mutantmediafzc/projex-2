"use client";

import CreativeThumb from "@/components/creatives/CreativeThumb";
import { creativeStatusMeta, creativeTypeMeta, formatCreativeDate, isCreativeOverdue, type CreativeItem } from "@/lib/creatives";

const th = "whitespace-nowrap border-b border-slate-200 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-900";
const td = "border-b border-slate-100 px-4 py-2.5";

type Props = {
  items: CreativeItem[];
  owners: Record<string, string>;
  showClient: boolean;
  onOpen: (item: CreativeItem) => void;
  emptyText: string;
};

/** The list view shared by the Creatives and Social Media calendars: preview, creative, client, type, status, date and request owner. */
export default function CreativesListTable({ items, owners, showClient, onOpen, emptyText }: Props) {
  return (
    // Phones: one card per creative (cream-card-table).
    <div className="cream-card-table-wrap overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="overflow-x-auto">
        <table className="cream-card-table w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th className={th}>Creative</th>
              {showClient && <th className={th}>Client</th>}
              <th className={th}>Type</th>
              <th className={th}>Status</th>
              <th className={th}>Date</th>
              <th className={th}>Request owner</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={showClient ? 6 : 5} className="px-4 py-12 text-center text-sm text-slate-500">
                  {emptyText}
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const statusMeta = creativeStatusMeta(item.status);
                const typeMeta = creativeTypeMeta(item.type);
                const overdue = isCreativeOverdue(item);
                return (
                  <tr key={item.key} onClick={() => onOpen(item)} className="group cursor-pointer hover:bg-slate-50">
                    <td data-card="title" className={td}>
                      <div className="flex items-center gap-3">
                        <CreativeThumb
                          image={item.kind === "social" ? ((item.raw.image_asset_url as string | null) ?? null) : null}
                          video={item.kind === "social" ? ((item.raw.video_url as string | null) ?? null) : null}
                          dot={item.kind === "social" ? undefined : typeMeta.dot}
                        />
                        <div className="min-w-0">
                          <span className="block font-medium text-slate-900 group-hover:text-brand-olive group-hover:underline">{item.title}</span>
                          <span className="block text-xs text-slate-500">
                            {item.isRequest ? "Request" : "Planned post"}
                            {item.reference ? ` · ${item.reference}` : ""}
                            {item.projectName ? ` · ${item.projectName}` : ""}
                            {item.contentType ? ` · ${item.contentType}` : ""}
                          </span>
                        </div>
                      </div>
                    </td>
                    {showClient && <td data-label="Client" className={`${td} whitespace-nowrap text-slate-700`}>{item.companyName}</td>}
                    <td data-label="Type" className={`${td} whitespace-nowrap text-slate-700`}>
                      <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${typeMeta.dot}`} />
                      {typeMeta.label}
                    </td>
                    <td data-label="Status" className={td}>
                      <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${statusMeta.pill}`}>{statusMeta.label}</span>
                    </td>
                    <td data-label="Date" className={`${td} whitespace-nowrap ${overdue ? "font-semibold text-rose-600" : "text-slate-700"}`}>
                      {item.date ? formatCreativeDate(item.date) : <span className="text-slate-400">Not set</span>}
                      {overdue ? " · overdue" : ""}
                    </td>
                    <td data-label="Request owner" className={`${td} whitespace-nowrap text-slate-700`}>{item.ownerId ? owners[item.ownerId] ?? "Unknown" : <span className="text-slate-400">None</span>}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
