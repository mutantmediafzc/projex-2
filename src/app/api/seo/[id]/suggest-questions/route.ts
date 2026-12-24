import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const maxDuration = 120;

const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";

const strip = (html: string) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;|&#160;/g, " ").replace(/\s+/g, " ").trim();

async function get(url: string) {
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; CreamBot/1.0)" }, redirect: "follow", signal: AbortSignal.timeout(8000) });
  return res.ok ? res.text() : "";
}

/** What the client's website says it does: page title, description, headings and the page addresses in its sitemap. */
async function readWebsite(website: string) {
  const home = website.startsWith("http") ? website : `https://${website}`;
  const out: { title?: string; description?: string; headings: string[]; pages: string[] } = { headings: [], pages: [] };
  try {
    const html = await get(home);
    out.title = strip(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
    out.description = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)/i)?.[1] ?? "";
    out.headings = [...html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)].map((m) => strip(m[1])).filter((t) => t && t.length < 140).slice(0, 40);
  } catch {}
  try {
    let xml = await get(new URL("/sitemap.xml", home).toString());
    const child = xml.includes("<sitemapindex") ? xml.match(/<loc>([^<]+)<\/loc>/i)?.[1] : null;
    if (child) xml = await get(child.trim());
    out.pages = [...xml.matchAll(/<loc>([^<]+)<\/loc>/gi)]
      .map((m) => {
        try {
          return decodeURIComponent(new URL(m[1].trim()).pathname).replace(/\/$/, "");
        } catch {
          return "";
        }
      })
      .filter(Boolean)
      .slice(0, 120);
  } catch {}
  return out;
}

/** POST: Claude reads the client's website and real Search Console searches, then suggests 10 buyer questions (5 English, 5 Arabic) to ask AI assistants. */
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
  const site = settings?.website ? await readWebsite(settings.website as string) : null;
  if (!terms.length && !site?.headings.length && !site?.pages.length) return NextResponse.json({ error: "Add the website in Settings, or pull a month of Search Console data first." }, { status: 422 });

  const ai = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const res = await ai.messages.create({
    model: MODEL,
    max_tokens: 2000,
    system: [
      "You write the questions a potential customer would type into ChatGPT, Claude, Gemini or Copilot when looking for a business like this one in the UAE.",
      "First read the website (title, description, headings and page addresses) to learn exactly which services and products the business offers and where. Then use the real Google searches to see how buyers phrase things. Cover the main services, one question each where possible. Only ask about services the website shows the business offers.",
      "Do not name the client or its competitors in the questions. Each question is natural, specific and ends with a question mark.",
      "Write exactly 10: 5 in English and 5 in Modern Standard Arabic as a Gulf buyer would write them. British English.",
      'Return only JSON: { "questions": ["..."] }',
    ].join("\n"),
    messages: [{ role: "user", content: JSON.stringify({ business: name, website: settings?.website, websiteContent: site, searches: terms, alreadyAsked: settings?.ai_prompts ?? [] }) }],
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
