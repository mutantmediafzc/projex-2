import { NextRequest, NextResponse } from "next/server";
import { creamUser } from "@/lib/social/auth";
import { dropboxStatus } from "@/lib/dropboxServer";

/** GET: whether Cream's Dropbox is connected, and as whom. */
export async function GET(request: NextRequest) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  return NextResponse.json(await dropboxStatus());
}
