import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyWaitingReports } from "@/lib/seoReportNotify";

type Row = { domain: string; hc_pos?: number; hc_val?: number; pr_pos?: number; pr_val?: number; n_hosts?: number | null };

/** POST (GitHub job, Bearer CRON_SECRET): { release, total, rows } from a Common Crawl domain ranks file. */
export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { release?: string; total?: number; rows?: Row[] } | null;
  if (!body?.release || !body.total || !Array.isArray(body.rows)) return NextResponse.json({ error: "Expected { release, total, rows }" }, { status: 400 });
  const rows = body.rows.map((r) => ({
    domain: r.domain,
    release: body.release!,
    release_total: body.total!,
    hc_pos: r.hc_pos ?? null,
    hc_val: r.hc_val ?? null,
    pr_pos: r.pr_pos ?? null,
    pr_val: r.pr_val ?? null,
    n_hosts: r.n_hosts ?? null,
    loaded_at: new Date().toISOString(),
  }));
  if (rows.length) {
    const { error } = await supabaseAdmin.from("seo_authority_ranks").upsert(rows, { onConflict: "domain,release" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  // Reports that were only waiting on this job can now tell the team they are ready.
  const notified = await notifyWaitingReports(new URL(request.url).origin).catch(() => 0);
  return NextResponse.json({ ok: true, release: body.release, saved: rows.length , notified });
}
