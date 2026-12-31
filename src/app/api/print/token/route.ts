import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { creamUser } from "@/lib/social/auth";
import { calendarToken } from "@/lib/portal";

/** GET ?project=<social_projects id>: the client calendar's portal link token, for Cream's PDFs (team only). */
export async function GET(request: NextRequest) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const projectId = request.nextUrl.searchParams.get("project") ?? "";
  const { data: project } = await supabaseAdmin.from("social_projects").select("id").eq("id", projectId).maybeSingle();
  if (!project) return NextResponse.json({ error: "Client not found." }, { status: 404 });
  const token = await calendarToken(projectId);
  if (!token) return NextResponse.json({ error: "Could not prepare the PDF." }, { status: 500 });
  return NextResponse.json({ token });
}
