import sharp from "sharp";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { connectionAccessToken } from "@/lib/google/oauth";
import { fetchFile } from "@/lib/social/media";

/**
 * Server-only: Google Business Profile through the Google account connected in Cream (Mutant's production
 * login, which each client adds as a manager of their profile). Lists the profiles it manages and posts
 * an article's Google post (text, cover image, Learn more button).
 */

export type GbpLocation = { name: string; title: string; address: string };

async function token() {
  const t = await connectionAccessToken();
  if (!t) throw new Error("Google isn't connected in Cream. Connect it in SEO & GEO > Settings.");
  return t;
}

async function call<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json", ...(init.headers ?? {}) } });
  const body = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; status?: string } };
  if (!res.ok) {
    const message = body.error?.message ?? `Google returned ${res.status}`;
    if (res.status === 403 && /scope|insufficient/i.test(message)) throw new Error("Reconnect Google in SEO & GEO > Settings and allow Business Profile access.");
    throw new Error(message);
  }
  return body;
}

/** Every Business Profile location the connected account manages, as "accounts/…/locations/…". */
export async function gbpLocations(): Promise<GbpLocation[]> {
  const accounts: { name: string }[] = [];
  let page = "";
  do {
    const res = await call<{ accounts?: { name: string }[]; nextPageToken?: string }>(
      `https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=20${page ? `&pageToken=${page}` : ""}`,
    );
    accounts.push(...(res.accounts ?? []));
    page = res.nextPageToken ?? "";
  } while (page);

  const out: GbpLocation[] = [];
  for (const account of accounts) {
    let next = "";
    do {
      const res = await call<{
        locations?: { name: string; title?: string; storefrontAddress?: { addressLines?: string[]; locality?: string } }[];
        nextPageToken?: string;
      }>(
        `https://mybusinessbusinessinformation.googleapis.com/v1/${account.name}/locations?readMask=name,title,storefrontAddress&pageSize=100${next ? `&pageToken=${next}` : ""}`,
      );
      for (const loc of res.locations ?? []) {
        const address = [...(loc.storefrontAddress?.addressLines ?? []), loc.storefrontAddress?.locality].filter(Boolean).join(", ");
        out.push({ name: `${account.name}/${loc.name}`, title: loc.title ?? loc.name, address });
      }
      next = res.nextPageToken ?? "";
    } while (next);
  }
  // The same location can be reachable through more than one account.
  const seen = new Set<string>();
  return out
    .filter((l) => {
      const id = l.name.split("/locations/")[1];
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}

/** Converts the cover once and gives Google a fast signed link to the copy (as for Meta). */
async function stageCover(articleId: string, link: string) {
  const res = await fetchFile(link);
  const input = Buffer.from(await res.arrayBuffer());
  const jpeg = await sharp(input)
    .rotate()
    .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 85 })
    .toBuffer();
  const path = `gbp-posts/${articleId}/${Date.now()}.jpg`;
  const { error } = await supabaseAdmin.storage.from("project-files").upload(path, jpeg, { contentType: "image/jpeg", upsert: true });
  if (error) throw new Error(`Couldn't prepare the cover image: ${error.message}`);
  const { data, error: signError } = await supabaseAdmin.storage.from("project-files").createSignedUrl(path, 60 * 60 * 6);
  if (signError || !data?.signedUrl) throw new Error("Couldn't prepare the cover image.");
  return data.signedUrl;
}

/** Posts to the location: text, cover image and a Learn more button to the article. */
export async function postToGbp(location: string, article: { id: string; summary: string; url: string; image: string | null }) {
  const media = article.image ? [{ mediaFormat: "PHOTO", sourceUrl: await stageCover(article.id, article.image) }] : [];
  return call<{ name: string; searchUrl?: string; state?: string }>(`https://mybusiness.googleapis.com/v4/${location}/localPosts`, {
    method: "POST",
    body: JSON.stringify({
      languageCode: "en",
      topicType: "STANDARD",
      summary: article.summary,
      callToAction: { actionType: "LEARN_MORE", url: article.url },
      media,
    }),
  });
}
