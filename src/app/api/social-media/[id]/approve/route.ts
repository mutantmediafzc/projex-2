import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { creamUser } from "@/lib/social/auth";
import { clientApprover, rescheduleIfPast } from "@/lib/social/approval";
import { stageProblems, type StageKey } from "@/lib/postStageRules";

/** POST { postId }: approves the post on the client's behalf (the Super Admin in the Client Approval role), moving it to Scheduled. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await creamUser(request);
  if (!user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const approver = await clientApprover(user.id, id);
  if (!approver.allowed) return NextResponse.json({ error: "Only the Super Admin assigned to this client's Client Approval role can approve on the client's behalf. With nobody assigned, only the client can approve." }, { status: 403 });

  // reschedule: false when the post is being marked Live (already posted) or isn't published automatically.
  const { postId, reschedule = true } = (await request.json().catch(() => ({}))) as { postId?: string; reschedule?: boolean };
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
    // Counted as already in Scheduled so the client-only rule doesn't apply to a Super Admin.
    "for_publishing" as StageKey,
  );
  if (problems.length) return NextResponse.json({ error: problems[0] }, { status: 400 });

  const name = approver.name;
  await supabaseAdmin.from("social_posts").update({ workflow_status: "for_publishing" }).eq("id", post.id);
  await supabaseAdmin.from("social_post_history").insert({
    post_id: post.id,
    actor_name: name,
    event: "approved_internally",
    from_status: post.workflow_status,
    to_status: "for_publishing",
    detail: `Approved by ${name} on behalf of the client`,
  });
  const moved = reschedule ? await rescheduleIfPast(post.id as string) : null;
  return NextResponse.json({ ok: true, rescheduled: moved });
}
