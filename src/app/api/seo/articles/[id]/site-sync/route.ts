import { NextRequest, NextResponse } from "next/server";
import { callerWithRole } from "@/lib/userRoleAccess";
import { syncArticle } from "@/lib/sitePublish";

/** After an article is saved: bring the client's website in line with it (Scheduled, Live or back to Draft). */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!(await callerWithRole(request))) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const { id } = await context.params;
  try {
    return NextResponse.json(await syncArticle(id));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't send it to the website." }, { status: 502 });
  }
}
