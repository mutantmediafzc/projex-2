"use client";

/**
 * Dropbox Chooser (https://www.dropbox.com/developers/chooser): lets people pick
 * a file or folder from their own Dropbox instead of uploading it to Cream.
 *
 * Needs NEXT_PUBLIC_DROPBOX_APP_KEY (a public app key, safe in the browser) and
 * creamcrm.io added to the Dropbox app's "Chooser / Saver / Embedder domains".
 */

export type DropboxFile = {
  name: string;
  /** Shared link ("preview" link type): permanent, unlike "direct" links which expire after 4 hours. */
  link: string;
  bytes: number;
  icon: string;
  thumbnailLink?: string;
  isDir: boolean;
};

type ChooseOptions = {
  extensions?: string[];
  folderselect?: boolean;
  multiselect?: boolean;
};

type DropboxGlobal = {
  choose: (options: {
    success: (files: DropboxFile[]) => void;
    cancel?: () => void;
    linkType: "preview" | "direct";
    multiselect: boolean;
    extensions?: string[];
    folderselect?: boolean;
  }) => void;
};

declare global {
  interface Window {
    Dropbox?: DropboxGlobal;
  }
}

const SCRIPT_ID = "dropboxjs";
let loading: Promise<DropboxGlobal> | null = null;

export const DROPBOX_APP_KEY = process.env.NEXT_PUBLIC_DROPBOX_APP_KEY ?? "";

export function isDropboxConfigured() {
  return Boolean(DROPBOX_APP_KEY);
}

function loadDropins(): Promise<DropboxGlobal> {
  if (window.Dropbox) return Promise.resolve(window.Dropbox);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.src = "https://www.dropbox.com/static/api/2/dropins.js";
    script.setAttribute("data-app-key", DROPBOX_APP_KEY);
    script.async = true;
    script.onload = () => (window.Dropbox ? resolve(window.Dropbox) : reject(new Error("Dropbox did not load.")));
    script.onerror = () => {
      loading = null;
      reject(new Error("Could not load Dropbox. Check your connection."));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** Opens the Dropbox picker. Resolves with the chosen files, or [] if cancelled. */
export async function chooseFromDropbox(options: ChooseOptions = {}): Promise<DropboxFile[]> {
  // Phones (and the app shell): Cream's own Dropbox browser, a sheet inside Cream, instead of the Chooser's new tab.
  if (!options.folderselect && window.matchMedia("(max-width: 640px), (pointer: coarse)").matches) {
    const { openDropboxPicker } = await import("@/components/DropboxPicker");
    return openDropboxPicker({ extensions: options.extensions, multiselect: options.multiselect });
  }
  if (!isDropboxConfigured()) throw new Error("Dropbox is not set up yet. Add NEXT_PUBLIC_DROPBOX_APP_KEY to Cream.");
  const dropbox = await loadDropins();
  return new Promise((resolve) => {
    dropbox.choose({
      success: resolve,
      cancel: () => resolve([]),
      linkType: "preview",
      multiselect: options.multiselect ?? false,
      extensions: options.extensions,
      folderselect: options.folderselect ?? false,
    });
  });
}

/**
 * Turns a Dropbox shared link into one that serves the file itself, so it can be
 * shown in an <img> or <video>. Keeps the rlkey Dropbox needs for newer links.
 */
export function toDropboxRawLink(link: string) {
  try {
    const url = new URL(link);
    if (!/(^|\.)dropbox\.com$/.test(url.hostname)) return link;
    url.searchParams.delete("dl");
    url.searchParams.set("raw", "1");
    return url.toString();
  } catch {
    return link;
  }
}

export function isDropboxLink(link: string | null | undefined) {
  if (!link) return false;
  try {
    return /(^|\.)dropbox(usercontent)?\.com$/.test(new URL(link).hostname);
  } catch {
    return false;
  }
}

export const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic"];
export const VIDEO_EXTENSIONS = [".mp4", ".mov", ".m4v", ".webm"];

/** True when the link or file name points at a video file (not a folder or page). */
export function isVideoFile(link: string | null | undefined) {
  if (!link) return false;
  let path = link;
  try {
    path = new URL(link).pathname;
  } catch {
    /* a plain file name */
  }
  return VIDEO_EXTENSIONS.some((ext) => path.toLowerCase().endsWith(ext));
}

/**
 * Direct file address for a Dropbox shared link (dl.dropboxusercontent.com), which serves the
 * file without the redirect www.dropbox.com does. Only used to read the image for previews.
 */
export function toDropboxDirectLink(link: string) {
  try {
    const url = new URL(link);
    if (url.hostname !== "www.dropbox.com" && url.hostname !== "dropbox.com") return link;
    url.hostname = "dl.dropboxusercontent.com";
    url.searchParams.delete("raw");
    url.searchParams.delete("dl");
    return url.toString();
  } catch {
    return link;
  }
}

/**
 * Small, compressed version of a Dropbox image for previews (calendar cards, the post panel).
 * Nothing is stored in Cream: the image is read from Dropbox and resized on the fly.
 * Other links (older images stored in Cream) are returned unchanged.
 */
export function assetPreviewSrc(link: string, width: 256 | 384 | 640 = 384) {
  if (!link || !isDropboxLink(link)) return link;
  return `/_next/image?url=${encodeURIComponent(toDropboxDirectLink(link))}&w=${width}&q=75`;
}

/** If a resized Dropbox preview fails, show the Dropbox file itself instead. Returns true when it switched. */
export function fallBackToFullImage(img: HTMLImageElement, link: string | null | undefined) {
  if (!link || !img.src.includes("/_next/image") || img.dataset.fellBack) return false;
  img.dataset.fellBack = "1";
  img.src = link;
  return true;
}

/**
 * Address a <video> can stream from. Dropbox shared links play with raw=1 (tested on real Cream
 * videos: the dl.dropboxusercontent.com form failed for some files, raw=1 played all of them).
 */
export function videoPlaybackSrc(link: string) {
  return isDropboxLink(link) ? toDropboxRawLink(link) : link;
}

/**
 * A link that downloads the file instead of opening it: Dropbox with dl=1, Supabase storage with
 * ?download, anything else as it is (the browser decides).
 */
export function downloadUrl(link: string) {
  try {
    const url = new URL(link);
    if (/(^|\.)dropbox\.com$/.test(url.hostname)) {
      url.searchParams.delete("raw");
      url.searchParams.set("dl", "1");
      return url.toString();
    }
    if (url.hostname.endsWith(".supabase.co") && url.pathname.includes("/storage/v1/object/public/")) {
      url.searchParams.set("download", "");
      return url.toString();
    }
    return link;
  } catch {
    return link;
  }
}
