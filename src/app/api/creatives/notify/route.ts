import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/notify";
import { formatCreativeDate } from "@/lib/creatives";
import { getNotificationSetting, onlyActive } from "@/lib/notificationSettingsServer";

type Kind = "social" | "ad" | "branding";
const KIND_LABEL: Record<Kind, string> = { social: "Social Media", ad: "Performance Marketing", branding: "Branding" };

/** Signed-in: tells the creative traffic coordinator (Raven) that a new creative request was added. */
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
    const { data } = await supabaseAdmin
      .from(kind === "ad" ? "ad_creatives" : "branding_requests")
      .select("id, title, final_due, company_id, project_id, company:companies(name)")
      .eq("id", id)
      .maybeSingle();
    if (!data) return NextResponse.json({ error: "Request not found." }, { status: 404 });
    const company = (Array.isArray(data.company) ? data.company[0] : data.company) as { name?: string } | null;
    title = data.title as string;
    due = data.final_due as string;
    companyId = data.company_id as string;
    companyName = company?.name ?? companyName;
    link = `/projects/${data.project_id as string}`;
  }
  if (!link && companyId) link = `/creatives/${companyId}`;

  // Who: Settings > Notification settings > New creative request (Raven by default).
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
