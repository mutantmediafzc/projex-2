import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { creamUser } from "@/lib/social/auth";
import { rescheduleIfPast } from "@/lib/social/approval";
import { stageProblems, type StageKey } from "@/lib/postStageRules";

/** POST { postId }: a Super Admin approves the post internally, moving it to For Publishing. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await creamUser(request);
  if (!user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { data: me } = await supabaseAdmin.from("users").select("full_name, email, role").eq("id", user.id).maybeSingle();
  if (me?.role !== "super_admin") return NextResponse.json({ error: "Only a Super Admin can approve a post internally." }, { status: 403 });

  const { id } = await params;
  const { postId } = (await request.json().catch(() => ({}))) as { postId?: string };
  const { data: post } = await supabaseAdmin.from("social_posts").select("*").eq("id", postId ?? "").maybeSingle();
  if (!post || post.project_id !== id) return NextResponse.json({ error: "Post not found." }, { status: 404 });
  if (post.workflow_status === "for_publishing" || post.workflow_status === "published") return NextResponse.json({ error: "This post is already approved." }, { status: 400 });

  const media = Array.isArray(post.media_urls) ? post.media_urls : [];
  const problems = stageProblems(
    {
      scheduled_date: post.scheduled_date,
      content_type: post.content_type,
      post_type: post.post_type,
      platforms: post.platforms,
      subject: post.subject,
      caption: post.caption,
      requires_shoot: post.requires_shoot,
      shoot_status: post.shoot_status,
      raw_assets_link: post.raw_assets_link,
      has_creative: Boolean(post.image_asset_url || post.video_url || media.length),
      has_cover: Boolean(post.image_asset_url),
      boost_budget: 0,
    },
    "for_publishing" as StageKey,
    // Counted as already in For Publishing so the client-only rule doesn't apply to a Super Admin.
    "for_publishing" as StageKey,
  );
  if (problems.length) return NextResponse.json({ error: problems[0] }, { status: 400 });

  const name = (me.full_name as string | null) || (me.email as string | null) || "A Super Admin";
  await supabaseAdmin.from("social_posts").update({ workflow_status: "for_publishing" }).eq("id", post.id);
  await supabaseAdmin.from("social_post_history").insert({
    post_id: post.id,
    actor_name: name,
    event: "approved_internally",
    from_status: post.workflow_status,
    to_status: "for_publishing",
    detail: `Approved internally by ${name} (Super Admin)`,
  });
  const moved = await rescheduleIfPast(post.id as string);
  return NextResponse.json({ ok: true, rescheduled: moved });
}
