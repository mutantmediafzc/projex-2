import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { AiDaily, AiPage, AiQuery } from "@/lib/linksCsv";

type Saved = { daily: AiDaily[]; total: number; pages?: AiPage[]; queries?: AiQuery[] };

/**
 * POST { month, daily?, pages?, queries? }: Bing AI Performance exports (Microsoft Copilot and Bing citations).
 * Daily rows are filed under their own month, so a three-month chart export also fills the comparison months.
 * Pages and grounding queries are filed under the report month.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data: auth } = token ? await supabaseAdmin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { month?: string; daily?: AiDaily[]; pages?: AiPage[]; queries?: AiQuery[] } | null;
  if (!body?.month || !/^\d{4}-\d{2}$/.test(body.month)) return NextResponse.json({ error: "Expected { month }" }, { status: 400 });

  const byMonth = new Map<string, AiDaily[]>();
  for (const d of body.daily ?? []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) continue;
    const m = d.date.slice(0, 7);
    byMonth.set(m, [...(byMonth.get(m) ?? []), d]);
  }
  if (body.pages?.length || body.queries?.length) byMonth.set(body.month, byMonth.get(body.month) ?? []);

  const { data: existing } = await supabaseAdmin
    .from("seo_monthly_data")
    .select("month, data")
    .eq("client_id", id)
    .eq("source", "ai_citations")
    .in("month", [...byMonth.keys()].map((m) => `${m}-01`));
  const saved: Record<string, number> = {};
  for (const [m, rows] of byMonth) {
    const old = (existing ?? []).find((r) => (r.month as string).startsWith(m))?.data as Saved | undefined;
    const days = new Map((old?.daily ?? []).map((d) => [d.date, d]));
    for (const d of rows) days.set(d.date, d);
    const daily = [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
    const data: Saved = {
      daily,
      total: daily.reduce((s, d) => s + d.citations, 0),
      pages: m === body.month && body.pages?.length ? body.pages.slice(0, 500) : old?.pages,
      queries: m === body.month && body.queries?.length ? body.queries.slice(0, 500) : old?.queries,
    };
    await supabaseAdmin
      .from("seo_monthly_data")
      .upsert({ client_id: id, month: `${m}-01`, source: "ai_citations", data, error: null, fetched_at: new Date().toISOString() }, { onConflict: "client_id,month,source" });
    saved[m] = data.total;
  }
  return NextResponse.json({ saved });
}
