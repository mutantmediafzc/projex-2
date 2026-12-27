import { NextRequest, NextResponse } from "next/server";
import { captureStories } from "@/lib/social/stories";

export const maxDuration = 300;

/** Every six hours (vercel.json): records every client's live Instagram and Facebook stories before they expire. */
async function run(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await captureStories());
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
