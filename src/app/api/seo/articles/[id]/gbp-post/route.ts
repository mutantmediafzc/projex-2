import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { callerWithRole } from "@/lib/userRoleAccess";
import { postToGbp } from "@/lib/google/businessProfile";

export const maxDuration = 60;

/** POST: posts the article's Google post to the client's Business Profile (chosen in SEO & GEO > Settings). */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!(await callerWithRole(request))) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const { id } = await context.params;
  const input = (await request.json().catch(() => ({}))) as { summary?: unknown };
  const { data: article } = await supabaseAdmin
    .from("website_blogs")
    .select("id, project_id, gbp_post, live_url, image_url, gbp_posted_at")
    .eq("id", id)
    .maybeSingle();
  if (!article) return NextResponse.json({ error: "Article not found." }, { status: 404 });
  if (article.gbp_posted_at) return NextResponse.json({ error: "This article is already on Google." }, { status: 409 });
  const summary = String(typeof input.summary === "string" ? input.summary : (article.gbp_post ?? "")).trim();
  if (!summary) return NextResponse.json({ error: "Write the Google post first." }, { status: 400 });
  if (summary.length > 1500) return NextResponse.json({ error: "Google allows 1,500 characters. Shorten the post." }, { status: 400 });
  if (!article.live_url) return NextResponse.json({ error: "The article has to be live on the website first, for the Learn more button." }, { status: 400 });
  if (!article.image_url) return NextResponse.json({ error: "Add the cover image first." }, { status: 400 });

  const { data: settings } = await supabaseAdmin.from("seo_report_settings").select("gbp_location").eq("client_id", article.project_id).maybeSingle();
  if (!settings?.gbp_location) return NextResponse.json({ error: "Choose the client's Google Business Profile in SEO & GEO > Settings first." }, { status: 400 });

  try {
    const post = await postToGbp(settings.gbp_location as string, {
      id: article.id as string,
      summary,
      url: article.live_url as string,
      image: article.image_url as string,
    });
    const values = { gbp_post: summary, gbp_posted_at: new Date().toISOString(), gbp_post_name: post.name, gbp_post_url: post.searchUrl ?? null };
    await supabaseAdmin.from("website_blogs").update(values).eq("id", id);
    return NextResponse.json({ ok: true, ...values, state: post.state ?? null });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Google didn't take the post." }, { status: 502 });
  }
}
