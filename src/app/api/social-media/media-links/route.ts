import { NextRequest, NextResponse } from "next/server";
import { creamUser } from "@/lib/social/auth";
import { allowedSource, proxiedUrl } from "@/lib/social/media";

/**
 * POST { urls: string[] } (signed-in Cream users): Cream's own signed address for each creative. A phone that
 * isn't signed in to Dropbox can't open team-only Dropbox links, so previews fall back to these, which read the
 * file through Cream's Dropbox connection (videos stream in byte ranges, images come back as JPEG).
 */
export async function POST(request: NextRequest) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { urls?: unknown };
  const urls = Array.isArray(body.urls) ? body.urls.filter((u): u is string => typeof u === "string").slice(0, 50) : [];
  const links: Record<string, { file: string; image: string }> = {};
  for (const url of urls) {
    if (!allowedSource(url)) continue;
    links[url] = { file: proxiedUrl(url), image: proxiedUrl(url, { jpeg: true }) };
  }
  return NextResponse.json({ links });
}
