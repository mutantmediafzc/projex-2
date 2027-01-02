import { NextRequest, NextResponse } from "next/server";
import { archivePublishedMedia } from "@/lib/social/archive";

export const maxDuration = 300;

/** Hourly (vercel.json): moves creatives of posts published over 3 months ago from Cream's storage to Dropbox. */
async function run(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await archivePublishedMedia());
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
