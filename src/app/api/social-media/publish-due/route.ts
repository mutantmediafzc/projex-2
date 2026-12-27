import { NextRequest, NextResponse } from "next/server";
import { publishDuePosts } from "@/lib/social/publisher";

export const maxDuration = 300;

/** Every few minutes (vercel.json): publishes approved Content Calendar posts whose time has arrived. */
async function run(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await publishDuePosts());
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
