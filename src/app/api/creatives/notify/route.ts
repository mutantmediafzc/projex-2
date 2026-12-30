import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/notify";
import { formatCreativeDate } from "@/lib/creatives";
import { getNotificationSetting, onlyActive } from "@/lib/notificationSettingsServer";
import { approversFor, loadRequest, trafficFor } from "@/lib/creativeApprovals";

type Kind = "social" | "ad" | "branding";
const KIND_LABEL: Record<Kind, string> = { social: "Social Media", ad: "Performance Marketing", branding: "Branding" };

/** Signed-in: a new creative request was submitted. Requests go to their approvers; older social requests to Traffic. */
export async function POST(request: NextRequest) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const { data: auth } = await supabaseAdmin.auth.getUser(token);
  const user = auth?.user;
  if (!user) return NextResponse.json({ error: "Sign in again." }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const id = typeof body.id === "string" ? body.id : "";
  const kind = (["social", "ad", "branding"] as const).find((value) => value === body.kind);
  if (!id || !kind) return NextResponse.json({ error: "Missing request." }, { status: 400 });

  let title = "";
  let due = "";
  let companyId = "";
  let companyName = "a client";
  let link = "";
  if (kind === "social") {
    const { data } = await supabaseAdmin
      .from("social_posts")
      .select("id, subject, scheduled_date, project:social_projects(id, company_id, company:companies(name))")
      .eq("id", id)
      .maybeSingle();
    if (!data) return NextResponse.json({ error: "Request not found." }, { status: 404 });
    const project = (Array.isArray(data.project) ? data.project[0] : data.project) as { id: string; company_id: string; company: { name?: string } | { name?: string }[] | null } | null;
    const company = Array.isArray(project?.company) ? project?.company[0] : project?.company;
    title = (data.subject as string | null) ?? "Untitled";
    due = (data.scheduled_date as string | null)?.slice(0, 10) ?? "";
    companyId = project?.company_id ?? "";
    companyName = company?.name ?? companyName;
    link = project ? `/social-media/${project.id}` : "/creatives";
  } else {
    // Performance Marketing, Branding, Website Assets and App Assets requests go to their approvers.
    const found = await loadRequest(kind, id);
    if (!found) return NextResponse.json({ error: "Request not found." }, { status: 404 });
    const { row, type, client, noun } = found;
    const [approvers, meRes] = await Promise.all([approversFor(row.project_id, type), supabaseAdmin.from("users").select("full_name").eq("id", user.id).maybeSingle()]);
    const by = (meRes.data?.full_name as string | null) ?? null;
    // Nobody in the approver role on this project: Traffic is told, so someone can set one up.
    const recipients = approvers.length ? approvers : await trafficFor(row.project_id);
    const role = type === "performance_marketing" ? "Content Creation" : "Creative Team Lead";
    const sent = await notifyUsers(
      recipients,
      {
        name: `${noun} request for ${client}: approve or reject`,
        content: `${by ?? "Someone"} submitted "${row.title}" for ${client}.${approvers.length ? " Open it to approve or reject it." : ` Nobody is set as ${role} on this project in Team Management, so it can't be approved yet.`}`,
        source: "creative",
        link: `/creatives?tab=requests&request=${kind}:${id}`,
        createdByName: by,
        priority: "high",
      },
      { exclude: user.id },
    );
    return NextResponse.json({ sent });
  }

  if (!link && companyId) link = `/creatives/${companyId}`;

  // Who: Settings > Notification settings > Creative requests (Raven by default).
  const setting = await getNotificationSetting("creative.request");
  if (!setting.enabled) return NextResponse.json({ sent: 0 });
  const [recipients, meRes] = await Promise.all([onlyActive(setting.user_ids), supabaseAdmin.from("users").select("full_name").eq("id", user.id).maybeSingle()]);
  const by = (meRes.data?.full_name as string | null) ?? null;

  const sent = await notifyUsers(
    recipients,
    {
      name: `New creative request: ${title}`,
      content: `${by ?? "Someone"} added a ${KIND_LABEL[kind]} request for ${companyName}.${due ? ` Due ${formatCreativeDate(due)}.` : ""}`,
      source: "creative",
      link,
      createdByName: by,
    },
    { exclude: user.id },
  );
  return NextResponse.json({ sent });
}
