"use client";

import { useCallback, useEffect, useState } from "react";
import CreativeRequestDrawer from "@/components/creatives/CreativeRequestDrawer";
import PostModal from "@/app/social-media/[id]/PostModal";
import { loadCreativeItems, loadUserNames } from "@/lib/creativesData";
import { DONE_STATUSES, creativeStatusMeta, creativeTypeMeta, formatCreativeDate, isCreativeOverdue, type CreativeItem } from "@/lib/creatives";

type Props = {
  projectId: string;
  companyId: string | null;
  /** Card class used by the project page. */
  className?: string;
};

const ALL_PLATFORMS = ["instagram", "facebook", "tiktok", "linkedin", "x", "youtube", "whatsapp", "pinterest"];

/** Creative requests made for this project (social posts, ad creatives, branding requests), shown under Open tasks. */
export default function ProjectRequests({ projectId, companyId, className = "" }: Props) {
  const [items, setItems] = useState<CreativeItem[]>([]);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [showDone, setShowDone] = useState(false);
  const [drawer, setDrawer] = useState<{ item: CreativeItem | null } | null>(null);
  const [post, setPost] = useState<CreativeItem | null>(null);

  const load = useCallback(async () => {
    const [{ items: loaded }, names] = await Promise.all([loadCreativeItems({ projectId }), loadUserNames()]);
    setItems(loaded);
    setOwners(names);
    setLoading(false);
  }, [projectId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const open = items.filter((item) => !DONE_STATUSES.includes(item.status));
  const done = items.filter((item) => DONE_STATUSES.includes(item.status));
  const shown = showDone ? items : open;

  return (
    <section className={className}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold text-slate-900">Requests {loading ? "" : `(${open.length})`}</h2>
        <button type="button" onClick={() => setDrawer({ item: null })} className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50">
          + Add request
        </button>
      </div>
      {loading ? (
        <p className="mt-3 text-sm text-slate-500">Loading...</p>
      ) : shown.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">{items.length === 0 ? "No creative requests for this project yet." : "No open requests."}</p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100">
          {shown.map((item) => {
            const status = creativeStatusMeta(item.status);
            const overdue = isCreativeOverdue(item);
            return (
              <li key={item.key}>
                <button type="button" onClick={() => (item.kind === "social" ? setPost(item) : setDrawer({ item }))} className="group flex w-full items-center gap-3 py-3 text-left">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${creativeTypeMeta(item.kind).dot}`} title={creativeTypeMeta(item.kind).label} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-900 group-hover:text-brand-olive group-hover:underline">{item.title}</span>
                    <span className="block truncate text-xs text-slate-500">
                      <span className={overdue ? "font-semibold text-rose-600" : ""}>
                        {item.date ? `${item.kind === "social" ? "Post" : "Due"} ${formatCreativeDate(item.date)}` : "No date"}
                        {overdue ? " · overdue" : ""}
                      </span>
                      {" · "}
                      {creativeTypeMeta(item.kind).label}
                      {item.ownerId && owners[item.ownerId] ? ` · ${owners[item.ownerId]}` : ""}
                    </span>
                  </span>
                  <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${status.pill}`}>{status.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {done.length > 0 && (
        <button type="button" onClick={() => setShowDone((value) => !value)} className="mt-2 text-xs font-semibold text-brand-olive hover:underline">
          {showDone ? "Hide finished requests" : `Show finished requests (${done.length})`}
        </button>
      )}

      {drawer && (
        <CreativeRequestDrawer
          request={drawer.item}
          companyId={companyId}
          projectId={projectId}
          onClose={() => setDrawer(null)}
          onSaved={() => {
            setDrawer(null);
            void load();
          }}
        />
      )}

      {post && (
        <PostModal
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          post={post.raw as any}
          projectId={post.socialProjectId ?? ""}
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          projectInfo={post.raw.project as any}
          availablePlatforms={ALL_PLATFORMS}
          onClose={() => setPost(null)}
          onSaved={() => {
            setPost(null);
            void load();
          }}
        />
      )}
    </section>
  );
}
