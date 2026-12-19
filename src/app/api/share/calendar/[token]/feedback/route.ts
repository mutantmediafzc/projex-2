import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { findShareLink } from "@/lib/shareCalendar";

/** Public: a client approves a post or asks for changes from the shared calendar. */
export async function POST(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { link, error, status } = await findShareLink(token);
  if (!link) return NextResponse.json({ error }, { status });

  const body = await request.json().catch(() => ({}));
  const blogId = typeof body.blogId === "string" ? body.blogId : "";
  const campaignId = typeof body.campaignId === "string" ? body.campaignId : "";
  const postId = typeof body.postId === "string" ? body.postId : "";
  const action = body.action === "approved" || body.action === "changes_requested" ? body.action : null;
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
  const comment = typeof body.comment === "string" ? body.comment.trim().slice(0, 2000) : "";
  if ((!postId && !blogId && !campaignId) || !action) return NextResponse.json({ error: "Choose approve or request changes." }, { status: 400 });
  if (!name) return NextResponse.json({ error: "Add your name so the team knows who replied." }, { status: 400 });
  if (action === "changes_requested" && !comment) return NextResponse.json({ error: "Tell the team what to change." }, { status: 400 });

  if (campaignId) {
    const { data: campaign } = await supabaseAdmin.from("email_campaigns").select("id").eq("id", campaignId).eq("project_id", link.project_id).neq("status", "draft").maybeSingle();
    if (!campaign) return NextResponse.json({ error: "This campaign isn't part of the shared calendar." }, { status: 404 });
    const { data, error: insertError } = await supabaseAdmin
      .from("social_content_feedback")
      .insert({ campaign_id: campaignId, action, client_name: name, comment: comment || null })
      .select("id, campaign_id, action, client_name, comment, created_at")
      .single();
    if (insertError) return NextResponse.json({ error: "Could not save your reply. Try again." }, { status: 500 });
    return NextResponse.json({ feedback: { ...data, blog_id: data.campaign_id } });
  }

  if (blogId) {
    const { data: article } = await supabaseAdmin.from("website_blogs").select("id").eq("id", blogId).eq("project_id", link.project_id).neq("status", "draft").maybeSingle();
    if (!article) return NextResponse.json({ error: "This article isn't part of the shared calendar." }, { status: 404 });
    const { data, error: insertError } = await supabaseAdmin
      .from("social_content_feedback")
      .insert({ blog_id: blogId, action, client_name: name, comment: comment || null })
      .select("id, blog_id, action, client_name, comment, created_at")
      .single();
    if (insertError) return NextResponse.json({ error: "Could not save your reply. Try again." }, { status: 500 });
    return NextResponse.json({ feedback: data });
  }

  const { data: post } = await supabaseAdmin.from("social_posts").select("id").eq("id", postId).eq("project_id", link.project_id).maybeSingle();
  if (!post) return NextResponse.json({ error: "This post isn't part of the shared calendar." }, { status: 404 });

  const { data, error: insertError } = await supabaseAdmin
    .from("social_content_feedback")
    .insert({ post_id: postId, action, client_name: name, comment: comment || null })
    .select("id, post_id, action, client_name, comment, created_at")
    .single();
  if (insertError) return NextResponse.json({ error: "Could not save your reply. Try again." }, { status: 500 });
  return NextResponse.json({ feedback: data });
}
