import { NextRequest, NextResponse } from "next/server";
import { sendPressReleaseReminders } from "@/lib/seoPressReleaseReminders";

/** Daily at 08:00 Dubai (vercel.json): reminds the team about press releases scheduled to publish today. */
async function run(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  try {
    return NextResponse.json(await sendPressReleaseReminders(today));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
