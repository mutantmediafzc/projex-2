import { NextRequest, NextResponse, after } from "next/server";

export const maxDuration = 300;
import { connectFromCode, getConnection, redirectUriFor, syncConnection, verifyState } from "@/lib/googleCalendar";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const back = new URL("/appointments", origin);

  if (searchParams.get("error")) {
    back.searchParams.set("google", "cancelled");
    return NextResponse.redirect(back);
  }

  const userId = verifyState(searchParams.get("state"));
  const code = searchParams.get("code");
  if (!userId || !code) {
    back.searchParams.set("google", "invalid");
    return NextResponse.redirect(back);
  }

  try {
    await connectFromCode(userId, code, redirectUriFor(origin));
    // Send the user straight back; the first (bigger) sync carries on in the background.
    after(async () => {
      const connection = await getConnection(userId);
      if (connection) await syncConnection(connection).catch(() => undefined);
    });
    back.searchParams.set("google", "connected");
  } catch {
    back.searchParams.set("google", "failed");
  }
  return NextResponse.redirect(back);
}
