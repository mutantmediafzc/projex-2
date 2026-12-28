import { NextRequest, NextResponse } from "next/server";
import { creamUser } from "@/lib/social/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isAiStyleSearch } from "@/lib/seo/aiStyle";
import { searchConsoleAiMonth, searchConsoleDevices, searchConsoleMonth } from "@/lib/google/searchConsole";
import { analyticsAiReferrals, analyticsDaily, analyticsMonth } from "@/lib/google/analytics";
import { intoBuckets, trendBuckets } from "@/lib/trendBuckets";

export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

async function safe<T>(run: () => Promise<T>): Promise<{ data: T | null; error: string | null }> {
  try {
    return { data: await run(), error: null };
  } catch (e) {
    return { data: null, error: e instanceof Error ? e.message : "Couldn't read the figures." };
  }
}

/** GET ?from=YYYY-MM-DD&to=YYYY-MM-DD: live Search Console and GA4 figures for the period and the same number of days before. */
export async function GET(request: NextRequest, { params }: Params) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const from = request.nextUrl.searchParams.get("from") ?? "";
  const to = request.nextUrl.searchParams.get("to") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
    return NextResponse.json({ error: "Pick a start and end date." }, { status: 400 });
  }
  const start = Date.parse(`${from}T00:00:00Z`);
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - start) / DAY) + 1;
  if (days > 500) return NextResponse.json({ error: "Pick a period of 16 months or less." }, { status: 400 });
  const prevFrom = iso(start - days * DAY);
  const prevTo = iso(start - DAY);

  const { data: settings } = await supabaseAdmin.from("seo_report_settings").select("gsc_property, ga4_property_id, ga4_event_map").eq("client_id", id).maybeSingle();
  const gsc = (settings?.gsc_property as string | null) ?? null;
  const ga4 = settings?.ga4_property_id ? String(settings.ga4_property_id) : null;
  const eventMap = (settings?.ga4_event_map as Record<string, string[]> | null) ?? {};
  const none = <T,>() => Promise.resolve({ data: null as T | null, error: null as string | null });

  const [search, searchPrev, ai, aiPrev, traffic, trafficPrev, daily, referrals, referralsPrev, devices] = await Promise.all([
    gsc ? safe(() => searchConsoleMonth(gsc, from, to)) : none<Awaited<ReturnType<typeof searchConsoleMonth>>>(),
    gsc ? safe(() => searchConsoleMonth(gsc, prevFrom, prevTo)) : none<Awaited<ReturnType<typeof searchConsoleMonth>>>(),
    gsc ? safe(() => searchConsoleAiMonth(gsc, from, to)) : none<Awaited<ReturnType<typeof searchConsoleAiMonth>>>(),
    gsc ? safe(() => searchConsoleAiMonth(gsc, prevFrom, prevTo)) : none<Awaited<ReturnType<typeof searchConsoleAiMonth>>>(),
    ga4 ? safe(() => analyticsMonth(ga4, from, to, eventMap)) : none<Awaited<ReturnType<typeof analyticsMonth>>>(),
    ga4 ? safe(() => analyticsMonth(ga4, prevFrom, prevTo, eventMap)) : none<Awaited<ReturnType<typeof analyticsMonth>>>(),
    ga4 ? safe(() => analyticsDaily(ga4, from, to)) : none<Awaited<ReturnType<typeof analyticsDaily>>>(),
    ga4 ? safe(() => analyticsAiReferrals(ga4, from, to)) : none<Awaited<ReturnType<typeof analyticsAiReferrals>>>(),
    ga4 ? safe(() => analyticsAiReferrals(ga4, prevFrom, prevTo)) : none<Awaited<ReturnType<typeof analyticsAiReferrals>>>(),
    gsc ? safe(() => searchConsoleDevices(gsc, from, to)) : none<Awaited<ReturnType<typeof searchConsoleDevices>>>(),
  ]);

  const list = trendBuckets(from, to);
  const gscDaily = search.data?.daily ?? [];
  const sum = (rows: { sessions: number }[] | null | undefined) => (rows ?? []).reduce((s, r) => s + r.sessions, 0);
  const brief = (s: typeof search.data) =>
    s && {
      totals: s.totals,
      counts: s.counts,
    };

  return NextResponse.json({
    connected: { gsc: Boolean(gsc), ga4: Boolean(ga4) },
    from,
    to,
    previousFrom: prevFrom,
    previousTo: prevTo,
    errors: [search.error, ai.error, traffic.error, daily.error].filter(Boolean),
    current: {
      search: brief(search.data),
      ai: ai.data?.totals ?? null,
      traffic: traffic.data && { totals: traffic.data.totals, leads: traffic.data.leads, websiteClicks: traffic.data.websiteClicks, channels: traffic.data.channels.slice(0, 8) },
      aiReferrals: referrals.data ? { total: sum(referrals.data), sources: referrals.data.slice(0, 8) } : null,
      // Search Console's own tables: the top 1,000 rows each, as its Performance report shows.
      terms: (search.data?.terms ?? []).sort((a, b) => b.c - a.c || b.i - a.i).slice(0, 1000),
      pages: (search.data?.pages ?? []).sort((a, b) => b.c - a.c || b.i - a.i).slice(0, 1000),
      countries: (search.data?.countries ?? []).sort((a, b) => b.c - a.c || b.i - a.i),
      devices: (devices.data ?? []).sort((a, b) => b.c - a.c || b.i - a.i),
      daily: gscDaily,
      aiPages: (ai.data?.pages ?? []).sort((a, b) => b.i - a.i).slice(0, 1000),
      // Google AI Overviews and AI Mode, in the same shape as the search tables.
      aiDevices: (ai.data?.devices ?? []).sort((a, b) => b.c - a.c || b.i - a.i),
      aiCountries: (ai.data?.countries ?? []).sort((a, b) => b.c - a.c || b.i - a.i),
      aiDaily: ai.data?.daily ?? [],
      // Long or question-style searches: where AI Mode prompts show up in Google's query data.
      aiStyle: (search.data?.terms ?? []).filter((t) => isAiStyleSearch(t.q)).sort((a, b) => b.i - a.i || b.c - a.c).slice(0, 2000),
    },
    previous: {
      search: brief(searchPrev.data),
      ai: aiPrev.data?.totals ?? null,
      traffic: trafficPrev.data && { totals: trafficPrev.data.totals, leads: trafficPrev.data.leads, websiteClicks: trafficPrev.data.websiteClicks },
      aiReferrals: referralsPrev.data ? { total: sum(referralsPrev.data) } : null,
      // For Insights: what moved between the two periods.
      terms: (searchPrev.data?.terms ?? []).sort((a, b) => b.i - a.i).slice(0, 1500),
      pages: (searchPrev.data?.pages ?? []).sort((a, b) => b.i - a.i).slice(0, 1000),
    },
    series: {
      buckets: list,
      clicks: gsc ? intoBuckets(list, gscDaily.map((r) => ({ d: String(r.d), v: r.c }))) : null,
      impressions: gsc ? intoBuckets(list, gscDaily.map((r) => ({ d: String(r.d), v: r.i }))) : null,
      sessions: daily.data ? intoBuckets(list, daily.data.map((r) => ({ d: r.d, v: r.sessions }))) : null,
    },
  });
}
