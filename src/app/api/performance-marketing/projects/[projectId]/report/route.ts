import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { callerWithRole } from "@/lib/userRoleAccess";
import { linkedFigures, linkedTotals } from "@/lib/ads/figures";
import type { AdLink } from "@/lib/ads/types";

export const maxDuration = 300;

/**
 * A client's monthly Performance Marketing report: every campaign that ran in the month, from its linked
 * Meta and Google Ads campaigns.
 *   GET ?month=YYYY-MM   the saved report, or the live figures when it hasn't been saved
 *   PUT { month, summary, next_steps, refresh? }   save it, freezing the month's figures
 */

const monthRange = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
};
const previousMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const dubaiToday = () => new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10);

type CampaignRow = { id: string; name: string; objective: string | null; start_date: string | null; end_date: string | null; currency: string; platform_budgets: { platform: string; amount: number }[]; ad_links: AdLink[] | null };

/** Every linked ad campaign once, merged per ad account. */
function mergeLinks(campaigns: CampaignRow[]) {
  const map = new Map<string, AdLink>();
  for (const c of campaigns)
    for (const link of c.ad_links ?? []) {
      const key = `${link.platform}:${link.account_id}`;
      const cur = map.get(key) ?? { ...link, campaigns: [] };
      for (const ad of link.campaigns) if (!cur.campaigns.some((x) => x.id === ad.id)) cur.campaigns.push(ad);
      map.set(key, cur);
    }
  return [...map.values()].filter((l) => l.campaigns.length);
}

async function figuresFor(projectId: string, month: string) {
  const range = monthRange(month);
  const to = range.to > dubaiToday() ? dubaiToday() : range.to;
  const { data, error } = await supabaseAdmin
    .from("marketing_campaigns")
    .select("id, name, objective, start_date, end_date, currency, platform_budgets, ad_links")
    .eq("project_id", projectId);
  if (error) throw new Error(error.message);
  // Campaigns that ran in the month and are linked to their ads.
  const running = ((data ?? []) as CampaignRow[]).filter(
    (c) => (c.ad_links ?? []).some((l) => l.campaigns.length) && (!c.start_date || c.start_date <= range.to) && (!c.end_date || c.end_date >= range.from),
  );
  if (!running.length) return null;
  const links = mergeLinks(running);
  const prev = monthRange(previousMonth(month));
  const [current, previous, perCampaign] = await Promise.all([
    linkedFigures(links, range.from, to),
    linkedFigures(links, prev.from, prev.to),
    Promise.all(running.map(async (c) => ({ c, totals: (await linkedTotals(c.ad_links ?? [], range.from, to)).totals }))),
  ]);
  return {
    month,
    from: range.from,
    to,
    current: { ...current, ads: current.ads.slice(0, 15) },
    previous: { totals: previous.totals },
    campaigns: perCampaign.map(({ c, totals }) => ({
      id: c.id,
      name: c.name,
      objective: c.objective,
      start_date: c.start_date,
      end_date: c.end_date,
      currency: c.currency,
      budget: (c.platform_budgets ?? []).reduce((s, b) => s + (Number(b.amount) || 0), 0),
      totals,
    })),
  };
}

export async function GET(request: NextRequest, context: { params: Promise<{ projectId: string }> }) {
  const caller = await callerWithRole(request);
  if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const { projectId } = await context.params;
  const month = request.nextUrl.searchParams.get("month") ?? "";
  const { data: saved } = await supabaseAdmin.from("client_ad_reports").select("month, figures, summary, next_steps, saved_at").eq("project_id", projectId).order("month", { ascending: false });
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ saved: saved ?? [] });
  const row = (saved ?? []).find((r) => r.month === month);
  if (row) return NextResponse.json({ saved: saved ?? [], report: row, live: false });
  try {
    return NextResponse.json({ saved: saved ?? [], report: { month, figures: await figuresFor(projectId, month), summary: "", next_steps: "", saved_at: null }, live: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't build the report." }, { status: 502 });
  }
}

export async function PUT(request: NextRequest, context: { params: Promise<{ projectId: string }> }) {
  const caller = await callerWithRole(request);
  if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const { projectId } = await context.params;
  const body = (await request.json().catch(() => ({}))) as { month?: string; summary?: string; next_steps?: string; refresh?: boolean };
  const month = body.month ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "Pick a month." }, { status: 400 });
  const { data: existing } = await supabaseAdmin.from("client_ad_reports").select("figures").eq("project_id", projectId).eq("month", month).maybeSingle();
  let figures = existing?.figures ?? null;
  try {
    if (!figures || body.refresh) figures = await figuresFor(projectId, month);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't read the figures." }, { status: 502 });
  }
  const { data, error } = await supabaseAdmin
    .from("client_ad_reports")
    .upsert(
      { project_id: projectId, month, figures: figures ?? {}, summary: (body.summary ?? "").trim(), next_steps: (body.next_steps ?? "").trim(), saved_by: caller.id, saved_at: new Date().toISOString() },
      { onConflict: "project_id,month" },
    )
    .select("month, figures, summary, next_steps, saved_at")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ report: data });
}
