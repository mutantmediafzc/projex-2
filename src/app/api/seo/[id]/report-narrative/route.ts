import { NextRequest, NextResponse } from "next/server";
import { brandProfileForProject, brandProfilePrompt } from "@/lib/brandProfile";
import Anthropic from "@anthropic-ai/sdk";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { askClaudeJson } from "@/lib/claudeJson";
import { loadReport } from "@/lib/seoReportServer";

export const maxDuration = 300;

const MODEL = process.env.CLAUDE_MODEL || "claude-haiku-5-5";
const CHECK_MODEL = process.env.CLAUDE_CHECK_MODEL || "claude-haiku-5-5";

/** POST { month }: Claude drafts the report's written sections from the saved figures; the team edits them after. */
export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    return await write(request, ctx);
  } catch (e) {
    console.error("report-narrative failed:", e);
    const message = e instanceof Error ? e.message : "Could not write the summary";
    return NextResponse.json({ error: /credit balance is too low/i.test(message) ? "Cream's Claude API credit has run out. Top it up in the Claude Console (Plans & Billing), then try again." : message }, { status: 500 });
  }
}

async function write(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data: auth } = token ? await supabaseAdmin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const brand = brandProfilePrompt(await brandProfileForProject(id).catch(() => null));
  const { month, only } = (await request.json().catch(() => ({}))) as { month?: string; only?: string[] };
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "Pick the month." }, { status: 400 });

  const { model, clientName, domain } = await loadReport(id, month);
  if (!model.glance.impressions[1]) return NextResponse.json({ error: "Needs this month's Search Console data first (see the Search Console message above)." }, { status: 422 });
  const { allTerms, ...compact } = model;
  const links = compact.links ? { ...compact.links, domains: compact.links.domains.slice(0, 20) } : null;
  const cit = compact.citations;
  const citations = cit
    ? { total: cit.total, previousMonth: compact.citationsBefore?.total ?? null, daysWithCitations: cit.daily.filter((d) => d.citations > 0).length, topPages: (cit.pages ?? []).slice(0, 10), groundingQueries: (cit.queries ?? []).slice(0, 15) }
    : null;
  const linkGap = compact.linkGap ? { ...compact.linkGap, domains: compact.linkGap.domains.slice(0, 25) } : null;
  const facts = { client: clientName, domain, ...compact, citations, citationsBefore: null, linkGap, links, linksBefore: null, termSample: allTerms.slice(0, 60) };

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const NOTE_KEYS = ["citations", "deliverables", "search", "tracked", "sixMonths", "keywords", "pages", "traffic", "ai", "aiHealth", "health", "links", "competitors"];
  const onlyKeys = (only ?? []).filter((k) => NOTE_KEYS.includes(k));
  // Section notes get a roomier budget: a reply cut short at the limit is unreadable JSON (the "draft could not be read" error).
  const ask = (fix?: string[], maxTokens?: number) => client.messages.create({
    model: MODEL,
    max_tokens: maxTokens ?? (onlyKeys.length ? 4000 : 12000),
    system: [
      ...(brand ? [brand] : []),
      "You write the written sections of Mutant Media's monthly SEO & GEO report for a client. Mutant Media is a Dubai creative and growth agency.",
      "Use only the figures provided. Never invent numbers. Plain language a business owner understands. British English. Never use em dashes.",
      "Call Google searches \"keywords\" (keywords showing the site, new keywords, tracked keywords), never \"search terms\", so the wording matches the report's headings.",
      "Never name AI products, tools or data providers (no Claude, ChatGPT, Copilot, Bing, Gemini, Perplexity, Common Crawl, Semrush, Cream, GA4, Search Console). Say AI assistants, AI answers, AI search, Google's AI features, Google search and website analytics instead. \"citations\" means the number of times AI answers cited the site as a source.",
      "Each note is at most ONE short sentence, and only where something notable changed: name the figure and why it matters. Do not repeat what the section's table already shows. If nothing notable changed in a section, its note is an empty string.",
      ...(onlyKeys.length ? [] : ["AI visibility comes first. The summary, the bottom line, the first findings and the first two priorities lead with AI: the number of times AI answers cited the site (citations), the real questions people asked that showed the site (askedSearches, and aiQueries for searches in Google AI features), impressions and pages in Google AI features (ai), and whether AI answers name the client (aiAnswers, if present), before Google clicks and traffic. Where a source has no data, leave it out rather than guessing, and never mention tools, uploads or internal setup: the client reads this."]),
      onlyKeys.length ? "Never mention tools, uploads or internal setup: the client reads this." : "",
      "tracked lists the client's tracked money searches with last month's and this month's Google position (null = not showing). The tracked note names how many are in the top 10 and top 3 and the biggest moves.",
      ...(onlyKeys.length ? [] : ["authorityPlan is 5 specific actions to raise the Authority Index, each naming a real website from linkGap.domains (sites linking to competitors but not the client), or, if linkGap is empty, a named type of site relevant to the client's industry in the UAE. Each has action (what to do), target (the website or site type) and why (one sentence)."]),
      onlyKeys.length
        ? `Write ONLY these section notes, nothing else. Return only JSON: { "notes": { ${onlyKeys.map((k) => `"${k}": "..."`).join(", ")} } }.`
        : "Return only JSON with keys: summary (one paragraph, 3 to 4 sentences), bottomLine (2 to 3 sentences), notes { citations, deliverables, search, tracked, sixMonths, keywords, pages, traffic, ai, aiHealth, health, links, competitors }, findings [5 to 7 of { movement, direction: UP|DOWN|NEW|LEVEL|CHECK, found, impact }], priorities [exactly 5 of { title, detail }], authorityPlan [exactly 5 of { action, target, why }], focus (one sentence for next month).",
    ].filter(Boolean).join("\n"),
    messages: [
      {
        role: "user",
        content: `Report month ${month}. Figures (JSON):\n${JSON.stringify(facts)}${fix?.length ? `\n\nA check of your last draft found numbers that are not in the figures. Write it again and make sure none of these appear unless the figures support them:\n- ${fix.join("\n- ")}` : ""}`,
      },
    ],
  });
  const textOf = (response: Awaited<ReturnType<typeof ask>>) => response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  const read = (response: Awaited<ReturnType<typeof ask>>) => {
    const text = textOf(response);
    const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1).replace(/,\s*([}\]])/g, "$1");
    try {
      return JSON.parse(json) as unknown;
    } catch {
      console.error("Narrative unreadable", id, month, response.stop_reason, text.slice(0, 300));
      return null;
    }
  };
  // Last resort for section notes: pull each "key": "text" pair straight out of the reply, so a reply with extra
  // text, a missing wrapper or a cut-off tail still gives the notes that are complete.
  const pickNotes = (response: Awaited<ReturnType<typeof ask>>) => {
    const text = textOf(response);
    const found: Record<string, string> = {};
    for (const k of onlyKeys) {
      const m = text.match(new RegExp(`"${k}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`));
      if (!m) continue;
      try {
        found[k] = JSON.parse(`"${m[1]}"`) as string;
      } catch {
        found[k] = m[1];
      }
    }
    return Object.keys(found).length ? found : null;
  };
  // Fact check: every number in the draft must come from the figures. One rewrite if not; if numbers still fail, the report shows them to the team.
  const check = async (draft: unknown) => {
    // The fast model first; the main model if the fast one is unavailable or its reply can't be read.
    for (const model of [...new Set([CHECK_MODEL, MODEL])]) {
      try {
        const parsed = await askClaudeJson<{ problems?: string[] }>({
          model,
          max_tokens: 3000,
          system: [
            "You fact-check a monthly SEO report draft against the figures it was written from.",
            "A number in the draft is supported if it appears in the figures, or follows by simple arithmetic from figures for the same measure (a difference, a percentage change, a total, a count of listed items), allowing normal rounding.",
            "Ignore years, dates, months, the report period and numbers that are part of page addresses or search terms.",
            'Return only JSON: { "problems": ["<the unsupported number> in: <the sentence>"] } with an empty list if everything is supported.',
          ].join("\n"),
          messages: [{ role: "user", content: `Figures (JSON):\n${JSON.stringify(facts)}\n\nDraft (JSON):\n${JSON.stringify(draft)}` }],
        });
        if (parsed) return (parsed.problems ?? []).filter(Boolean).slice(0, 20);
      } catch (error) {
        console.error("Fact check failed with", model, error instanceof Error ? error.message : error);
      }
    }
    return null;
  };
  // One section refreshed: rewrite only that section's note and keep the rest of the summary (saves API credit).
  if (onlyKeys.length) {
    const { data: row } = await supabaseAdmin.from("seo_monthly_data").select("data").eq("client_id", id).eq("month", `${month}-01`).eq("source", "narrative").maybeSingle();
    const current = row?.data as (Record<string, unknown> & { notes?: Record<string, string>; problems?: string[]; checked?: boolean }) | undefined;
    if (current?.summary) {
      // The fast model sometimes drops the { "notes": ... } wrapper or returns something unreadable: accept the
      // section keys at the top level too, and ask once more before giving up.
      const notesOf = (raw: unknown) => {
        const obj = raw as Record<string, unknown> | null;
        if (!obj || typeof obj !== "object") return null;
        const inner = obj.notes && typeof obj.notes === "object" ? (obj.notes as Record<string, unknown>) : obj;
        return onlyKeys.some((k) => typeof inner[k] === "string") ? (inner as Record<string, string>) : null;
      };
      const first = await ask();
      let notes = notesOf(read(first)) ?? pickNotes(first);
      if (!notes) {
        const second = await ask();
        notes = notesOf(read(second)) ?? pickNotes(second);
      }
      if (!notes) {
        console.error("Section notes unreadable for", id, month, onlyKeys.join(","));
        return NextResponse.json({ error: "Claude's draft could not be read. Try again." }, { status: 502 });
      }
      const fresh = Object.fromEntries(onlyKeys.map((k) => [k, typeof notes[k] === "string" ? notes[k] : ""]));
      const found = await check({ notes: fresh });
      const merged = {
        ...current,
        notes: { ...(current.notes ?? {}), ...fresh },
        checked: Boolean(current.checked) && found !== null,
        problems: [...(current.problems ?? []), ...(found ?? [])].slice(0, 20),
      };
      await supabaseAdmin
        .from("seo_monthly_data")
        .upsert({ client_id: id, month: `${month}-01`, source: "narrative", data: merged, error: null, fetched_at: new Date().toISOString() }, { onConflict: "client_id,month,source" });
      return NextResponse.json({ narrative: merged });
    }
  }
  // One retry: a long month (many linking websites, findings) occasionally comes back cut short or malformed.
  const firstDraft = await ask();
  let narrative = read(firstDraft);
  // Cut short at the token limit: ask again with more room; otherwise one plain retry.
  if (!narrative) narrative = read(await ask(undefined, firstDraft.stop_reason === "max_tokens" ? 20000 : undefined));
  if (!narrative) return NextResponse.json({ error: "Claude's draft could not be read. Try again." }, { status: 502 });

  let problems = await check(narrative);
  if (problems?.length) {
    const rewrite = read(await ask(problems));
    if (rewrite) {
      narrative = rewrite;
      problems = await check(narrative);
    }
  }
  narrative = { ...(narrative as object), checked: problems !== null, problems: problems ?? [] };
  await supabaseAdmin
    .from("seo_monthly_data")
    .upsert({ client_id: id, month: `${month}-01`, source: "narrative", data: narrative as object, error: null, fetched_at: new Date().toISOString() }, { onConflict: "client_id,month,source" });
  return NextResponse.json({ narrative });
}
