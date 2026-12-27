import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { creamUser } from "@/lib/social/auth";
import { removePost } from "@/lib/social/publisher";

/** POST { postId }: deletes the published post from Facebook and Instagram. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const { postId } = (await request.json().catch(() => ({}))) as { postId?: string };
  const { data: post } = await supabaseAdmin.from("social_posts").select("id, project_id").eq("id", postId ?? "").maybeSingle();
  if (!post || post.project_id !== id) return NextResponse.json({ error: "Post not found." }, { status: 404 });
  try {
    return NextResponse.json({ results: await removePost(post.id as string) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Removal failed" }, { status: 500 });
  }
}
