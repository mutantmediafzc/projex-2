import { NextRequest, NextResponse } from "next/server";
import { brandProfileForProject, brandProfilePrompt } from "@/lib/brandProfile";
import { askClaudeJson } from "@/lib/claudeJson";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { readWebsite } from "@/lib/siteReader";

export const maxDuration = 300;

// A picking job, so the faster, cheaper model is enough (the client-facing summary stays on Sonnet).
const MODEL = process.env.CLAUDE_SUGGEST_MODEL || "claude-haiku-5-5";

/** POST: Claude proposes about 40 tracked searches (English and Arabic), each mapped to the page that should rank, from the website and its real searches. */
export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    return await suggest(request, ctx);
  } catch (e) {
    console.error("suggest-tracked failed:", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not suggest keywords" }, { status: 500 });
  }
}

async function suggest(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data: auth } = token ? await supabaseAdmin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const brand = brandProfilePrompt(await brandProfileForProject(id).catch(() => null));

  const [{ data: settings }, { data: gsc }, { data: client }] = await Promise.all([
    supabaseAdmin.from("seo_report_settings").select("website, tracked_searches").eq("client_id", id).maybeSingle(),
    supabaseAdmin.from("seo_monthly_data").select("data").eq("client_id", id).eq("source", "gsc").is("error", null).order("month", { ascending: false }).limit(1).maybeSingle(),
    supabaseAdmin.from("social_projects").select("name, company:companies(name)").eq("id", id).maybeSingle(),
  ]);
  const company = (Array.isArray(client?.company) ? client?.company[0] : client?.company) as { name?: string } | null;
  const name = company?.name || (client?.name as string) || "the client";
  const data = gsc?.data as { terms?: { q: string; c: number; i: number; p: number }[]; pages?: { url: string; i: number }[] } | null;
  const terms = (data?.terms ?? []).sort((a, b) => b.i - a.i).slice(0, 400).map((t) => `${t.q} | ${t.i} impr | pos ${t.p}`);
  const pages = (data?.pages ?? []).sort((a, b) => b.i - a.i).slice(0, 80).map((p) => p.url);
  const site = settings?.website ? await readWebsite(settings.website as string) : null;
  if (!terms.length) return NextResponse.json({ error: "Create a report first so Cream has this client's Search Console searches." }, { status: 422 });

  const parsed = await askClaudeJson<{ searches?: { q: string; page?: string }[] }>({
    model: MODEL,
    max_tokens: 10000,
    system: [
      ...(brand ? [brand] : []),
      "You choose the searches an SEO agency tracks every month for a client: the money searches that bring enquiries, not the brand name.",
      "Pick about 40: every service the website shows the business offers, in English and in Arabic (roughly 25 English, 15 Arabic), each mapped to the one page on the site that should rank for it.",
      "Prefer real searches from the list given (exact wording as written), with real demand. Only add a search that is not in the list when a service has no real search yet. Never include the brand name or the domain.",
      "page must be a full URL from the pages or sitemap given.",
      'Return only JSON: { "searches": [{ "q": "...", "page": "https://..." }] }',
    ].join("\n"),
    messages: [{ role: "user", content: JSON.stringify({ business: name, website: settings?.website, websiteContent: site, pagesWithImpressions: pages, searches: terms, alreadyTracked: settings?.tracked_searches ?? [] }) }],
  });
  if (!parsed) return NextResponse.json({ error: "Claude's suggestions could not be read. Try again." }, { status: 502 });
  const have = new Set(((settings?.tracked_searches as { q: string }[] | null) ?? []).map((t) => t.q.toLowerCase()));
  const searches = (parsed.searches ?? []).filter((s) => s.q && !have.has(s.q.trim().toLowerCase())).map((s) => ({ q: s.q.trim(), page: s.page ?? "" }));
  return NextResponse.json({ searches: searches.slice(0, 50) });
}
