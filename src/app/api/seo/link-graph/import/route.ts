import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyWaitingReports } from "@/lib/seoReportNotify";

export const maxDuration = 120;

/** POST (GitHub job, Bearer CRON_SECRET) { release, sites: [{ domain, linking: [domain] }] }: linking websites from the web graph. */
export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { release?: string; sites?: { domain: string; linking: string[] }[] } | null;
  if (!body?.release || !Array.isArray(body.sites)) return NextResponse.json({ error: "Expected { release, sites }" }, { status: 400 });
  const rows = body.sites.map((s) => ({ release: body.release!, domain: s.domain, linking: [...new Set(s.linking)].slice(0, 20000), updated_at: new Date().toISOString() }));
  for (let i = 0; i < rows.length; i += 20) {
    const { error } = await supabaseAdmin.from("seo_link_graph").upsert(rows.slice(i, i + 20), { onConflict: "release,domain" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  // Reports that were only waiting on this job can now tell the team they are ready.
  const notified = await notifyWaitingReports(new URL(request.url).origin).catch(() => 0);
  return NextResponse.json({ release: body.release, saved: rows.length , notified });
}
