import { NextRequest, NextResponse } from "next/server";
import { connectDropbox, readDropboxState } from "@/lib/dropboxServer";

/** Dropbox sends the person back here after they approve Cream. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const state = readDropboxState(url.searchParams.get("state"));
  const back = (path: string, note: string) => {
    const to = new URL(path, url.origin);
    to.searchParams.set("dropbox", note);
    return NextResponse.redirect(to);
  };
  if (!state) return back("/integrations", "expired");
  const code = url.searchParams.get("code");
  if (!code) return back(state.b, url.searchParams.get("error") === "access_denied" ? "denied" : "failed");
  try {
    await connectDropbox(code, state.v, url.origin, state.u);
    return back(state.b, "connected");
  } catch (e) {
    console.error("Dropbox connect failed", e);
    return back(state.b, "failed");
  }
}
