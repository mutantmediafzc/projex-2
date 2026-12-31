import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { creamUser } from "@/lib/social/auth";
import { publishPost } from "@/lib/social/publisher";
import { approvedPostIds } from "@/lib/social/approval";

export const maxDuration = 300;

/** POST { postId }: publishes the post to its connected platforms now, retrying any that failed. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const { postId } = (await request.json().catch(() => ({}))) as { postId?: string };
  const { data: post } = await supabaseAdmin.from("social_posts").select("id, project_id, workflow_status, publish_results").eq("id", postId ?? "").maybeSingle();
  if (!post || post.project_id !== id) return NextResponse.json({ error: "Post not found." }, { status: 404 });
  // A post moved on to Live can still retry a platform that failed.
  const retrying = Object.values((post.publish_results as Record<string, { status?: string }> | null) ?? {}).some((r) => r.status === "failed" || r.status === "processing" || r.status === "retrying");
  if (post.workflow_status !== "for_publishing" && !(post.workflow_status === "published" && retrying)) return NextResponse.json({ error: "Only posts in Scheduled (approved by the client) can be published." }, { status: 400 });
  if (!(await approvedPostIds([post.id as string])).has(post.id as string)) {
    return NextResponse.json({ error: "This post hasn't been approved by the client or a Super Admin yet." }, { status: 400 });
  }
  try {
    return NextResponse.json(await publishPost(post.id as string, { retryFailed: true }));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Publishing failed" }, { status: 500 });
  }
}
