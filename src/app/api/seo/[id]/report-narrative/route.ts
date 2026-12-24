import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { loadReport } from "@/lib/seoReportServer";

export const maxDuration = 300;

const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";

/** POST { month }: Claude drafts the report's written sections from the saved figures; the team edits them after. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data: auth } = token ? await supabaseAdmin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const { month } = (await request.json().catch(() => ({}))) as { month?: string };
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "Pick the month." }, { status: 400 });

  const { model, clientName, domain } = await loadReport(id, month);
  if (!model.glance.impressions[1]) return NextResponse.json({ error: "Pull this month's data first." }, { status: 422 });
  const { allTerms, ...compact } = model;
  const links = compact.links ? { ...compact.links, domains: compact.links.domains.slice(0, 20) } : null;
  const cit = compact.citations;
  const citations = cit
    ? { total: cit.total, previousMonth: compact.citationsBefore?.total ?? null, daysWithCitations: cit.daily.filter((d) => d.citations > 0).length, topPages: (cit.pages ?? []).slice(0, 10), groundingQueries: (cit.queries ?? []).slice(0, 15) }
    : null;
  const linkGap = compact.linkGap ? { ...compact.linkGap, domains: compact.linkGap.domains.slice(0, 25) } : null;
  const facts = { client: clientName, domain, ...compact, citations, citationsBefore: null, linkGap, links, linksBefore: null, termSample: allTerms.slice(0, 60) };

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const ask = () => client.messages.create({
    model: MODEL,
    max_tokens: 10000,
    system: [
      "You write the written sections of Mutant Media's monthly SEO & GEO report for a client. Mutant Media is a Dubai creative and growth agency.",
      "Use only the figures provided. Never invent numbers. Plain language a business owner understands. British English. Never use em dashes.",
      "Never name AI products, tools or data providers (no Claude, ChatGPT, Copilot, Bing, Gemini, Perplexity, Common Crawl, Semrush, Cream, GA4, Search Console). Say AI assistants, AI answers, AI search, Google's AI features, Google search and website analytics instead. \"citations\" means the number of times AI answers cited the site as a source.",
      "Each note is 2 to 3 sentences starting with what changed and why it matters, naming exact figures and search terms.",
      "AI visibility comes first. The summary, the bottom line, the first findings and the first two priorities lead with AI: the number of times AI answers cited the site (citations), the real questions people asked that showed the site (askedSearches, and aiQueries for searches in Google AI features), impressions and pages in Google AI features (ai), and whether AI answers name the client (aiAnswers, if present), before Google clicks and traffic. Where a source has no data, leave it out rather than guessing, and never mention tools, uploads or internal setup: the client reads this.",
      "authorityPlan is 5 specific actions to raise the Authority Index, each naming a real website from linkGap.domains (sites linking to competitors but not the client), or, if linkGap is empty, a named type of site relevant to the client's industry in the UAE. Each has action (what to do), target (the website or site type) and why (one sentence).",
      "Return only JSON with keys: summary (one paragraph, 3 to 4 sentences), bottomLine (2 to 3 sentences), notes { citations, deliverables, search, sixMonths, keywords, pages, traffic, ai, aiHealth, health, links, competitors }, findings [5 to 7 of { movement, direction: UP|DOWN|NEW|LEVEL|CHECK, found, impact }], priorities [exactly 5 of { title, detail }], authorityPlan [exactly 5 of { action, target, why }], focus (one sentence for next month).",
    ].join("\n"),
    messages: [{ role: "user", content: `Report month ${month}. Figures (JSON):\n${JSON.stringify(facts)}` }],
  });
  const read = (response: Awaited<ReturnType<typeof ask>>) => {
    const text = response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1).replace(/,\s*([}\]])/g, "$1");
    try {
      return JSON.parse(json) as unknown;
    } catch {
      return null;
    }
  };
  // One retry: a long month (many linking websites, findings) occasionally comes back cut short or malformed.
  let narrative = read(await ask());
  if (!narrative) narrative = read(await ask());
  if (!narrative) return NextResponse.json({ error: "Claude's draft could not be read. Try again." }, { status: 502 });
  await supabaseAdmin
    .from("seo_monthly_data")
    .upsert({ client_id: id, month: `${month}-01`, source: "narrative", data: narrative as object, error: null, fetched_at: new Date().toISOString() }, { onConflict: "client_id,month,source" });
  return NextResponse.json({ narrative });
}
