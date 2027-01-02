import { NextRequest, NextResponse } from "next/server";
import { creamUser } from "@/lib/social/auth";
import { dropboxList, dropboxSearch, thumbUrl, DropboxNeedsReconnect } from "@/lib/dropboxServer";

/** POST { path?, cursor?, query? } (signed-in Cream users): a Dropbox folder's contents, or search results, for Cream's own file browser. */
export async function POST(request: NextRequest) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { path?: string; cursor?: string; query?: string };
  try {
    const query = body.query?.trim();
    const res = query ? await dropboxSearch(query) : await dropboxList(body.path ?? "", body.cursor || undefined);
    return NextResponse.json({ ...res, entries: res.entries.map((e) => ({ ...e, thumb: e.folder ? null : thumbUrl(e.path) })) });
  } catch (error) {
    const message = error instanceof DropboxNeedsReconnect ? error.message : error instanceof Error ? error.message : "Couldn't open Dropbox.";
    return NextResponse.json({ error: message.slice(0, 300) }, { status: 502 });
  }
}
