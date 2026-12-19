import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { GoogleCalendarError } from "@/lib/googleCalendar";

/** Returns the signed-in Cream user from the request's Bearer token. */
export async function requestUser(request: NextRequest) {
  const header = request.headers.get("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return null;
  const { data } = await supabaseAdmin.auth.getUser(token);
  return data.user ?? null;
}

export function unauthorised() {
  return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
}

export function errorResponse(error: unknown) {
  const status = error instanceof GoogleCalendarError ? error.status : 500;
  const message = error instanceof Error ? error.message : "Google Calendar request failed.";
  return NextResponse.json({ error: message }, { status: status >= 400 && status < 600 ? status : 500 });
}
