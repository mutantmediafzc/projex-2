import { NextRequest, NextResponse } from "next/server";
import { creamUser } from "@/lib/social/auth";
import { dropboxPick } from "@/lib/dropboxServer";
import { insidePickerFolder } from "@/lib/dropboxApp";

/** POST { paths: string[] } (signed-in Cream users): shared links for the files picked in Cream's Dropbox browser. */
export async function POST(request: NextRequest) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { paths?: unknown };
  const paths = Array.isArray(body.paths) ? body.paths.filter((p): p is string => typeof p === "string" && insidePickerFolder(p)).slice(0, 30) : [];
  if (!paths.length) return NextResponse.json({ error: "Pick a file first." }, { status: 400 });
  try {
    return NextResponse.json({ files: await dropboxPick(paths) });
  } catch (error) {
    return NextResponse.json({ error: (error instanceof Error ? error.message : "Couldn't share the file.").slice(0, 300) }, { status: 502 });
  }
}
