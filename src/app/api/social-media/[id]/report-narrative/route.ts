import { NextRequest, NextResponse } from "next/server";
import { brandProfileForProject, brandProfilePrompt } from "@/lib/brandProfile";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { askClaudeJson } from "@/lib/claudeJson";
import { creamUser } from "@/lib/social/auth";
import { loadSocialReport } from "@/lib/socialReportServer";
import { PLATFORM_NAMES, SOCIAL_DELIVERABLES, socialReportTitle, type SocialNarrative } from "@/lib/socialStrategy";

export const maxDuration = 300;

const MODEL = process.env.CLAUDE_MODEL || "claude-haiku-5-5";

/** POST { month }: Claude drafts the social report's written sections from the saved figures; the team edits them after. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await creamUser(request);
  if (!user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const brand = brandProfilePrompt(await brandProfileForProject(id).catch(() => null));
  const { month } = (await request.json().catch(() => ({}))) as { month?: string };
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "Pick the month." }, { status: 400 });
  try {
    const r = await loadSocialReport(id, month);
    if (!r.current.some((row) => Object.keys(row.metrics ?? {}).length)) {
      return NextResponse.json({ error: "Pull this month's figures first (Refresh), then write the summary." }, { status: 422 });
    }
    const facts = {
      client: r.clientName,
      month,
      platforms: r.current.map((row) => ({
        platform: PLATFORM_NAMES[row.platform] ?? row.platform,
        thisMonth: row.metrics,
        lastMonth: r.previous.find((p) => p.platform === row.platform)?.metrics ?? null,
        topPosts: (row.top_posts ?? []).map((p) => ({ caption: p.caption.slice(0, 100), views: p.views, engagement: p.engagement })),
      })),
      targets: r.targets.map((t) => ({ platform: PLATFORM_NAMES[t.platform] ?? t.platform, metric: t.label, target: t.target, startedFrom: t.baseline })),
      competitors: r.competitors.length
        ? r.competitors.map((c) => ({ account: c.is_self ? `${r.clientName} (the client)` : (c.name ?? c.handle), platform: PLATFORM_NAMES[c.platform] ?? c.platform, ...c.metrics }))
        : null,
      deliverables: SOCIAL_DELIVERABLES.map((d) => ({ type: d.label, planned: r.deliverables.planned[d.key], published: r.deliverables.done[d.key] })),
    };
    const narrative = await askClaudeJson<SocialNarrative>({
      model: MODEL,
      max_tokens: 6000,
      system: [
      ...(brand ? [brand] : []),
        "You write the written sections of Mutant Media's monthly social media report for a client. Mutant Media is a Dubai creative and growth agency.",
        "Use only the figures provided. Never invent numbers. Plain language a business owner understands. British English. Never use em dashes.",
        "Views are the times content was seen; reach is unique accounts; engagement is likes, comments, shares and saves; net new followers is follows minus unfollows.",
        "Where competitors are given (public figures: followers, posts this month, average likes, comments and views per post, engagement rate per post), say plainly how the client compares and what competitors' best content suggests. Never call a competitor's figures the client's.",
        "Compare this month with last month and with the targets where given. Name the platform for every figure. Mention the best performing posts by what they were about.",
        "Never mention tools, data providers or internal setup: the client reads this.",
        "Return only JSON with keys: summary (one paragraph, 3 to 4 sentences), bottomLine (2 to 3 sentences), notes { platforms, deliverables, topPosts } (each at most one short sentence, empty string if nothing notable), findings [4 to 6 of { movement, direction: UP|DOWN|NEW|LEVEL|CHECK, found, impact }], priorities [exactly 5 of { title, detail }] for next month, focus (one sentence for next month).",
      ].join("\n"),
      messages: [{ role: "user", content: `Figures (JSON):\n${JSON.stringify(facts)}` }],
    });
    if (!narrative) return NextResponse.json({ error: "The draft could not be read. Try again." }, { status: 502 });
    const { error } = await supabaseAdmin.from("social_monthly_reports").upsert(
      { project_id: id, month: `${month}-01`, title: r.report?.title ?? socialReportTitle(r.clientName, month), status: r.report?.status ?? "draft", narrative, generated_at: new Date().toISOString(), updated_at: new Date().toISOString() },
      { onConflict: "project_id,month" },
    );
    if (error) throw new Error(error.message);
    return NextResponse.json({ narrative });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not write the summary" }, { status: 500 });
  }
}
