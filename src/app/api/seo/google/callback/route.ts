import { NextRequest, NextResponse } from "next/server";
import { readState, saveConnectionFromCode } from "@/lib/google/oauth";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const state = readState(searchParams.get("state"));
  const back = new URL(state?.b ?? "/seo", origin);
  const code = searchParams.get("code");
  if (!state || !code || searchParams.get("error")) {
    back.searchParams.set("google", "cancelled");
    return NextResponse.redirect(back);
  }
  try {
    await saveConnectionFromCode(code, origin, state.u);
    back.searchParams.set("google", "connected");
  } catch (e) {
    back.searchParams.set("google", "failed");
    back.searchParams.set("reason", e instanceof Error ? e.message.slice(0, 120) : "failed");
  }
  return NextResponse.redirect(back);
}
