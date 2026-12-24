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
  const all = [...domains].filter(Boolean).sort();
  // Domains added since the last run (a new client or competitor) are loaded on the next daily run, without waiting for a new release.
  const have = async (table: string, release?: string | null) => {
    if (!release) return new Set<string>();
    const { data: rows } = await supabaseAdmin.from(table).select("domain").eq("release", release).in("domain", all);
    return new Set((rows ?? []).map((r) => r.domain as string));
  };
  const [ranked, linked] = await Promise.all([have("seo_authority_ranks", last?.release), have("seo_link_graph", links?.release)]);
  return NextResponse.json({
    latestRelease: last?.release ?? null,
    linksRelease: links?.release ?? null,
    domains: all,
    missingRanks: all.filter((d) => !ranked.has(d)),
    missingLinks: all.filter((d) => !linked.has(d)),
  });
}
