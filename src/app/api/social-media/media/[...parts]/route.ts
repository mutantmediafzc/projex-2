import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { allowedSource } from "@/lib/social/media";
import { signMedia } from "@/lib/social/state";

export const maxDuration = 300;

/**
 * Public, signed media address that TikTok pulls creatives from (creamcrm.io is the domain verified in
 * TikTok's developer portal). Streams the Dropbox or Supabase file through Cream; only addresses Cream
 * signed are served, so this is not an open proxy.
 *
 * An address ending in .jpg is served as JPEG: a PNG (or other image) creative is converted on the way,
 * because TikTok photo posts accept only JPEG and WEBP.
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
    const upstream = await fetch(link, { redirect: "follow" });
    if (!upstream.ok) return new NextResponse("Not found", { status: 404 });
    const type = upstream.headers.get("content-type") ?? "";
    const input = Buffer.from(await upstream.arrayBuffer());
    const jpeg = /image\/jpe?g/i.test(type) ? input : await sharp(input).flatten({ background: "#ffffff" }).jpeg({ quality: 92 }).toBuffer();
    return new NextResponse(new Uint8Array(jpeg), {
      headers: { "Content-Type": "image/jpeg", "Content-Length": String(jpeg.length), "Cache-Control": "private, max-age=3600" },
    });
  }

  const range = request.headers.get("range");
  const upstream = await fetch(link, { headers: range ? { Range: range } : undefined, redirect: "follow" });
  if (!upstream.ok && upstream.status !== 206) return new NextResponse("Not found", { status: 404 });
  const headers = new Headers();
  for (const h of ["content-type", "content-length", "content-range", "accept-ranges", "last-modified", "etag"]) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  headers.set("Cache-Control", "private, max-age=3600");
  return new NextResponse(upstream.body, { status: upstream.status, headers });
}
