import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { findShareLink } from "@/lib/shareCalendar";

const VIDEO = /\.(mp4|mov|m4v|webm)(\?|$)/i;

/** Public: a client's shared content calendar for one month. Only client-safe fields are returned. */
export async function GET(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { link, error, status } = await findShareLink(token);
  if (!link) return NextResponse.json({ error }, { status });

  const monthParam = request.nextUrl.searchParams.get("month") ?? "";
  const match = /^(\d{4})-(\d{2})$/.exec(monthParam);
  const now = new Date();
  const year = match ? Number(match[1]) : now.getUTCFullYear();
  const month = match ? Number(match[2]) - 1 : now.getUTCMonth();
  const from = new Date(Date.UTC(year, month, 1)).toISOString();
  const to = new Date(Date.UTC(year, month + 1, 1)).toISOString();

  // ?all=1 returns every dated post (the list view); otherwise one month (the calendar view).
  const all = request.nextUrl.searchParams.get("all") === "1";
  let postsQuery = supabaseAdmin
    .from("social_posts")
    .select("id, scheduled_date, scheduled_time, subject, caption, content_type, platforms, image_asset_url, video_url, media_urls, workflow_status, first_comment")
    .eq("project_id", link.project_id)
    .not("scheduled_date", "is", null)
    .order("scheduled_date", { ascending: true })
    .limit(1000);
  if (!all) postsQuery = postsQuery.gte("scheduled_date", from).lt("scheduled_date", to);
  const [{ data: project }, { data: posts }] = await Promise.all([
    supabaseAdmin.from("social_projects").select("name, brand_color, company:companies(name, logo_url)").eq("id", link.project_id).maybeSingle(),
    postsQuery,
  ]);

  const ids = (posts ?? []).map((post) => post.id);
  const { data: feedback } = ids.length
    ? await supabaseAdmin.from("social_content_feedback").select("id, post_id, action, client_name, comment, created_at").in("post_id", ids).order("created_at", { ascending: false })
    : { data: [] };

  const company = Array.isArray(project?.company) ? project?.company[0] : project?.company;
  return NextResponse.json({
    project: { name: project?.name ?? "", brandColor: project?.brand_color ?? null, companyName: company?.name ?? null, logoUrl: company?.logo_url ?? null },
    expiresAt: link.expires_at,
    month: `${year}-${String(month + 1).padStart(2, "0")}`,
    posts: (posts ?? []).map((post) => ({
      ...post,
      // Only playable video files are shared; folder or page links are internal.
      video_url: post.video_url && VIDEO.test(post.video_url) ? post.video_url : null,
      media_urls: Array.isArray(post.media_urls) ? post.media_urls.filter((item: { url?: unknown }) => typeof item?.url === "string") : [],
    })),
    feedback: feedback ?? [],
  });
}
