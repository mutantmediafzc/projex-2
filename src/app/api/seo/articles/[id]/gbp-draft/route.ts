import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { callerWithRole } from "@/lib/userRoleAccess";
import { askClaudeTagged } from "@/lib/claudeJson";
import { htmlToText, slugify } from "@/lib/siteBlocks";
import { brandProfileForProject, brandProfilePrompt } from "@/lib/brandProfile";

const MODEL = process.env.CLAUDE_MODEL || "claude-haiku-5-5";

/** A Google Business Profile post for an article: a shorter English version that points to the article. */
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
    .select("id, project_id, title, content, live_url, site_slug")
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

  // The article's link: live link, or where it will be on a connected site.
  let link = (article.live_url as string | null) ?? null;
  if (!link) {
    const { data: connection } = await supabaseAdmin
      .from("seo_site_connections")
      .select("site_url")
      .eq("project_id", article.project_id)
      .maybeSingle();
    if (connection?.site_url)
      link = `${connection.site_url}/insights/${(article.site_slug as string | null) || slugify(article.title as string)}`;
  }

  const brand = brandProfilePrompt(
    await brandProfileForProject(article.project_id as string),
  );
  try {
    const draft = await askClaudeTagged(
      {
        model: MODEL,
        max_tokens: 2000,
        system: [
          "You write Google Business Profile posts for a business, from one of its website articles.",
          "British spelling. Never use em-dashes. Plain text only: no markdown, no hashtags, no emojis, no bullet characters.",
          "Between 600 and 1,200 characters (Google allows 1,500). Open with the article's main answer or most useful point, give two or three concrete facts from the article, then one line inviting the reader to read the full article.",
          "Only use facts that are in the article. Do not invent figures, prices or claims. Do not include the link itself; it is added as the post's button.",
          brand && `Brand rules:\n${brand}`,
          "Reply with the post only, inside <post></post>.",
        ]
          .filter(Boolean)
          .join("\n"),
        messages: [
          {
            role: "user",
            content: `Title: ${article.title}\n\nArticle:\n${text.slice(0, 12000)}`,
          },
        ],
      },
      ["post"] as const,
    );
    const post = draft.post;
    if (!post)
      return NextResponse.json(
        { error: "Claude didn't return a post. Try again." },
        { status: 502 },
      );
    await supabaseAdmin
      .from("website_blogs")
      .update({ gbp_post: post })
      .eq("id", id);
    return NextResponse.json({ post, link });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Couldn't write the post.",
      },
      { status: 502 },
    );
  }
}
