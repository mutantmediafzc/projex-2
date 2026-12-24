import { NextRequest, NextResponse } from "next/server";
import { sendSeoMonthlyReminders } from "@/lib/seoMonthlyReminders";

/** 1st and 4th of each month, 08:00 Dubai (vercel.json): content plan (1st) and report (4th) reminders for the month just ended. */
async function run(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  try {
    return NextResponse.json(await sendSeoMonthlyReminders(today));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
