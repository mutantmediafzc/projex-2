import { NextRequest, NextResponse } from "next/server";
import { buildAuthUrl, isGoogleCalendarConfigured, redirectUriFor } from "@/lib/googleCalendar";
import { requestUser, unauthorised } from "../auth";

export async function POST(request: NextRequest) {
  const user = await requestUser(request);
  if (!user) return unauthorised();
  if (!isGoogleCalendarConfigured()) {
    return NextResponse.json({ error: "Google Calendar is not set up yet. Add the Google OAuth credentials to the server." }, { status: 503 });
  }
  const url = buildAuthUrl(user.id, redirectUriFor(request.nextUrl.origin));
  return NextResponse.json({ url });
}
