import { NextRequest, NextResponse } from "next/server";
import { disconnect } from "@/lib/googleCalendar";
import { errorResponse, requestUser, unauthorised } from "../auth";

export async function POST(request: NextRequest) {
  const user = await requestUser(request);
  if (!user) return unauthorised();
  try {
    await disconnect(user.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
