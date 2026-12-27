import { NextRequest, NextResponse } from "next/server";
import { brandProfileForProject, brandProfilePrompt } from "@/lib/brandProfile";
import { askClaudeJson } from "@/lib/claudeJson";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { readWebsite } from "@/lib/siteReader";

export const maxDuration = 300;

// A picking job, so the faster, cheaper model is enough (the client-facing summary stays on Sonnet).
const MODEL = process.env.CLAUDE_SUGGEST_MODEL || "claude-haiku-5-5";

/**
 * POST: Claude suggests 10 buyer questions (5 English, 5 Arabic) to ask AI assistants, from everything Cream knows about the client:
 * the website, its Search Console searches (especially question-style ones), its tracked searches, the searches and pages
 * that AI answers cited, Google AI feature searches, and its competitors.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data: auth } = token ? await supabaseAdmin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const brand = brandProfilePrompt(await brandProfileForProject(id).catch(() => null));

  const latest = (source: string) =>
    supabaseAdmin.from("seo_monthly_data").select("data").eq("client_id", id).eq("source", source).is("error", null).order("month", { ascending: false }).limit(1).maybeSingle();
  const [{ data: settings }, { data: gsc }, { data: client }, { data: citations }, { data: gscAi }] = await Promise.all([
    supabaseAdmin.from("seo_report_settings").select("website, competitors, ai_prompts, tracked_searches").eq("client_id", id).maybeSingle(),
    supabaseAdmin.from("seo_monthly_data").select("data").eq("client_id", id).eq("source", "gsc").is("error", null).order("month", { ascending: false }).limit(1).maybeSingle(),
    supabaseAdmin.from("social_projects").select("name, company:companies(name)").eq("id", id).maybeSingle(),
    latest("ai_citations"),
    latest("gsc_ai"),
  ]);
  const company = (Array.isArray(client?.company) ? client?.company[0] : client?.company) as { name?: string } | null;
  const name = company?.name || (client?.name as string) || "the client";
  const allTerms = ((gsc?.data as { terms?: { q: string; i: number }[] } | null)?.terms ?? []).sort((a, b) => b.i - a.i);
  const terms = allTerms.slice(0, 120).map((t) => t.q);
  const QUESTION = /^(who|what|when|where|why|how|which|can|could|does|do|is|are|should|best|top|cost|price)\b|\?|(كيف|ما |ماذا|هل|متى|أين|لماذا|كم|أفضل|افضل|سعر|تكلفة)/i;
  const questionSearches = allTerms.filter((t) => QUESTION.test(t.q) || t.q.trim().split(/\s+/).length >= 6).slice(0, 60).map((t) => t.q);
  const cited = citations?.data as { pages?: { url: string; citations: number }[]; queries?: { q: string }[] } | null;
  const aiSearches = ((gscAi?.data as { queries?: { q: string; i: number }[] } | null)?.queries ?? []).slice(0, 40).map((t) => t.q);
  const site = settings?.website ? await readWebsite(settings.website as string) : null;
  if (!terms.length && !site?.headings.length && !site?.pages.length) return NextResponse.json({ error: "Add the website in Settings, or pull a month of Search Console data first." }, { status: 422 });

  const parsed = await askClaudeJson<{ questions?: string[] }>({
    model: MODEL,
    max_tokens: 2000,
    system: [
      ...(brand ? [brand] : []),
      "You write the questions a potential customer would type into ChatGPT, Claude, Gemini or Copilot when looking for a business like this one in the UAE.",
      "First read the website (title, description, headings and page addresses) to learn exactly which services and products the business offers and where.",
      "Then use the client's report data to see what buyers really ask: question-style Google searches, the tracked money searches, the searches that led AI answers to the site, the searches that showed it in Google's AI features, and the pages AI answers already cite. Favour the services that matter most in that data, and include a couple of questions where AI could recommend a competitor instead.",
      "Cover the main services, one question each where possible. Only ask about services the website shows the business offers.",
      "Do not name the client or its competitors in the questions. Each question is natural, specific and ends with a question mark.",
      "Write exactly 10: 5 in English and 5 in Modern Standard Arabic as a Gulf buyer would write them. British English.",
      'Return only JSON: { "questions": ["..."] }',
    ].join("\n"),
    messages: [{ role: "user", content: JSON.stringify({
          business: name,
          website: settings?.website,
          websiteContent: site,
          questionStyleSearches: questionSearches,
          topSearches: terms,
          trackedSearches: ((settings?.tracked_searches as { q: string }[] | null) ?? []).map((t) => t.q),
          searchesThatLedAIToTheSite: (cited?.queries ?? []).slice(0, 30).map((q) => q.q),
          searchesInGoogleAIFeatures: aiSearches,
          pagesAIAnswersCite: (cited?.pages ?? []).slice(0, 15).map((p) => p.url),
          competitors: settings?.competitors ?? [],
          alreadyAsked: settings?.ai_prompts ?? [],
        }) }],
  });
  if (!parsed) return NextResponse.json({ error: "Claude's suggestions could not be read. Try again." }, { status: 502 });
  const existing = new Set((settings?.ai_prompts as string[] | null) ?? []);
  return NextResponse.json({ questions: (parsed.questions ?? []).filter((q) => q && !existing.has(q)).slice(0, 10) });
}
