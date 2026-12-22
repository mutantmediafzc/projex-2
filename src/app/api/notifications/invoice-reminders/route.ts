import { NextRequest, NextResponse } from "next/server";
import { sendDailyInvoiceReminders, syncOverdueStatuses } from "@/lib/invoiceNotifications";

/** Daily at 08:00 Dubai (vercel.json): Active to Overdue statuses, then "Invoice due today" and "Send invoice tomorrow". */
async function run(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const dubaiDate = (offsetDays: number) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" })
      .format(new Date(Date.now() + offsetDays * 86_400_000));
  const statuses = await syncOverdueStatuses(dubaiDate(0));
  const result = await sendDailyInvoiceReminders(dubaiDate(0), dubaiDate(1));
  return NextResponse.json({ ...result, statuses });
}

export const GET = run;
export const POST = run;
