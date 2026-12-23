import { NextRequest, NextResponse } from "next/server";
import { getConnection, isGoogleCalendarConfigured, syncAllConnections, syncConnection } from "@/lib/googleCalendar";
import { errorResponse, requestUser, unauthorised } from "../auth";

export const maxDuration = 300;

// Calendars synced less than this long ago are skipped when someone opens the calendar.
const STALE_AFTER_MS = 2 * 60 * 1000;

/**
 * Pulls Google changes into Cream.
 * - Signed-in user: syncs their own calendar now, and every other connected
 *   calendar that has not synced in the last two minutes.
 * - Scheduler: `Authorization: Bearer $CRON_SECRET` syncs every stale calendar.
 */
export async function POST(request: NextRequest) {
  if (!isGoogleCalendarConfigured()) return NextResponse.json({ configured: false });

  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && request.headers.get("authorization") === `Bearer ${cronSecret}`) {
    return NextResponse.json(await syncAllConnections(STALE_AFTER_MS));
  }

  const user = await requestUser(request);
  if (!user) return unauthorised();

  try {
    const own = await getConnection(user.id);
    const ownResult = own ? await syncConnection(own) : null;
    const others = await syncAllConnections(STALE_AFTER_MS);
    return NextResponse.json({ configured: true, own: ownResult, others });
  } catch (error) {
    return errorResponse(error);
  }
}

export const GET = POST;
