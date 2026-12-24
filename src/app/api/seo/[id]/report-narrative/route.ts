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
  const facts = { client: clientName, domain, ...compact, links, linksBefore: null, termSample: allTerms.slice(0, 60) };

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const ask = () => client.messages.create({
    model: MODEL,
    max_tokens: 10000,
    system: [
      "You write the written sections of Mutant Media's monthly SEO & GEO report for a client. Mutant Media is a Dubai creative and growth agency.",
      "Use only the figures provided. Never invent numbers. Plain language a business owner understands. British English. Never use em dashes.",
      "Each note is 2 to 3 sentences starting with what changed and why it matters, naming exact figures and search terms.",
      "Return only JSON with keys: summary (one paragraph, 3 to 4 sentences), bottomLine (2 to 3 sentences), notes { deliverables, search, sixMonths, keywords, pages, traffic, ai, aiHealth, health, links, competitors }, findings [5 to 7 of { movement, direction: UP|DOWN|NEW|LEVEL|CHECK, found, impact }], priorities [exactly 5 of { title, detail }], focus (one sentence for next month).",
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
