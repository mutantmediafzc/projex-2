import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { saveUploadedLinks } from "@/lib/seoMonthlyPull";

export const maxDuration = 120;

/** POST { month, source, rows: [{ domain, links }] }: linking domains from an uploaded export. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data: auth } = token ? await supabaseAdmin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { month?: string; source?: string; rows?: { domain: string; links: number }[] } | null;
  if (!body?.month || !/^\d{4}-\d{2}$/.test(body.month) || !Array.isArray(body.rows)) return NextResponse.json({ error: "Expected { month, rows }" }, { status: 400 });
  try {
    return NextResponse.json(await saveUploadedLinks(id, body.month, body.rows.slice(0, 5000), body.source || "Uploaded export"));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Upload failed" }, { status: 500 });
  }
}
