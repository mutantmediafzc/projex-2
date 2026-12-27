import { NextRequest, NextResponse } from "next/server";
import { refreshAll } from "@/lib/social/insights";

export const maxDuration = 300;

/** Nightly (vercel.json): refreshes every active social client's monthly figures from its connected accounts. */
async function run(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await refreshAll());
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
