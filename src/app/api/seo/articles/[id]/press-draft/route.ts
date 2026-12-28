import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { callerWithRole } from "@/lib/userRoleAccess";
import { askClaudeTagged } from "@/lib/claudeJson";
import { htmlToText } from "@/lib/siteBlocks";
import { brandProfileForProject, brandProfilePrompt } from "@/lib/brandProfile";

const MODEL = process.env.CLAUDE_MODEL || "claude-haiku-5-5";

/** A press release version of an article, for EIN Presswire: headline, summary and body. */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  if (!(await callerWithRole(request)))
    return NextResponse.json(
      { error: "Please sign in again." },
      { status: 401 },
    );
  const { id } = await context.params;
  const { data: article } = await supabaseAdmin
    .from("website_blogs")
    .select("id, project_id, title, content, live_url")
    .eq("id", id)
    .maybeSingle();
  if (!article)
    return NextResponse.json({ error: "Article not found." }, { status: 404 });
  const text = htmlToText(article.content as string | null);
  if (!article.title || text.length < 200)
    return NextResponse.json(
      { error: "Write the English title and content first." },
      { status: 400 },
    );

  const { data: project } = await supabaseAdmin
    .from("social_projects")
    .select("company_id")
    .eq("id", article.project_id)
    .maybeSingle();
  const { data: companyRow } = project?.company_id
    ? await supabaseAdmin
        .from("companies")
        .select("name")
        .eq("id", project.company_id)
        .maybeSingle()
    : { data: null };
  const company = (companyRow?.name as string | undefined) ?? "";
  const brand = brandProfilePrompt(
    await brandProfileForProject(article.project_id as string),
  );
  try {
    const release = await askClaudeTagged(
      {
        model: MODEL,
        max_tokens: 4000,
        system: [
          "You turn a company's website article into a press release for EIN Presswire.",
          "British spelling. Never use em-dashes. Plain text only: no markdown, no hashtags, no emojis.",
          "headline: news-style, under 110 characters, names the company. summary: one or two sentences, under 250 characters.",
          "body: 350 to 600 words in the third person, separate paragraphs with a blank line. Open with the news angle, not with the city and date (EIN Presswire adds the dateline). Include one short quote attributed to a spokesperson of the company, without inventing a name or job title: write [Name, Job Title] for Mutant Media to fill in. End with a short About paragraph for the company using only facts in the article or brand rules.",
          "Only use facts that are in the article. Do not invent figures, prices, clients or claims.",
          company && `Company: ${company}`,
          brand && `Brand rules:\n${brand}`,
          "Reply with the three parts only, as <headline></headline>, <summary></summary> and <body></body>.",
        ]
          .filter(Boolean)
          .join("\n"),
        messages: [
          {
            role: "user",
            content: `Title: ${article.title}\nArticle link: ${article.live_url ?? "(not live yet)"}\n\nArticle:\n${text.slice(0, 12000)}`,
          },
        ],
      },
      ["headline", "summary", "body"] as const,
    );
    if (!release.headline || !release.body)
      return NextResponse.json(
        { error: "Claude didn't return a release. Try again." },
        { status: 502 },
      );
    await supabaseAdmin
      .from("website_blogs")
      .update({ press_release: release })
      .eq("id", id);
    return NextResponse.json({ release });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Couldn't write the release.",
      },
      { status: 502 },
    );
  }
}
