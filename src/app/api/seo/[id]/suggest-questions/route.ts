import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const maxDuration = 120;

const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";

/** POST: Claude suggests 10 buyer questions (5 English, 5 Arabic) to ask AI assistants, from the client's real Search Console searches. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data: auth } = token ? await supabaseAdmin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;

  const [{ data: settings }, { data: gsc }, { data: client }] = await Promise.all([
    supabaseAdmin.from("seo_report_settings").select("website, competitors, ai_prompts").eq("client_id", id).maybeSingle(),
    supabaseAdmin.from("seo_monthly_data").select("data").eq("client_id", id).eq("source", "gsc").is("error", null).order("month", { ascending: false }).limit(1).maybeSingle(),
    supabaseAdmin.from("social_projects").select("name, company:companies(name)").eq("id", id).maybeSingle(),
  ]);
  const company = (Array.isArray(client?.company) ? client?.company[0] : client?.company) as { name?: string } | null;
  const name = company?.name || (client?.name as string) || "the client";
  const terms = ((gsc?.data as { terms?: { q: string; i: number }[] } | null)?.terms ?? [])
    .sort((a, b) => b.i - a.i)
    .slice(0, 120)
    .map((t) => t.q);
  if (!terms.length) return NextResponse.json({ error: "Pull a month of Search Console data first (create a report)." }, { status: 422 });

  const ai = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const res = await ai.messages.create({
    model: MODEL,
    max_tokens: 2000,
    system: [
      "You write the questions a potential customer would type into ChatGPT, Claude, Gemini or Copilot when looking for a business like this one in the UAE.",
      "Base them on the real Google searches given, grouped by service. Do not name the client or its competitors in the questions. Each question is natural, specific and ends with a question mark.",
      "Write exactly 10: 5 in English and 5 in Modern Standard Arabic as a Gulf buyer would write them. British English.",
      'Return only JSON: { "questions": ["..."] }',
    ].join("\n"),
    messages: [{ role: "user", content: JSON.stringify({ business: name, website: settings?.website, searches: terms, alreadyAsked: settings?.ai_prompts ?? [] }) }],
  });
  const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  try {
    const parsed = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as { questions?: string[] };
    const existing = new Set((settings?.ai_prompts as string[] | null) ?? []);
    return NextResponse.json({ questions: (parsed.questions ?? []).filter((q) => q && !existing.has(q)).slice(0, 10) });
  } catch {
    return NextResponse.json({ error: "Claude's suggestions could not be read. Try again." }, { status: 502 });
  }
}
