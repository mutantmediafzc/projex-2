import { NextRequest, NextResponse } from "next/server";
import { verifySiteToken } from "@/lib/sitePublish";

/** A connected website asks: did Cream issue this one-time token, for me, for this exact request? (src/lib/sitePublish.ts) */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { token?: unknown; host?: unknown; digest?: unknown } | null;
  const ok = await verifySiteToken(String(body?.token ?? ""), String(body?.host ?? ""), String(body?.digest ?? ""));
  return NextResponse.json({ ok }, { status: ok ? 200 : 403 });
}
