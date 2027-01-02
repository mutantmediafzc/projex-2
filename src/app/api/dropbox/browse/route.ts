import { NextRequest, NextResponse } from "next/server";
import { creamUser } from "@/lib/social/auth";
import { dropboxList, dropboxSearch, thumbUrl, DropboxNeedsReconnect } from "@/lib/dropboxServer";
import { DROPBOX_ROOT_FOLDER, insidePickerFolder } from "@/lib/dropboxApp";

/** POST { path?, cursor?, query? } (signed-in Cream users): a Dropbox folder's contents, or search results, for Cream's own file browser. */
export async function POST(request: NextRequest) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { path?: string; cursor?: string; query?: string };
  try {
    // Only the Asset Creation folder (and what is inside it) can be browsed.
    const query = body.query?.trim();
    const path = body.path && insidePickerFolder(body.path) ? body.path : DROPBOX_ROOT_FOLDER;
    const res = query ? await dropboxSearch(query, DROPBOX_ROOT_FOLDER) : await dropboxList(path, body.cursor || undefined);
    // Dropbox returns entries in no set order: folders first, then files, each A to Z (numbers in natural order).
    const entries = [...res.entries].sort((x, y) =>
      x.folder === y.folder ? x.name.localeCompare(y.name, undefined, { numeric: true, sensitivity: "base" }) : x.folder ? -1 : 1,
    );
    return NextResponse.json({ ...res, entries: entries.map((e) => ({ ...e, thumb: e.folder ? null : thumbUrl(e.path) })) });
  } catch (error) {
    const message = error instanceof DropboxNeedsReconnect ? error.message : error instanceof Error ? error.message : "Couldn't open Dropbox.";
    return NextResponse.json({ error: message.slice(0, 300) }, { status: 502 });
  }
}
