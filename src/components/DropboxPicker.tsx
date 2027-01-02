"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { supabaseClient } from "@/lib/supabaseClient";
import { DROPBOX_ROOT_FOLDER, insidePickerFolder } from "@/lib/dropboxApp";

/**
 * Cream's own Dropbox browser. It sits above every other pop-up (the post and article pop-ups go up to z 100001).
 * On phones (and in the app shell) the Dropbox Chooser opens a new tab; this sheet
 * browses the team Dropbox through Cream's connection instead, and returns the same shape the Chooser does
 * (name + shared link), so every "Choose from Dropbox" button works unchanged.
 */

export type PickedFile = { name: string; link: string; bytes: number; icon: string; isDir: boolean };
type Entry = { name: string; path: string; folder: boolean; size?: number; modified?: string; thumb: string | null };
type Options = { extensions?: string[]; multiselect?: boolean };

const VIDEO = /\.(mp4|mov|m4v|webm|avi|mkv)$/i;
const THUMBABLE = /\.(jpe?g|png|webp|gif|heic|tiff?|bmp|mp4|mov|m4v|webm|avi|mkv)$/i;
const LAST_FOLDER = "cream:dropbox-folder";

async function api<T>(url: string, body: unknown): Promise<T> {
  const { data } = await supabaseClient.auth.getSession();
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error || "Couldn't open Dropbox.");
  return json;
}

/** The folder used last (inside Asset Creation), or Asset Creation itself. */
function readLastFolder() {
  try {
    const saved = window.sessionStorage.getItem(LAST_FOLDER) ?? "";
    return saved && insidePickerFolder(saved) ? saved : DROPBOX_ROOT_FOLDER;
  } catch {
    return DROPBOX_ROOT_FOLDER;
  }
}
function saveLastFolder(path: string) {
  try {
    window.sessionStorage.setItem(LAST_FOLDER, path);
  } catch {
    /* private mode: start at the top next time */
  }
}

const size = (bytes?: number) => (!bytes ? "" : bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`);

function DropboxPicker({ options, onDone }: { options: Options; onDone: (files: PickedFile[]) => void }) {
  const [path, setPath] = useState(readLastFolder);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [closing, setClosing] = useState(false);
  const request = useRef(0);

  const allowed = useCallback(
    (name: string) => !options.extensions?.length || options.extensions.some((ext) => name.toLowerCase().endsWith(ext.toLowerCase())),
    [options.extensions],
  );

  const load = useCallback(
    async (next: { path: string; search: string; cursor?: string | null }) => {
      const id = ++request.current;
      setError(null);
      if (!next.cursor) setEntries(null);
      try {
        const res = await api<{ entries: Entry[]; cursor: string | null; hasMore: boolean }>("/api/dropbox/browse", {
          path: next.path,
          query: next.search,
          cursor: next.cursor ?? undefined,
        });
        if (id !== request.current) return;
        setEntries((prev) => [...(next.cursor && prev ? prev : []), ...res.entries]);
        setCursor(res.cursor);
        setHasMore(res.hasMore);
      } catch (e) {
        if (id !== request.current) return;
        // A folder remembered from last time may be gone: start again at the top.
        if (next.path !== DROPBOX_ROOT_FOLDER && !next.search && !next.cursor) {
          saveLastFolder(DROPBOX_ROOT_FOLDER);
          setPath(DROPBOX_ROOT_FOLDER);
          return;
        }
        setError(e instanceof Error ? e.message : "Couldn't open Dropbox.");
        setEntries([]);
      }
    },
    [],
  );

  useEffect(() => {
    // Next tick, so the loading state isn't set during the render that changed the folder.
    const t = window.setTimeout(() => void load({ path, search }), 0);
    return () => window.clearTimeout(t);
  }, [path, search, load]);

  // Search as you type, after a short pause.
  useEffect(() => {
    const t = window.setTimeout(() => setSearch(query.trim()), 350);
    return () => window.clearTimeout(t);
  }, [query]);

  const close = useCallback(
    (files: PickedFile[]) => {
      setClosing(true);
      window.setTimeout(() => onDone(files), 180);
    },
    [onDone],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close([]);
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [close]);

  const openFolder = (next: string) => {
    setQuery("");
    setSearch("");
    setPath(next);
    saveLastFolder(next);
  };

  const toggle = (entry: Entry) => {
    if (options.multiselect) setSelected((prev) => (prev.includes(entry.path) ? prev.filter((p) => p !== entry.path) : [...prev, entry.path]));
    else setSelected((prev) => (prev[0] === entry.path ? [] : [entry.path]));
  };

  async function choose() {
    if (!selected.length) return;
    setPicking(true);
    setError(null);
    try {
      const res = await api<{ files: { name: string; link: string; bytes: number }[] }>("/api/dropbox/pick", { paths: selected });
      close(res.files.map((f) => ({ ...f, icon: "", isDir: false })));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't get the file from Dropbox.");
      setPicking(false);
    }
  }

  // Breadcrumbs start at Asset Creation: people can't go above it.
  const rootName = DROPBOX_ROOT_FOLDER.split("/").filter(Boolean).pop() ?? "Dropbox";
  const crumbs = path.slice(DROPBOX_ROOT_FOLDER.length).split("/").filter(Boolean);
  const crumbPath = (count: number) => [DROPBOX_ROOT_FOLDER, ...crumbs.slice(0, count)].join("/");
  const folders = (entries ?? []).filter((e) => e.folder);
  const files = (entries ?? []).filter((e) => !e.folder && allowed(e.name)).sort((a, b) => (b.modified ?? "").localeCompare(a.modified ?? ""));

  return (
    <>
      <div
        className={`fixed inset-0 z-[1000000] bg-[#111111]/40 transition-opacity duration-200 ${closing ? "opacity-0" : "cream-backdrop"}`}
        onClick={() => close([])}
        aria-hidden
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Choose from Dropbox"
        className={`cream-sheet-phone fixed z-[1000001] flex flex-col overflow-hidden bg-white shadow-2xl transition-transform duration-200 max-sm:inset-x-0 max-sm:bottom-0 max-sm:h-[88dvh] max-sm:rounded-t-[28px] sm:left-1/2 sm:top-1/2 sm:h-[640px] sm:max-h-[calc(100vh-48px)] sm:w-[720px] sm:max-w-[calc(100vw-48px)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[24px] ${closing ? "max-sm:translate-y-full" : ""}`}
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-5 pb-3 pt-6">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EEF4FF] text-[#0061FE]">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M6 2 0 6l6 4 6-4zm12 0-6 4 6 4 6-4zM0 14l6 4 6-4-6-4zm18-4-6 4 6 4 6-4zM6 19.3l6 4 6-4-6-4z" />
            </svg>
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[17px] font-semibold leading-tight text-[#111111]">Choose from Dropbox</p>
            <p className="text-xs text-[#8F8D87]">{options.multiselect ? "Pick one or more files" : "Pick a file"}</p>
          </div>
          <button type="button" aria-label="Close" onClick={() => close([])} className="rounded-full p-2 text-[#111111] hover:bg-[#F4F3EF]">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        {/* Search */}
        <div className="px-5">
          <label className="relative block">
            <svg className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8F8D87]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${rootName}`}
              className="w-full rounded-full border border-[#ECEAE4] bg-[#F7F6F3] py-2.5 pl-10 pr-4 text-sm text-[#111111] placeholder:text-[#8F8D87] focus:border-[#111111] focus:bg-white focus:outline-none"
            />
          </label>
        </div>

        {/* Where we are */}
        {!search && (
          <div className="flex items-center gap-1 overflow-x-auto px-5 pt-3 text-[13px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {crumbs.length > 0 && (
              <button
                type="button"
                aria-label="Back"
                onClick={() => openFolder(crumbPath(crumbs.length - 1))}
                className="mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F4F3EF] text-[#111111]"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="m15 6-6 6 6 6" />
                </svg>
              </button>
            )}
            <button type="button" onClick={() => openFolder(DROPBOX_ROOT_FOLDER)} className={`shrink-0 rounded-full px-2.5 py-1 ${crumbs.length ? "text-[#6B6A65]" : "bg-[#111111] font-semibold text-white"}`}>
              {rootName}
            </button>
            {crumbs.map((name, i) => {
              const last = i === crumbs.length - 1;
              return (
                <span key={i} className="flex shrink-0 items-center gap-1">
                  <span className="text-[#C9C7C0]">/</span>
                  <button
                    type="button"
                    onClick={() => openFolder(crumbPath(i + 1))}
                    className={`max-w-[160px] truncate rounded-full px-2.5 py-1 ${last ? "bg-[#111111] font-semibold text-white" : "text-[#6B6A65]"}`}
                  >
                    {name}
                  </button>
                </span>
              );
            })}
          </div>
        )}

        {/* Contents */}
        <div className="mt-3 min-h-0 flex-1 overflow-y-auto px-5 pb-4">
          {entries === null ? (
            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
              {Array.from({ length: 9 }).map((_, i) => (
                <div key={i} className="aspect-square animate-pulse rounded-2xl bg-[#F4F3EF]" />
              ))}
            </div>
          ) : (
            <>
              {error && <p className="mb-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
              {folders.length > 0 && (
                <div className="mb-4 space-y-1.5">
                  {folders.map((folder) => (
                    <button
                      key={folder.path}
                      type="button"
                      onClick={() => openFolder(folder.path)}
                      className="flex w-full items-center gap-3 rounded-2xl border border-[#ECEAE4] bg-white px-3.5 py-3 text-left hover:bg-[#F7F6F3]"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF4FF] text-[#0061FE]">
                        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                          <path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.6l2 2h7.4A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" />
                        </svg>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-[#111111]">{folder.name}</span>
                        {search && <span className="block truncate text-xs text-[#8F8D87]">{folder.path.split("/").slice(0, -1).join("/") || "/"}</span>}
                      </span>
                      <svg className="h-4 w-4 shrink-0 text-[#C9C7C0]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="m9 6 6 6-6 6" />
                      </svg>
                    </button>
                  ))}
                </div>
              )}
              {files.length > 0 && (
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
                  {files.map((file) => {
                    const index = selected.indexOf(file.path);
                    const on = index >= 0;
                    return (
                      <button key={file.path} type="button" onClick={() => toggle(file)} className="group min-w-0 text-left" aria-pressed={on}>
                        <span className={`relative block aspect-square overflow-hidden rounded-2xl bg-[#F4F3EF] ring-2 ring-offset-2 transition ${on ? "ring-[#111111]" : "ring-transparent"}`}>
                          {file.thumb && THUMBABLE.test(file.name) ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={file.thumb} alt="" loading="lazy" className="h-full w-full object-cover" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
                          ) : (
                            <span className="flex h-full w-full items-center justify-center text-[11px] font-semibold uppercase text-[#8F8D87]">{file.name.split(".").pop()}</span>
                          )}
                          {VIDEO.test(file.name) && (
                            <span className="absolute bottom-1.5 left-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#111111]/70 text-white">
                              <svg className="h-3 w-3" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                                <path d="M8 5v14l11-7z" />
                              </svg>
                            </span>
                          )}
                          <span
                            className={`absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${on ? "bg-[color:var(--g-d4f26a)] text-[#111111]" : "border-2 border-white/90 bg-black/10"}`}
                          >
                            {on ? (options.multiselect ? index + 1 : "✓") : ""}
                          </span>
                        </span>
                        <span className="mt-1.5 block truncate text-xs font-medium text-[#111111]">{file.name}</span>
                        <span className="block truncate text-[11px] text-[#8F8D87]">{size(file.size)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {!error && !folders.length && !files.length && (
                <p className="py-12 text-center text-sm text-[#8F8D87]">{search ? `Nothing in Dropbox matches "${search}".` : "This folder has no files Cream can use."}</p>
              )}
              {hasMore && (
                <button
                  type="button"
                  onClick={() => void load({ path, search, cursor })}
                  className="mx-auto mt-4 block rounded-full border border-[#ECEAE4] bg-white px-5 py-2 text-sm font-semibold text-[#111111] hover:bg-[#F7F6F3]"
                >
                  Show more
                </button>
              )}
            </>
          )}
        </div>

        {/* Choose */}
        <div className="flex items-center gap-3 border-t border-[#ECEAE4] px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <p className="min-w-0 flex-1 truncate text-sm text-[#6B6A65]">
            {selected.length ? `${selected.length} selected` : options.multiselect ? "Tap files to pick them" : "Tap a file to pick it"}
          </p>
          <button
            type="button"
            onClick={() => void choose()}
            disabled={!selected.length || picking}
            className="rounded-full bg-[#111111] px-6 py-2.5 text-sm font-semibold text-white disabled:opacity-40"
          >
            {picking ? "Adding..." : "Choose"}
          </button>
        </div>
      </div>
    </>
  );
}

/** Opens Cream's Dropbox browser. Resolves with the chosen files, or [] if closed. */
export function openDropboxPicker(options: Options = {}): Promise<PickedFile[]> {
  return new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    root.render(
      <DropboxPicker
        options={options}
        onDone={(files) => {
          root.unmount();
          host.remove();
          resolve(files);
        }}
      />,
    );
  });
}
