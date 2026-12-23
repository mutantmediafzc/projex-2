import { NextRequest, NextResponse } from "next/server";
import { isGoogleCalendarConfigured, pushAppointment } from "@/lib/googleCalendar";
import { errorResponse, requestUser, unauthorised } from "../auth";

/** Sends one Cream meeting to Google Calendar (create, update or cancel). */
export async function POST(request: NextRequest) {
  const user = await requestUser(request);
  if (!user) return unauthorised();
  if (!isGoogleCalendarConfigured()) return NextResponse.json({ pushed: false, reason: "not_configured" });

  const body = (await request.json().catch(() => ({}))) as { appointmentId?: string; createMeet?: boolean; sendUpdates?: boolean; removeMeet?: boolean };
  if (!body.appointmentId) return NextResponse.json({ error: "appointmentId is required." }, { status: 400 });

  try {
    return NextResponse.json(await pushAppointment(body.appointmentId, user.id, { createMeet: Boolean(body.createMeet), sendUpdates: body.sendUpdates !== false, removeMeet: body.removeMeet === true }));
  } catch (error) {
    return errorResponse(error);
  }
}
