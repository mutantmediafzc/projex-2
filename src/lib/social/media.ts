import { signMedia } from "@/lib/social/state";

/**
 * Server-only: where Cream fetches a post's creative from, and the public address it hands to TikTok.
 *
 * Creatives live in Dropbox (shared links) or Supabase storage. Dropbox shared links open a page unless
 * raw=1 is set, so the file itself is requested. TikTok only pulls media from a domain verified in its
 * developer portal, so TikTok gets a signed creamcrm.io address (/api/social-media/media/...) that streams
 * the file through Cream.
 */

export function fileUrl(link: string) {
  try {
    const url = new URL(link);
    if (/(^|\.)dropbox\.com$/.test(url.hostname)) {
      url.searchParams.delete("dl");
      url.searchParams.set("raw", "1");
      return url.toString();
    }
    return link;
  } catch {
    return link;
  }
}

const ALLOWED_HOSTS = [/(^|\.)dropbox\.com$/, /(^|\.)dropboxusercontent\.com$/, /\.supabase\.co$/];

export function allowedSource(link: string) {
  try {
    const url = new URL(link);
    return url.protocol === "https:" && ALLOWED_HOSTS.some((re) => re.test(url.hostname));
  } catch {
    return false;
  }
}

/** The file name at the end of a link, for the proxy address (TikTok checks the extension). */
function fileName(link: string) {
  try {
    const last = decodeURIComponent(new URL(link).pathname.split("/").pop() || "file");
    return last.replace(/[^A-Za-z0-9._-]+/g, "-").slice(-80) || "file";
  } catch {
    return "file";
  }
}

/**
 * The signed creamcrm.io address for a creative. With { jpeg: true } the address ends in .jpg and the proxy
 * converts the image to JPEG: TikTok photo posts only accept JPEG and WEBP, and most creatives are PNG.
 */
export function proxiedUrl(link: string, options: { jpeg?: boolean } = {}) {
  const base = (process.env.PUBLIC_SITE_URL || "https://www.creamcrm.io").replace(/\/$/, "");
  const source = Buffer.from(fileUrl(link)).toString("base64url");
  const name = options.jpeg ? fileName(link).replace(/\.[A-Za-z0-9]{2,5}$/, "") + ".jpg" : fileName(link);
  return `${base}/api/social-media/media/${source}.${signMedia(source)}/${name}`;
}

/** Downloads a creative (images, and videos for LinkedIn's upload). */
export async function fetchFile(link: string, range?: { start: number; end: number }) {
  const res = await fetch(fileUrl(link), { headers: range ? { Range: `bytes=${range.start}-${range.end}` } : undefined, redirect: "follow" });
  if (!res.ok && res.status !== 206) throw new Error(`Couldn't download the creative (${res.status}).`);
  return res;
}
