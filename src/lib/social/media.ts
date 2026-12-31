import { signMedia } from "@/lib/social/state";
import { dropboxSharedFile } from "@/lib/dropboxServer";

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

const BROWSER_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

/**
 * Fetches a creative's bytes for Cream's proxy. Dropbox sometimes answers a server with a web page instead of
 * the file; when the answer isn't media, the direct-download forms of the link are tried, and what Dropbox
 * actually sent is logged so the cause shows in the runtime logs.
 */
export async function fetchMedia(link: string, init: { range?: string | null } = {}) {
  // Team-only Dropbox links only open for a team member: read them through Cream's Dropbox connection.
  if (/(^|\.)dropbox\.com$/.test((() => { try { return new URL(link).hostname; } catch { return ""; } })())) {
    const viaApi = await dropboxSharedFile(link, init.range).catch((e) => {
      console.error("Dropbox API download failed", e);
      return null;
    });
    if (viaApi) return viaApi;
  }
  const tries = [fileUrl(link)];
  try {
    const url = new URL(link);
    if (/(^|\.)dropbox\.com$/.test(url.hostname)) {
      const dl = new URL(url.toString());
      dl.searchParams.delete("raw");
      dl.searchParams.set("dl", "1");
      tries.push(dl.toString());
      const direct = new URL(dl.toString());
      direct.hostname = "dl.dropboxusercontent.com";
      tries.push(direct.toString());
    }
  } catch {}
  let last: Response | null = null;
  for (const attempt of tries) {
    const res = await fetch(attempt, { headers: { "User-Agent": BROWSER_UA, ...(init.range ? { Range: init.range } : {}) }, redirect: "follow" });
    const type = res.headers.get("content-type") ?? "";
    if ((res.ok || res.status === 206) && !/text\/html/i.test(type)) return res;
    const body = await res.text().catch(() => "");
    console.error("Creative fetch did not return media", {
      host: new URL(attempt).hostname,
      form: attempt.includes("dl=1") ? "dl=1" : "raw=1",
      status: res.status,
      type,
      finalHost: (() => { try { return new URL(res.url).hostname; } catch { return ""; } })(),
      body: body.replace(/\s+/g, " ").slice(0, 300),
    });
    last = res;
  }
  return last;
}

/** Downloads a creative (images and videos for LinkedIn and YouTube uploads). */
export async function fetchFile(link: string) {
  const res = await fetchMedia(link);
  if (!res || (!res.ok && res.status !== 206) || /text\/html/i.test(res.headers.get("content-type") ?? "")) {
    throw new Error("Couldn't download the creative. If it's in Dropbox, a Super Admin needs to connect Dropbox in Company Settings > Integrations.");
  }
  return res;
}
