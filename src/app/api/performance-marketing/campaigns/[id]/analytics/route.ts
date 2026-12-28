import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { callerWithRole } from "@/lib/userRoleAccess";
import { campaignLinks, linkedFigures, linkedTotals } from "@/lib/ads/figures";
import { addTotals, emptyTotals, type AdLink, type AdPlatform, type Totals } from "@/lib/ads/types";

export const maxDuration = 120;

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const valid = (d: string | null) => Boolean(d && /^\d{4}-\d{2}-\d{2}$/.test(d));

/**
* GET ?from&to[&summary=1]  the campaign's figures from its linked Meta / Google Ads campaigns, with the previous period
 * PUT { links }   save which ad campaigns make up this campaign
 */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const caller = await callerWithRole(request);
  if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const { id } = await context.params;
  const from = request.nextUrl.searchParams.get("from");
  const to = request.nextUrl.searchParams.get("to");
  if (!valid(from) || !valid(to) || from! > to!) return NextResponse.json({ error: "Pick a date range." }, { status: 400 });
  const campaign = await campaignLinks(id);
  if (!campaign) return NextResponse.json({ error: "Campaign not found." }, { status: 404 });
  const links = (campaign.ad_links ?? []).filter((l) => l.campaigns?.length);
  if (!links.length) return NextResponse.json({ links: [], current: null, previous: null });

  // ?summary=1: totals only, for the campaign list.
  if (request.nextUrl.searchParams.get("summary")) return NextResponse.json({ links, ...(await linkedTotals(links, from!, to!)) });

  const start = Date.parse(`${from}T00:00:00Z`);
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - start) / DAY) + 1;
  const [current, previous] = await Promise.all([linkedFigures(links, from!, to!), linkedFigures(links, iso(start - days * DAY), iso(start - DAY))]);
  // Each platform's previous totals too, for the Meta and Google Ads views.
  const byPlatform: Partial<Record<AdPlatform, Totals>> = {};
  for (const l of previous.links) if (l.figures) byPlatform[l.link.platform] = addTotals(byPlatform[l.link.platform] ?? emptyTotals(), l.figures.totals);
  return NextResponse.json({ links, current, previous: { totals: previous.totals, byPlatform }, previousFrom: iso(start - days * DAY), previousTo: iso(start - DAY) });
}

export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const caller = await callerWithRole(request);
  if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as { links?: AdLink[] };
  const links = (Array.isArray(body.links) ? body.links : [])
    .filter((l) => (l.platform === "meta" || l.platform === "google") && l.account_id && Array.isArray(l.campaigns))
    .map((l) => ({
      platform: l.platform,
      account_id: String(l.account_id),
      account_name: String(l.account_name ?? ""),
      currency: l.currency ?? null,
      campaigns: l.campaigns.filter((c) => c && c.id).map((c) => ({ id: String(c.id), name: String(c.name ?? "") })),
    }));
  const { error } = await supabaseAdmin.from("marketing_campaigns").update({ ad_links: links }).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ links });
}
