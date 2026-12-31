import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { allowedSource, fetchMedia } from "@/lib/social/media";
import { signMedia } from "@/lib/social/state";

export const maxDuration = 300;

/**
 * Public, signed media address that TikTok, Facebook and Instagram pull creatives from (creamcrm.io is the domain verified in
 * TikTok's developer portal). Streams the Dropbox or Supabase file through Cream; only addresses Cream
 * signed are served, so this is not an open proxy.
 *
 * An address ending in .jpg is served as JPEG: the image is converted (PNG and others), turned upright and
 * kept to 2160px, because TikTok photo posts accept only JPEG/WEBP and Instagram refuses files over 8 MB.
 * Facebook and Instagram get these addresses too, since Meta can't reliably read Dropbox links itself.
 *
 * TikTok's URL-prefix verification file is served here too: TIKTOK_VERIFICATION="<file name>:<file content>".
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ parts: string[] }> }) {
  const { parts } = await params;
  const verification = process.env.TIKTOK_VERIFICATION ?? "";
  const split = verification.indexOf(":");
  if (parts.length === 1 && split > 0 && parts[0] === verification.slice(0, split)) {
    return new NextResponse(verification.slice(split + 1), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }

  const [token] = parts;
  const [source, signature] = (token ?? "").split(".");
  if (!source || !signature || signMedia(source) !== signature) return new NextResponse("Not found", { status: 404 });
  const link = Buffer.from(source, "base64url").toString();
  if (!allowedSource(link)) return new NextResponse("Not found", { status: 404 });

  if (/\.jpe?g$/i.test(parts[parts.length - 1] ?? "")) {
    const upstream = await fetchMedia(link);
    if (!upstream?.ok || /text\/html/i.test(upstream.headers.get("content-type") ?? "")) return new NextResponse("Not found", { status: 404 });
    const input = Buffer.from(await upstream.arrayBuffer());
    // Upright (camera rotation applied), at most 2160px on the long side, JPEG: well inside Instagram's 8 MB
    // and Facebook's 10 MB limits even for full-size event photos.
    const jpeg = await sharp(input)
      .rotate()
      .resize({ width: 2160, height: 2160, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 90 })
      .toBuffer();
    return new NextResponse(new Uint8Array(jpeg), {
      headers: { "Content-Type": "image/jpeg", "Content-Length": String(jpeg.length), "Cache-Control": "public, max-age=3600, s-maxage=86400" },
    });
  }

  const range = request.headers.get("range");
  const upstream = await fetchMedia(link, { range });
  if (!upstream || (!upstream.ok && upstream.status !== 206) || /text\/html/i.test(upstream.headers.get("content-type") ?? "")) {
    return new NextResponse("Not found", { status: 404 });
  }
  const headers = new Headers();
  for (const h of ["content-type", "content-length", "content-range", "accept-ranges", "last-modified", "etag"]) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  if (!headers.has("accept-ranges")) headers.set("accept-ranges", "bytes");
  headers.set("Cache-Control", "private, max-age=3600");
  return new NextResponse(upstream.body, { status: upstream.status, headers });
}
