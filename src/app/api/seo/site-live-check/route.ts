import { NextRequest, NextResponse } from "next/server";
import { runSiteLiveCheck } from "@/lib/siteLiveNotify";

/** Daily at 08:00 Dubai (vercel.json): marks connected clients' articles Live once their website has published them. */
async function run(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await runSiteLiveCheck());
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
