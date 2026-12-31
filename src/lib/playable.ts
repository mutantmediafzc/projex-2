"use client";

import { supabaseClient } from "@/lib/supabaseClient";

const cache = new Map<string, Promise<{ file: string; image: string } | null>>();

/** Cream's signed address for a Dropbox creative (signed-in Cream users only; null elsewhere, e.g. the client portal). */
export function creamProxyFor(link: string) {
  if (!cache.has(link)) {
    cache.set(
      link,
      (async () => {
        const { data } = await supabaseClient.auth.getSession();
        const token = data.session?.access_token;
        if (!token) return null;
        const res = await fetch("/api/social-media/media-links", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ urls: [link] }),
        }).catch(() => null);
        if (!res?.ok) return null;
        const body = (await res.json().catch(() => ({}))) as { links?: Record<string, { file: string; image: string }> };
        return body.links?.[link] ?? null;
      })(),
    );
  }
  return cache.get(link)!;
}

/**
 * When a preview can't load the Dropbox file itself (a phone not signed in to Dropbox can't open team-only links),
 * switch it to Cream's own address once. Call it from onError.
 */
export async function switchToCreamProxy(el: HTMLImageElement | HTMLVideoElement, link: string | null | undefined, poster?: string | null) {
  if (!link || el.dataset.creamProxy) return;
  el.dataset.creamProxy = "1";
  const proxy = await creamProxyFor(link);
  if (!proxy) return;
  if (el instanceof HTMLVideoElement) {
    if (poster) {
      const p = await creamProxyFor(poster);
      if (p) el.poster = p.image;
    }
    el.src = proxy.file;
    el.load();
  } else {
    el.src = proxy.image;
  }
}

/**
 * For a thumbnail's onError, after the Dropbox fallbacks: try Cream's own address once. Returns true while it's
 * trying; if Cream can't serve it either, the image hides and the placeholder next to it shows (as before).
 */
export function tryCreamProxy(img: HTMLImageElement, link: string | null | undefined) {
  if (!link || img.dataset.creamProxy) return false;
  img.dataset.creamProxy = "1";
  void creamProxyFor(link).then((proxy) => {
    if (proxy) {
      img.src = proxy.image;
      return;
    }
    img.style.display = "none";
    img.nextElementSibling?.classList.remove("hidden");
  });
  return true;
}
