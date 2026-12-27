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

  const { data: owner } = await supabaseAdmin.from("social_projects").select("service").eq("id", link.project_id).maybeSingle();
  if (owner?.service === "seo") return articlesResponse(link.project_id, link.expires_at, year, month);
  if (owner?.service === "email") return campaignsResponse(link.project_id, link.expires_at, year, month);

  // ?all=1 returns every dated post (the list view); otherwise one month (the calendar view).
  const all = request.nextUrl.searchParams.get("all") === "1";
  let postsQuery = supabaseAdmin
    .from("social_posts")
    .select("id, scheduled_date, scheduled_time, subject, caption, content_type, platforms, image_asset_url, video_url, media_urls, workflow_status, first_comment, platform_captions")
    .eq("project_id", link.project_id)
    .not("scheduled_date", "is", null)
    .order("scheduled_date", { ascending: true })
    .limit(1000);
  if (!all) postsQuery = postsQuery.gte("scheduled_date", from).lt("scheduled_date", to);
  const [{ data: project }, { data: posts }] = await Promise.all([
    supabaseAdmin.from("social_projects").select("name, calendar_name, brand_color, company:companies(name, logo_url)").eq("id", link.project_id).maybeSingle(),
    postsQuery,
  ]);

  const ids = (posts ?? []).map((post) => post.id);
  const { data: feedback } = ids.length
    ? await supabaseAdmin.from("social_content_feedback").select("id, post_id, action, client_name, comment, created_at").in("post_id", ids).order("created_at", { ascending: false })
    : { data: [] };
  const { data: captionEdits } = ids.length
    ? await supabaseAdmin.from("social_post_caption_edits").select("id, post_id, client_name, created_at").in("post_id", ids).order("created_at", { ascending: false })
    : { data: [] };

  const company = Array.isArray(project?.company) ? project?.company[0] : project?.company;
  return NextResponse.json({
    project: { name: project?.calendar_name?.trim() || project?.name || "", brandColor: project?.brand_color ?? null, companyName: project?.calendar_name?.trim() || company?.name || null, logoUrl: company?.logo_url ?? null },
    expiresAt: link.expires_at,
    month: `${year}-${String(month + 1).padStart(2, "0")}`,
    posts: (posts ?? []).map((post) => ({
      ...post,
      // Only playable video files are shared; folder or page links are internal.
      video_url: post.video_url && VIDEO.test(post.video_url) ? post.video_url : null,
      media_urls: Array.isArray(post.media_urls) ? post.media_urls.filter((item: { url?: unknown }) => typeof item?.url === "string") : [],
    })),
    feedback: feedback ?? [],
    captionEdits: captionEdits ?? [],
  });
}

/** SEO & GEO clients share their articles instead of posts. Drafts stay internal. */
async function articlesResponse(projectId: string, expiresAt: string | null, year: number, month: number) {
  const key = `${year}-${String(month + 1).padStart(2, "0")}`;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const [{ data: project }, { data: articles }] = await Promise.all([
    supabaseAdmin.from("social_projects").select("name, calendar_name, brand_color, company:companies(name, logo_url)").eq("id", projectId).maybeSingle(),
    supabaseAdmin
      .from("website_blogs")
      .select("id, scheduled_date, scheduled_time, title, title_ar, content, content_ar, faqs, faqs_ar, image_url, content_type, platforms, status")
      .eq("project_id", projectId)
      .neq("status", "draft")
      .gte("scheduled_date", `${key}-01`)
      .lte("scheduled_date", `${key}-${String(last).padStart(2, "0")}`)
      .order("scheduled_date", { ascending: true })
      .limit(500),
  ]);
  const ids = (articles ?? []).map((article) => article.id);
  const { data: feedback } = ids.length
    ? await supabaseAdmin.from("social_content_feedback").select("id, blog_id, action, client_name, comment, created_at").in("blog_id", ids).order("created_at", { ascending: false })
    : { data: [] };
  const company = Array.isArray(project?.company) ? project?.company[0] : project?.company;
  return NextResponse.json({
    kind: "seo",
    project: { name: project?.calendar_name?.trim() || project?.name || "", brandColor: project?.brand_color ?? null, companyName: project?.calendar_name?.trim() || company?.name || null, logoUrl: company?.logo_url ?? null },
    expiresAt,
    month: key,
    articles: articles ?? [],
    feedback: feedback ?? [],
  });
}

/** Email & WhatsApp clients share their campaigns. Drafts stay internal. */
async function campaignsResponse(projectId: string, expiresAt: string | null, year: number, month: number) {
  const key = `${year}-${String(month + 1).padStart(2, "0")}`;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const [{ data: project }, { data: campaigns }] = await Promise.all([
    supabaseAdmin.from("social_projects").select("name, calendar_name, brand_color, company:companies(name, logo_url)").eq("id", projectId).maybeSingle(),
    supabaseAdmin
      .from("email_campaigns")
      .select("id, scheduled_date, scheduled_time, title, title_ar, content, content_ar, image_url, campaign_type, status")
      .eq("project_id", projectId)
      .neq("status", "draft")
      .gte("scheduled_date", `${key}-01`)
      .lte("scheduled_date", `${key}-${String(last).padStart(2, "0")}`)
      .order("scheduled_date", { ascending: true })
      .limit(500),
  ]);
  const ids = (campaigns ?? []).map((campaign) => campaign.id);
  const { data: feedback } = ids.length
    ? await supabaseAdmin.from("social_content_feedback").select("id, campaign_id, action, client_name, comment, created_at").in("campaign_id", ids).order("created_at", { ascending: false })
    : { data: [] };
  const company = Array.isArray(project?.company) ? project?.company[0] : project?.company;
  return NextResponse.json({
    kind: "email",
    project: { name: project?.calendar_name?.trim() || company?.name || project?.name || "", brandColor: project?.brand_color ?? null, companyName: project?.calendar_name?.trim() || company?.name || null, logoUrl: company?.logo_url ?? null },
    expiresAt,
    month: key,
    // Campaigns use the same shape as shared articles so one view can show both.
    articles: (campaigns ?? []).map((campaign) => ({ ...campaign, faqs: [], faqs_ar: [], content_type: campaign.campaign_type, platforms: [] })),
    feedback: (feedback ?? []).map((item) => ({ ...item, blog_id: item.campaign_id })),
  });
}
