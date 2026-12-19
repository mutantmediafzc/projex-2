"use client";

import { useRef, useState } from "react";
import { assetPreviewSrc, fallBackToFullImage, isVideoFile, videoPlaybackSrc } from "@/lib/dropbox";

export type MediaItem = { url: string; type: "image" | "video" };

/** Builds the slides for a post: carousel slides if saved, else the video, else the single image. */
export function postMedia(post: { media_urls?: MediaItem[] | null; video_url?: string | null; image_asset_url?: string | null }): MediaItem[] {
  const saved = (post.media_urls ?? []).filter((item) => item && typeof item.url === "string" && item.url);
  if (saved.length) return saved;
  if (post.video_url && isVideoFile(post.video_url)) return [{ url: post.video_url, type: "video" }];
  if (post.image_asset_url) return [{ url: post.image_asset_url, type: "image" }];
  return [];
}

/**
 * Shows a post's creative: one image, a playable video, or swipeable carousel slides.
 * Takes the file's own shape (up to 60% of the screen height) and has a full-screen button.
 */
export default function MediaCarousel({ items, poster, className = "" }: { items: MediaItem[]; poster?: string | null; className?: string }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const count = items.length;

  function go(next: number) {
    const track = trackRef.current;
    if (!track) return;
    const target = Math.max(0, Math.min(count - 1, next));
    track.scrollTo({ left: target * track.clientWidth, behavior: "smooth" });
  }

  function fullScreen() {
    const slide = trackRef.current?.children[index] as HTMLElement | undefined;
    const media = slide?.querySelector("video, img") as HTMLElement | null;
    void (media ?? slide)?.requestFullscreen?.();
  }

  if (!count) return null;

  return (
    <div className={`group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100 ${className}`}>
      <div
        ref={trackRef}
        onScroll={(event) => {
          const track = event.currentTarget;
          setIndex(Math.round(track.scrollLeft / Math.max(1, track.clientWidth)));
        }}
        className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item, i) => (
          <div key={`${item.url}-${i}`} className="flex w-full shrink-0 snap-center items-center justify-center bg-slate-100">
            {item.type === "video" ? (
              <video
                src={videoPlaybackSrc(item.url)}
                poster={i === 0 && poster ? assetPreviewSrc(poster, 640) : undefined}
                controls
                playsInline
                preload="metadata"
                className="block max-h-[60vh] w-full bg-black object-contain"
              />
            ) : (
              <img
                src={assetPreviewSrc(item.url, 640)}
                onError={(e) => fallBackToFullImage(e.currentTarget, item.url)}
                alt={count > 1 ? `Slide ${i + 1} of ${count}` : "Post creative"}
                loading={i === 0 ? "eager" : "lazy"}
                draggable={false}
                className="block max-h-[60vh] w-full object-contain"
              />
            )}
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={fullScreen}
        aria-label="Full screen"
        title="Full screen"
        className="absolute right-2 top-2 rounded-lg bg-white/90 p-1.5 text-slate-900 shadow-sm hover:bg-white sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100"
      >
        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
          <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
        </svg>
      </button>

      {count > 1 && (
        <>
          <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">
            {index + 1} / {count}
          </span>
          {index > 0 && (
            <button type="button" onClick={() => go(index - 1)} aria-label="Previous slide" className="absolute left-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-900 shadow hover:bg-white">
              ‹
            </button>
          )}
          {index < count - 1 && (
            <button type="button" onClick={() => go(index + 1)} aria-label="Next slide" className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-900 shadow hover:bg-white">
              ›
            </button>
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center gap-1.5">
            {items.map((_, i) => (
              <span key={i} className={`h-1.5 rounded-full transition-all ${i === index ? "w-4 bg-white" : "w-1.5 bg-white/60"}`} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
