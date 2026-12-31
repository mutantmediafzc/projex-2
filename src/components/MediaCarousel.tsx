"use client";

import { useRef, useState } from "react";
import { assetPreviewSrc, downloadUrl, fallBackToFullImage, isVideoFile, videoPlaybackSrc } from "@/lib/dropbox";
import { switchToCreamProxy } from "@/lib/playable";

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
export default function MediaCarousel({ items, poster, className = "", downloadable = false, fullscreen = true }: { items: MediaItem[]; poster?: string | null; className?: string; downloadable?: boolean; fullscreen?: boolean }) {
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

  function triggerDownload(url: string) {
    const anchor = document.createElement("a");
    anchor.href = downloadUrl(url);
    anchor.rel = "noopener";
    anchor.download = "";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  function downloadAll() {
    // Spaced out so the browser treats them as separate downloads.
    items.forEach((item, i) => setTimeout(() => triggerDownload(item.url), i * 700));
  }

  if (!count) return null;

  return (
    <div className={className}>
    <div className={`group relative mx-auto ${count === 1 ? "w-fit max-w-full" : "w-full"}`}>
      <div
        ref={trackRef}
        onScroll={(event) => {
          const track = event.currentTarget;
          setIndex(Math.round(track.scrollLeft / Math.max(1, track.clientWidth)));
        }}
        className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item, i) => (
          <div key={`${item.url}-${i}`} className="flex w-full shrink-0 snap-center items-center justify-center">
            {item.type === "video" ? (
              <video
                src={videoPlaybackSrc(item.url)}
                // A phone not signed in to Dropbox can't open team-only links: play it through Cream instead.
                onError={(event) => void switchToCreamProxy(event.currentTarget, item.url, i === 0 ? poster : null)}
                poster={i === 0 && poster ? assetPreviewSrc(poster, 640) : undefined}
                controls
                // Without the download button, the player's own menu doesn't offer a download either.
                controlsList={[downloadable ? "" : "nodownload", fullscreen ? "" : "nofullscreen"].filter(Boolean).join(" ") || undefined}
                onContextMenu={downloadable ? undefined : (event) => event.preventDefault()}
                playsInline
                preload="metadata"
                className="block h-auto max-h-[60vh] w-auto max-w-full rounded-xl bg-black"
              />
            ) : (
              <img
                src={assetPreviewSrc(item.url, 640)}
                onError={(e) => fallBackToFullImage(e.currentTarget, item.url) || void switchToCreamProxy(e.currentTarget, item.url)}
                alt={count > 1 ? `Slide ${i + 1} of ${count}` : "Post creative"}
                loading={i === 0 ? "eager" : "lazy"}
                draggable={false}
                onClick={fullscreen ? (event) => void event.currentTarget.requestFullscreen?.() : undefined}
                title={fullscreen ? "Click to view full screen" : undefined}
                className={`block h-auto max-h-[60vh] w-auto max-w-full rounded-xl border border-slate-200 ${fullscreen ? "cursor-zoom-in" : ""}`}
              />
            )}
          </div>
        ))}
      </div>

      {fullscreen && (
      <button
        type="button"
        onClick={fullScreen}
        aria-label="Full screen"
        title="Full screen"
        className="absolute right-2 top-2 rounded-lg bg-white/90 p-1.5 text-slate-900 shadow-sm hover:bg-white"
      >
        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
          <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
        </svg>
      </button>
      )}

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
    {downloadable && (
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => triggerDownload(items[index].url)}
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50"
        >
          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />
          </svg>
          {count > 1 ? `Download slide ${index + 1}` : items[0].type === "video" ? "Download video" : "Download image"}
        </button>
        {count > 1 && (
          <button
            type="button"
            onClick={downloadAll}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50"
          >
            Download all {count}
          </button>
        )}
      </div>
    )}
    </div>
  );
}
