"use client";

import { useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { ICONS, Icon } from "./chatUtils";

type Gif = { id: string; title: string; preview: string; url: string; width: number; height: number };

/** GIPHY search for Team chat. Shows how to switch it on when GIPHY_API_KEY isn't set. */
export default function GifPicker({ onPick, onClose }: { onPick: (url: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [gifs, setGifs] = useState<Gif[]>([]);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      const { data } = await supabaseClient.auth.getSession();
      const response = await fetch(`/api/team-chat/gifs?q=${encodeURIComponent(query)}`, {
        headers: data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {},
      }).catch(() => null);
      if (!alive) return;
      const body = (await response?.json().catch(() => null)) as { enabled?: boolean; gifs?: Gif[]; error?: string } | null;
      setEnabled(body?.enabled ?? false);
      setGifs(body?.gifs ?? []);
      setError(body?.error ?? (response?.ok ? null : "Couldn't load GIFs."));
      setLoading(false);
    }, query ? 350 : 0);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  return (
    <div className="flex h-72 flex-col border-t border-slate-200 bg-white">
      <div className="flex items-center gap-2 p-2">
        <div className="relative flex-1">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
            <Icon d={ICONS.search} className="h-4 w-4" />
          </span>
          <input
            autoFocus
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search GIFs"
            className="h-9 w-full rounded-full border-0 bg-slate-100 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-olive/40"
          />
        </div>
        <button type="button" onClick={onClose} aria-label="Close GIFs" className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100">
          <Icon d={ICONS.close} className="h-4 w-4" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-2">
        {enabled === false ? (
          <p className="px-4 py-8 text-center text-xs text-slate-500">GIFs switch on once a GIPHY API key is added in Vercel as GIPHY_API_KEY.</p>
        ) : loading && !gifs.length ? (
          <p className="py-8 text-center text-xs text-slate-500">Loading…</p>
        ) : error ? (
          <p className="py-8 text-center text-xs text-rose-600">{error}</p>
        ) : !gifs.length ? (
          <p className="py-8 text-center text-xs text-slate-500">No GIFs found.</p>
        ) : (
          <div className="columns-3 gap-1.5">
            {gifs.map((gif) => (
              <button key={gif.id} type="button" onClick={() => onPick(gif.url)} className="mb-1.5 block w-full overflow-hidden rounded-md bg-slate-100" title={gif.title}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={gif.preview} alt={gif.title} loading="lazy" className="w-full" />
              </button>
            ))}
          </div>
        )}
      </div>
      {enabled && <p className="border-t border-slate-100 py-1 text-center text-[10px] text-slate-400">Powered by GIPHY</p>}
    </div>
  );
}
