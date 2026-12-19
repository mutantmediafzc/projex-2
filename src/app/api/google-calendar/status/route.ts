import { NextRequest, NextResponse } from "next/server";
import { getConnection, isGoogleCalendarConfigured } from "@/lib/googleCalendar";
import { requestUser, unauthorised } from "../auth";

export async function GET(request: NextRequest) {
  const user = await requestUser(request);
  if (!user) return unauthorised();
  const connection = isGoogleCalendarConfigured() ? await getConnection(user.id) : null;
  return NextResponse.json({
    configured: isGoogleCalendarConfigured(),
    connected: Boolean(connection),
    googleEmail: connection?.google_email ?? null,
    lastSyncedAt: connection?.last_synced_at ?? null,
    lastSyncError: connection?.last_sync_error ?? null,
  });
}
