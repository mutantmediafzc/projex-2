import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { creamUser } from "@/lib/social/auth";
import { askClaudeJson } from "@/lib/claudeJson";
import { BRAND_PROFILE_FIELDS, type BrandProfile } from "@/lib/brandProfile";

export const maxDuration = 120;

const MODEL = process.env.CLAUDE_MODEL || "claude-haiku-5-5";

type Draft = Pick<BrandProfile, "tone" | "banned_words" | "audience" | "offers" | "key_messages" | "naming_rules" | "arabic_notes" | "ctas" | "hashtags" | "links">;

/**
 * POST: Claude drafts the brand profile from the company record, its brand briefing form, its calendars'
 * approved captions and its SEO & GEO strategy. Saved as a draft for the team to edit; never overwrites
 * fields someone has already filled in unless { replace: true } is sent.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await creamUser(request);
  if (!user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "Claude is not set up on the server yet." }, { status: 503 });
  const { id } = await params;
  const { replace } = (await request.json().catch(() => ({}))) as { replace?: boolean };

  const { data: company } = await supabaseAdmin
    .from("companies")
    .select("id, name, legal_name, website, industry, town, country, notes, ai_summary, social_instagram, social_facebook, social_tiktok, social_youtube, social_linkedin")
    .eq("id", id)
    .maybeSingle();
  if (!company) return NextResponse.json({ error: "Company not found." }, { status: 404 });

  const { data: calendars } = await supabaseAdmin.from("social_projects").select("id, service, name, calendar_name, description").eq("company_id", id);
  const ids = (calendars ?? []).map((c) => c.id as string);
  const name = String(company.name ?? "");
  const [posts, briefs, notes, strategies, existing] = await Promise.all([
    ids.length
      ? supabaseAdmin.from("social_posts").select("caption, content_type, platforms").in("project_id", ids).in("workflow_status", ["published", "for_publishing", "final_approval"]).not("caption", "is", null).order("scheduled_date", { ascending: false }).limit(30)
      : Promise.resolve({ data: [] }),
    name ? supabaseAdmin.from("brand_briefing_form_submissions").select("company, brand_brief, objectives, challenges, goals, service_requirements, question_answers").ilike("company", `%${name.slice(0, 40)}%`).order("created_at", { ascending: false }).limit(2) : Promise.resolve({ data: [] }),
    supabaseAdmin.from("company_notes").select("body").eq("company_id", id).order("created_at", { ascending: false }).limit(10),
    ids.length ? supabaseAdmin.from("seo_strategies").select("data").in("project_id", ids).order("month", { ascending: false }).limit(1) : Promise.resolve({ data: [] }),
    supabaseAdmin.from("company_brand_profiles").select(BRAND_PROFILE_FIELDS).eq("company_id", id).maybeSingle(),
  ]);

  const source = {
    company,
    calendars: calendars ?? [],
    recentCaptions: (posts.data ?? []).map((p) => ({ type: p.content_type, caption: String(p.caption).slice(0, 600) })),
    brandBriefingForm: briefs.data ?? [],
    notes: (notes.data ?? []).map((n) => String(n.body).slice(0, 600)),
    seoStrategy: (strategies.data ?? [])[0]?.data ?? null,
  };

  try {
    const draft = await askClaudeJson<Draft>({
      model: MODEL,
      max_tokens: 3000,
      system: [
        "You draft a client's brand profile for Mutant Media, a Dubai creative and growth agency. The team edits it after, and every AI feature in Cream follows it.",
        "Work only from the material provided. Where something is not supported by it, leave the field empty or the list empty rather than inventing it.",
        "British English. Never use em dashes. Short, specific, usable lines: no generic marketing phrases.",
        "naming_rules: how the client's name and products must be written (full names, capitalisation, what never to shorten), taken from how the material writes them.",
        "tone: two to three sentences on the voice the captions actually use.",
        "banned_words: words or phrases to avoid only if the material shows them to be off-brand; otherwise empty.",
        "arabic_notes: dialect, formality and fixed Arabic terms if Arabic appears in the material; otherwise empty.",
        "Return only JSON with keys: tone, banned_words[], audience, offers, key_messages[] (3 to 6), naming_rules, arabic_notes, ctas[], hashtags[], links[] (the client's own website and social links).",
      ].join("\n"),
      messages: [{ role: "user", content: `Material (JSON):\n${JSON.stringify(source).slice(0, 60000)}` }],
    });
    if (!draft) return NextResponse.json({ error: "The draft could not be read. Try again." }, { status: 502 });
    const prev = existing.data as BrandProfile | null;
    const pick = <K extends keyof Draft>(k: K): Draft[K] => {
      const before = prev?.[k];
      const filled = Array.isArray(before) ? before.length > 0 : Boolean(before && String(before).trim());
      return (!replace && filled ? before : draft[k]) as Draft[K];
    };
    const arr = (v: unknown) => (Array.isArray(v) ? v.map(String).map((s) => s.trim()).filter(Boolean) : []);
    const row = {
      company_id: id,
      tone: pick("tone") || null,
      banned_words: arr(pick("banned_words")),
      audience: pick("audience") || null,
      offers: pick("offers") || null,
      key_messages: arr(pick("key_messages")),
      naming_rules: pick("naming_rules") || null,
      arabic_notes: pick("arabic_notes") || null,
      ctas: arr(pick("ctas")),
      hashtags: arr(pick("hashtags")),
      links: arr(pick("links")),
      drafted_at: new Date().toISOString(),
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await supabaseAdmin.from("company_brand_profiles").upsert(row, { onConflict: "company_id" }).select(BRAND_PROFILE_FIELDS).single();
    if (error) throw new Error(error.message);
    return NextResponse.json({ profile: data });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not draft the profile." }, { status: 500 });
  }
}
