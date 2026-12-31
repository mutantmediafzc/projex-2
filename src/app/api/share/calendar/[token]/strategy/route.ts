import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { findShareLink } from "@/lib/shareCalendar";
import { shiftMonth } from "@/lib/seoArticles";
import { creamUser } from "@/lib/social/auth";

/** Public: one published monthly strategy for the client's shared link, with that month's articles. Drafts stay internal (a signed-in team member printing from Cream sees drafts too). */
export async function GET(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { link, error, status } = await findShareLink(token);
  if (!link) return NextResponse.json({ error }, { status });
  const month = request.nextUrl.searchParams.get("month") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "Pick a strategy." }, { status: 400 });

  const staff = await creamUser(request);
  const [strategy, project, articles] = await Promise.all([
    (staff
      ? supabaseAdmin.from("seo_strategies").select("id, project_id, month, title, status, data, created_at, updated_at").eq("project_id", link.project_id).eq("month", `${month}-01`)
      : supabaseAdmin.from("seo_strategies").select("id, project_id, month, title, status, data, created_at, updated_at").eq("project_id", link.project_id).eq("month", `${month}-01`).eq("status", "published")
    ).maybeSingle(),
    supabaseAdmin.from("social_projects").select("name, article_targets, company:companies(name)").eq("id", link.project_id).maybeSingle(),
    supabaseAdmin.from("website_blogs").select("id, title, scheduled_date, content_type, platforms, status").eq("project_id", link.project_id).gte("scheduled_date", `${month}-01`).lt("scheduled_date", `${shiftMonth(month, 1)}-01`).order("scheduled_date"),
  ]);
  if (!strategy.data) return NextResponse.json({ error: "This strategy isn't ready yet." }, { status: 404 });
  const company = (Array.isArray(project.data?.company) ? project.data?.company[0] : project.data?.company) as { name?: string } | null;
  return NextResponse.json({ strategy: strategy.data, clientName: company?.name || (project.data?.name as string) || "Client", articles: articles.data ?? [], monthTargets: ((project.data?.article_targets ?? {}) as Record<string, unknown>)[month] ?? null });
}
