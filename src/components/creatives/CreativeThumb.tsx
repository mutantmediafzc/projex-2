"use client";

import { assetPreviewSrc, fallBackToFullImage, isVideoFile } from "@/lib/dropbox";
import { tryCreamProxy } from "@/lib/playable";

/** Small square preview for list rows: the post image, a video marker, or a placeholder. */
export default function CreativeThumb({ image, video, dot }: { image: string | null; video?: string | null; dot?: string }) {
  const isVideo = isVideoFile(video ?? null);
  return (
    <span className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-gradient-to-br from-slate-100 to-slate-200">
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={assetPreviewSrc(image, 256)}
          loading="lazy"
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          draggable={false}
          onError={(event) => {
            if (fallBackToFullImage(event.currentTarget, image) || tryCreamProxy(event.currentTarget, image)) return;
            event.currentTarget.style.display = "none";
          }}
        />
      ) : dot ? (
        <span className={`h-2.5 w-2.5 rounded-full ${dot}`} />
      ) : (
        <svg className="h-4 w-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <path d="M21 15l-5-5L5 21" />
        </svg>
      )}
      {isVideo && (
        <span className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-black/70 text-white" title="Video">
          <svg className="ml-px h-2 w-2" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M6 4l15 8-15 8z" />
          </svg>
        </span>
      )}
    </span>
  );
}
