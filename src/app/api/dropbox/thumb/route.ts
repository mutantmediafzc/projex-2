import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { dropboxThumbnail, thumbSignature } from "@/lib/dropboxServer";

/** GET ?p=<path>&s=<signature>: a Dropbox file's thumbnail for Cream's file browser (signed, so <img> can load it). */
export async function GET(request: NextRequest) {
  const path = request.nextUrl.searchParams.get("p") ?? "";
  const given = Buffer.from(request.nextUrl.searchParams.get("s") ?? "");
  const expected = Buffer.from(thumbSignature(path));
  if (!path || given.length !== expected.length || !timingSafeEqual(given, expected)) return new NextResponse(null, { status: 403 });
  const res = await dropboxThumbnail(path).catch(() => null);
  return res ?? new NextResponse(null, { status: 404 });
}
