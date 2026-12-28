import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { callerWithRole } from "@/lib/userRoleAccess";
import { campaignLinks, linkedFigures } from "@/lib/ads/figures";

export const maxDuration = 120;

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
/** Today in Dubai, so a month in progress stops at today. */
const dubaiToday = () => new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10);

/**
 * GET ?month=YYYY-MM   the saved report for the month, or the live figures when it hasn't been saved
 * PUT { month, summary, next_steps }   save the report, freezing the month's figures
 */
async function figuresFor(id: string, month: string) {
  const campaign = await campaignLinks(id);
  if (!campaign) throw new Error("Campaign not found.");
  const links = (campaign.ad_links ?? []).filter((l) => l.campaigns?.length);
  if (!links.length) return { campaign, figures: null };
  const range = monthRange(month);
  const to = range.to > dubaiToday() ? dubaiToday() : range.to;
  const prev = monthRange(previousMonth(month));
  const [current, previous] = await Promise.all([linkedFigures(links, range.from, to), linkedFigures(links, prev.from, prev.to)]);
  return {
    campaign,
    figures: { month, from: range.from, to, current: { ...current, ads: current.ads.slice(0, 12) }, previous: { totals: previous.totals } },
  };
}

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const caller = await callerWithRole(request);
  if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const { id } = await context.params;
  const month = request.nextUrl.searchParams.get("month") ?? "";
  const { data: saved } = await supabaseAdmin.from("campaign_reports").select("month, figures, summary, next_steps, saved_at").eq("campaign_id", id).order("month", { ascending: false });
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ saved: saved ?? [] });
  const row = (saved ?? []).find((r) => r.month === month);
  if (row) return NextResponse.json({ saved: saved ?? [], report: row, live: false });
  try {
    const { figures } = await figuresFor(id, month);
    return NextResponse.json({ saved: saved ?? [], report: { month, figures, summary: "", next_steps: "", saved_at: null }, live: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't build the report." }, { status: 502 });
  }
}

export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const caller = await callerWithRole(request);
  if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as { month?: string; summary?: string; next_steps?: string; refresh?: boolean };
  const month = body.month ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "Pick a month." }, { status: 400 });
  const { data: existing } = await supabaseAdmin.from("campaign_reports").select("figures").eq("campaign_id", id).eq("month", month).maybeSingle();
  let figures = existing?.figures ?? null;
  try {
    if (!figures || body.refresh) figures = (await figuresFor(id, month)).figures;
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't read the figures." }, { status: 502 });
  }
  const { data, error } = await supabaseAdmin
    .from("campaign_reports")
    .upsert(
      { campaign_id: id, month, figures: figures ?? {}, summary: (body.summary ?? "").trim(), next_steps: (body.next_steps ?? "").trim(), saved_by: caller.id, saved_at: new Date().toISOString() },
      { onConflict: "campaign_id,month" },
    )
    .select("month, figures, summary, next_steps, saved_at")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ report: data });
}
