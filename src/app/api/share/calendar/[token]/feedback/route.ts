import { rescheduleIfPast } from "@/lib/social/approval";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { findShareLink } from "@/lib/shareCalendar";
import { SERVICE_LABEL, SERVICE_PATH, clientTeam, notifyUsers, type ClientService } from "@/lib/notify";
import { getNotificationSetting } from "@/lib/notificationSettingsServer";

/** Tells the people chosen in Notification settings (by default the channel owner and the content approvers) that the client replied. */
async function notifyReply(clientId: string, kind: ClientService, itemId: string, title: string, action: string, name: string, comment: string) {
  const setting = await getNotificationSetting("client.feedback");
  if (!setting.enabled) return;
  const team = await clientTeam(clientId);
  if (!team) return;
  const recipients = [
    ...(setting.audiences.includes("channel_owner") ? team.owners : []),
    ...(setting.audiences.includes("content_approvers") ? team.approvers : []),
    ...setting.user_ids,
  ];
  const approved = action === "approved";
  const noun = kind === "seo" ? "article" : kind === "email" ? "campaign" : "post";
  await notifyUsers(recipients, {
    name: `${SERVICE_LABEL[kind]}: Client ${approved ? "approved" : "asked for changes"}`,
    content: `${name} (${team.name}) ${approved ? "approved" : "asked for changes on"} the ${noun} "${title || "Untitled"}".${!approved && comment ? ` "${comment.slice(0, 300)}"` : ""}`,
    source: "client_feedback",
    link: `${SERVICE_PATH[kind]}/${team.id}?open=${itemId}`,
    createdByName: name,
    priority: approved ? "medium" : "high",
  });
}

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
    const { data: campaign } = await supabaseAdmin.from("email_campaigns").select("id, title").eq("id", campaignId).eq("project_id", link.project_id).neq("status", "draft").maybeSingle();
    if (!campaign) return NextResponse.json({ error: "This campaign isn't part of the shared calendar." }, { status: 404 });
    const { data, error: insertError } = await supabaseAdmin
      .from("social_content_feedback")
      .insert({ campaign_id: campaignId, action, client_name: name, comment: comment || null })
      .select("id, campaign_id, action, client_name, comment, created_at")
      .single();
    if (insertError) return NextResponse.json({ error: "Could not save your reply. Try again." }, { status: 500 });
    await notifyReply(link.project_id, "email", campaignId, campaign.title as string, action, name, comment);
    return NextResponse.json({ feedback: { ...data, blog_id: data.campaign_id } });
  }

  if (blogId) {
    const { data: article } = await supabaseAdmin.from("website_blogs").select("id, title").eq("id", blogId).eq("project_id", link.project_id).neq("status", "draft").maybeSingle();
    if (!article) return NextResponse.json({ error: "This article isn't part of the shared calendar." }, { status: 404 });
    const { data, error: insertError } = await supabaseAdmin
      .from("social_content_feedback")
      .insert({ blog_id: blogId, action, client_name: name, comment: comment || null })
      .select("id, blog_id, action, client_name, comment, created_at")
      .single();
    if (insertError) return NextResponse.json({ error: "Could not save your reply. Try again." }, { status: 500 });
    await notifyReply(link.project_id, "seo", blogId, article.title as string, action, name, comment);
    return NextResponse.json({ feedback: data });
  }

  const { data: post } = await supabaseAdmin.from("social_posts").select("id, subject, workflow_status, assigned_creative_ids").eq("id", postId).eq("project_id", link.project_id).maybeSingle();
  if (!post) return NextResponse.json({ error: "This post isn't part of the shared calendar." }, { status: 404 });

  const { data, error: insertError } = await supabaseAdmin
    .from("social_content_feedback")
    .insert({ post_id: postId, action, client_name: name, comment: comment || null })
    .select("id, post_id, action, client_name, comment, created_at")
    .single();
  if (insertError) return NextResponse.json({ error: "Could not save your reply. Try again." }, { status: 500 });
  // A client approval moves a post waiting on Client Approval straight to Scheduled.
  if (action === "approved" && post.workflow_status === "final_approval") {
    const { data: moved } = await supabaseAdmin.from("social_posts").update({ workflow_status: "for_publishing" }).eq("id", postId).eq("workflow_status", "final_approval").select("id");
    if (moved?.length) {
      await supabaseAdmin.from("social_post_history").insert({ post_id: postId, actor_name: name, event: "moved", from_status: "final_approval", to_status: "for_publishing", detail: "Moved automatically when the client approved" });
      // Approved after its date and time had passed: it goes out 5 minutes from now instead.
      await rescheduleIfPast(postId);
    }
  }
  // The client was told approving posts it automatically at its date and time, so approval ticks Publish automatically.
  if (action === "approved" && (post.workflow_status === "final_approval" || post.workflow_status === "for_publishing")) {
    await supabaseAdmin.from("social_posts").update({ auto_publish: true }).eq("id", postId).neq("workflow_status", "published");
  }

  // A change request goes to the post's designer and the account's Social Media and Content Creation people.
  if (action === "changes_requested") {
    const { data: account } = await supabaseAdmin.from("social_projects").select("id, name, creative_ids, social_media_specialist_ids, content_creator_ids, company:companies(name)").eq("id", link.project_id).maybeSingle();
    if (account) {
      const designers = ((post.assigned_creative_ids as string[] | null) ?? []).length ? (post.assigned_creative_ids as string[]) : ((account.creative_ids as string[] | null) ?? []).slice(0, 1);
      const company = Array.isArray(account.company) ? account.company[0] : account.company;
      const clientName = (company as { name?: string } | null)?.name || (account.name as string) || "Client";
      await notifyUsers([...designers, ...((account.social_media_specialist_ids as string[] | null) ?? []), ...((account.content_creator_ids as string[] | null) ?? [])], {
        name: "Social Media: Client asked for changes",
        content: `${name} (${clientName}) asked for changes on "${(post.subject as string | null) || "Untitled"}".${comment ? ` "${comment.slice(0, 300)}"` : ""}`,
        source: "client_feedback",
        link: `${SERVICE_PATH.social}/${account.id}?open=${postId}`,
        createdByName: name,
        priority: "high",
      });
    }
  }
  // Approvals follow Notification settings; change requests were sent above.
  if (action === "approved") await notifyReply(link.project_id, "social", postId, post.subject as string, action, name, comment);
  return NextResponse.json({ feedback: data });
}
