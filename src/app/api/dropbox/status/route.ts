import { NextRequest, NextResponse } from "next/server";
import { superAdminUser } from "@/lib/superAdmin";
import { disconnectDropbox, dropboxStatus } from "@/lib/dropboxServer";

/** GET: whether Cream's company Dropbox is connected, and as whom (Super Admins only). */
export async function GET(request: NextRequest) {
  if (!(await superAdminUser(request))) return NextResponse.json({ error: "Only Super Admins can see the company Dropbox." }, { status: 403 });
  return NextResponse.json(await dropboxStatus());
}

/** DELETE: disconnects the company Dropbox (Super Admins only). */
export async function DELETE(request: NextRequest) {
  if (!(await superAdminUser(request))) return NextResponse.json({ error: "Only Super Admins can disconnect the company Dropbox." }, { status: 403 });
  await disconnectDropbox();
  return NextResponse.json({ ok: true });
}
