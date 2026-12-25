import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

/** POST (GitHub job, Bearer CRON_SECRET) { month, rows: [{ domain, list, rank }] }: Chrome popularity bands from the public CrUX top lists. */
export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { month?: string; rows?: { domain: string; list: string; rank: number | null }[] } | null;
  if (!body?.month || !/^\d{6}$/.test(body.month) || !Array.isArray(body.rows)) return NextResponse.json({ error: "Expected { month: 'YYYYMM', rows }" }, { status: 400 });
  const rows = body.rows.map((r) => ({ domain: r.domain, list: r.list, month: body.month!, rank: r.rank ?? null, loaded_at: new Date().toISOString() }));
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await supabaseAdmin.from("seo_popularity").upsert(rows.slice(i, i + 200), { onConflict: "domain,list,month" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ month: body.month, saved: rows.length });
}
