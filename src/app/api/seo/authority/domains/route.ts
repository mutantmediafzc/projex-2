import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { domainOf } from "@/lib/authorityIndex";

/** GET (GitHub job, Bearer CRON_SECRET): every client and competitor domain, and the release already loaded. */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const { data } = await supabaseAdmin.from("seo_report_settings").select("website, competitors");
  const domains = new Set<string>();
  for (const row of data ?? []) {
    if (row.website) domains.add(domainOf(row.website as string));
    for (const c of (row.competitors as string[]) ?? []) domains.add(domainOf(c));
  }
  const { data: last } = await supabaseAdmin.from("seo_authority_ranks").select("release").order("release", { ascending: false }).limit(1).maybeSingle();
  const { data: links } = await supabaseAdmin.from("seo_link_graph").select("release").order("release", { ascending: false }).limit(1).maybeSingle();
  return NextResponse.json({ latestRelease: last?.release ?? null, linksRelease: links?.release ?? null, domains: [...domains].filter(Boolean).sort() });
}
