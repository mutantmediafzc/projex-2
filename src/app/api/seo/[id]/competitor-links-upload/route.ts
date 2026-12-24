import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { ruleVerdict } from "@/lib/linkSpam";
import { domainOf } from "@/lib/authorityIndex";

type Row = { domain: string; links: number; verdict: "spam" | "check" | "ok" };

/** POST { month, competitor, rows: [{ domain, links }] }: a competitor's linking websites (Bing "Backlinks To Any Site"), for the link gap. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data: auth } = token ? await supabaseAdmin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { month?: string; competitor?: string; rows?: { domain: string; links: number }[] } | null;
  if (!body?.month || !/^\d{4}-\d{2}$/.test(body.month) || !body.competitor || !Array.isArray(body.rows)) return NextResponse.json({ error: "Expected { month, competitor, rows }" }, { status: 400 });
  const competitor = domainOf(body.competitor);
  const rows: Row[] = body.rows
    .slice(0, 5000)
    .map((r) => ({ domain: domainOf(r.domain), links: Math.round(r.links) || 1 }))
    .filter((r) => r.domain && r.domain.includes(".") && r.domain !== competitor && !r.domain.endsWith(`.${competitor}`))
    .map((r) => ({ ...r, verdict: ruleVerdict(r.domain, r.links, []).verdict }));
  const { data: existing } = await supabaseAdmin.from("seo_monthly_data").select("data").eq("client_id", id).eq("month", `${body.month}-01`).eq("source", "competitor_links").maybeSingle();
  const competitors = { ...((existing?.data as { competitors?: Record<string, Row[]> } | null)?.competitors ?? {}), [competitor]: rows };
  await supabaseAdmin
    .from("seo_monthly_data")
    .upsert({ client_id: id, month: `${body.month}-01`, source: "competitor_links", data: { competitors }, error: null, fetched_at: new Date().toISOString() }, { onConflict: "client_id,month,source" });
  return NextResponse.json({ competitor, linkingDomains: rows.length });
}
