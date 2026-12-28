import { NextRequest, NextResponse } from "next/server";
import { sendMeetingReminders } from "@/lib/meetingReminders";

/** Every 5 minutes (vercel.json): bell reminders for meetings starting in the next 30 minutes. */
async function run(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await sendMeetingReminders());
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
