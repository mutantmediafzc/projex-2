import { NextRequest, NextResponse } from "next/server";
import { isGoogleCalendarConfigured, respondToEvent } from "@/lib/googleCalendar";
import { errorResponse, requestUser, unauthorised } from "../auth";

/** Going? Yes / No / Maybe on a meeting in the user's Google Calendar. */
export async function POST(request: NextRequest) {
  const user = await requestUser(request);
  if (!user) return unauthorised();
  if (!isGoogleCalendarConfigured()) return NextResponse.json({ error: "Google Calendar is not set up." }, { status: 503 });
  const body = (await request.json().catch(() => ({}))) as { appointmentId?: string; response?: string };
  if (!body.appointmentId || !["accepted", "declined", "tentative"].includes(body.response ?? "")) {
    return NextResponse.json({ error: "appointmentId and a reply are required." }, { status: 400 });
  }
  try {
    return NextResponse.json(await respondToEvent(body.appointmentId, user.id, body.response as "accepted" | "declined" | "tentative"));
  } catch (error) {
    return errorResponse(error);
  }
}
