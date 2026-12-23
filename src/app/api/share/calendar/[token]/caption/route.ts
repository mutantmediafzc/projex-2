import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { findShareLink } from "@/lib/shareCalendar";
import { SERVICE_PATH, clientTeam, notifyUsers } from "@/lib/notify";
import { getNotificationSetting } from "@/lib/notificationSettingsServer";

/** Public: a client edits a post's caption from the shared calendar. The old caption is kept and the team is told. */
export async function POST(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { link, error, status } = await findShareLink(token);
  if (!link) return NextResponse.json({ error }, { status });

  const body = await request.json().catch(() => ({}));
  const postId = typeof body.postId === "string" ? body.postId : "";
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
  const caption = typeof body.caption === "string" ? body.caption.slice(0, 5000) : "";
  if (!postId) return NextResponse.json({ error: "Choose a post." }, { status: 400 });
  if (!name) return NextResponse.json({ error: "Add your name so the team knows who changed the caption." }, { status: 400 });
  if (!caption.trim()) return NextResponse.json({ error: "The caption can't be empty." }, { status: 400 });

  const { data: post } = await supabaseAdmin.from("social_posts").select("id, subject, caption, workflow_status").eq("id", postId).eq("project_id", link.project_id).maybeSingle();
  if (!post) return NextResponse.json({ error: "This post isn't part of the shared calendar." }, { status: 404 });
  if (post.workflow_status === "published") return NextResponse.json({ error: "This post is already live." }, { status: 400 });
  if ((post.caption ?? "") === caption) return NextResponse.json({ error: "The caption hasn't changed." }, { status: 400 });

  const { data: edit, error: insertError } = await supabaseAdmin
    .from("social_post_caption_edits")
    .insert({ post_id: postId, client_name: name, previous_caption: post.caption ?? null, new_caption: caption })
    .select("id, post_id, client_name, previous_caption, new_caption, created_at")
    .single();
  if (insertError) return NextResponse.json({ error: "Could not save the caption. Try again." }, { status: 500 });
  const { error: updateError } = await supabaseAdmin.from("social_posts").update({ caption }).eq("id", postId);
  if (updateError) return NextResponse.json({ error: "Could not save the caption. Try again." }, { status: 500 });

  // Same people as client replies (Notification settings: client feedback).
  const setting = await getNotificationSetting("client.feedback");
  if (setting.enabled) {
    const team = await clientTeam(link.project_id);
    if (team) {
      await notifyUsers([...(setting.audiences.includes("channel_owner") ? team.owners : []), ...(setting.audiences.includes("content_approvers") ? team.approvers : []), ...setting.user_ids], {
        name: "Social Media: Client edited a caption",
        content: `${name} (${team.name}) edited the caption of "${(post.subject as string | null) || "Untitled"}".`,
        source: "client_feedback",
        link: `${SERVICE_PATH.social}/${team.id}?open=${postId}`,
        createdByName: name,
        priority: "high",
      });
    }
  }

  return NextResponse.json({ edit, caption });
}
