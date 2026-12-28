import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { syncArticle } from "@/lib/sitePublish";
import { creamUser } from "@/lib/social/auth";
import { clientApprover } from "@/lib/social/approval";

/**
 * POST { articleId }: approves an SEO & GEO article or press release on the client's behalf (the client's
 * Client Approval team member, or a Super Admin). Recorded like a client approval from the shared calendar,
 * and the piece moves to Scheduled when it has a date and platforms.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await creamUser(request);
  if (!user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const approver = await clientApprover(user.id, id);
  if (!approver.allowed) return NextResponse.json({ error: "Only the Super Admin assigned to this client's Client Approval role can approve on the client's behalf. With nobody assigned, only the client can approve." }, { status: 403 });

  const { articleId } = (await request.json().catch(() => ({}))) as { articleId?: string };
  const { data: article } = await supabaseAdmin
    .from("website_blogs")
    .select("id, project_id, status, scheduled_date, platforms, title, content")
    .eq("id", articleId ?? "")
    .maybeSingle();
  if (!article || article.project_id !== id) return NextResponse.json({ error: "Article not found." }, { status: 404 });
  if (article.status === "scheduled" || article.status === "live") return NextResponse.json({ error: "This piece is already approved." }, { status: 400 });
  if (!(article.title as string | null)?.trim() || !(article.content as string | null)?.trim()) {
    return NextResponse.json({ error: "Write the English title and content first." }, { status: 400 });
  }

  const { error } = await supabaseAdmin
    .from("social_content_feedback")
    .insert({ blog_id: article.id, action: "approved", client_name: `${approver.name} (on behalf of the client)`, comment: null });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const ready = Boolean(article.scheduled_date) && ((article.platforms as string[] | null) ?? []).length > 0;
  if (ready) {
    await supabaseAdmin.from("website_blogs").update({ status: "scheduled", updated_at: new Date().toISOString() }).eq("id", article.id);
    // A connected website gets it straight away (it waits there until its date).
    await syncArticle(article.id as string).catch(() => null);
  }
  return NextResponse.json({ ok: true, status: ready ? "scheduled" : article.status });
}
