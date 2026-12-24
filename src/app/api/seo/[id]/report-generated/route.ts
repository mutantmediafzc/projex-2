import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/notify";
import { getNotificationSetting, onlyActive } from "@/lib/notificationSettingsServer";

/** POST { month, title, issues }: tells the client's team (Notification settings > seo.report_generated) that a report is ready to review. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data: auth } = token ? await supabaseAdmin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { month?: string; title?: string; issues?: number };
  if (!body.month || !/^\d{4}-\d{2}$/.test(body.month)) return NextResponse.json({ error: "Expected { month }" }, { status: 400 });

  const setting = await getNotificationSetting("seo.report_generated");
  if (!setting.enabled) return NextResponse.json({ sent: 0, skipped: "disabled" });
  const { data: client } = await supabaseAdmin
    .from("social_projects")
    .select("name, project_manager_ids, website_blogs_specialist_ids, content_creator_ids, account_manager_ids, content_approver_ids, company:companies(name)")
    .eq("id", id)
    .maybeSingle();
  if (!client) return NextResponse.json({ error: "Client not found" }, { status: 404 });
  const company = (Array.isArray(client.company) ? client.company[0] : client.company) as { name?: string } | null;
  const clientName = company?.name || (client.name as string) || "Client";
  const fromRoles = setting.roles.flatMap((role) => ((client as Record<string, unknown>)[role] as string[] | null) ?? []);
  const generator = setting.audiences.includes("generator") ? [auth.user.id] : [];
  const recipients = await onlyActive([...fromRoles, ...setting.user_ids, ...generator]);
  const [y, m] = body.month.split("-").map(Number);
  const monthName = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  // The client's own link (Settings > Share): the report opens under its Reports tab, no login needed.
  const { data: links } = await supabaseAdmin.from("social_public_links").select("token, expires_at").eq("project_id", id).order("created_at", { ascending: false });
  const live = (links ?? []).find((l) => !l.expires_at || new Date(l.expires_at as string) > new Date());
  const clientLink = live ? `${new URL(request.url).origin}/seo/view/${live.token}/report/${body.month}` : null;
  const next = clientLink ? `Review it, then send the client this link: ${clientLink}` : "Review it, then create the client link in Settings > Share and send it to the client.";
  const sent = await notifyUsers(recipients, {
    name: `SEO & GEO Report for ${clientName} for ${monthName}`,
    content: `${body.title || `The ${monthName} SEO & GEO report for ${clientName}`} has been generated.${body.issues ? ` ${body.issues} number${body.issues === 1 ? "" : "s"} to check ${body.issues === 1 ? "is" : "are"} listed at the top of the report.` : ""} ${next}`,
    source: "seo_workflow",
    link: `/seo/${id}/report/${body.month}`,
    priority: "medium",
  });
  return NextResponse.json({ sent });
}
