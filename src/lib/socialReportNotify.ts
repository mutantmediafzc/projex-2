import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/notify";
import { getNotificationSetting, onlyActive } from "@/lib/notificationSettingsServer";

/** Tells the client's team (Notification settings > social.report_published) that a monthly social media report is live. */
export async function sendSocialReportPublished(opts: { projectId: string; month: string; title?: string | null; publisherId?: string | null }) {
  const setting = await getNotificationSetting("social.report_published");
  if (!setting.enabled) return { sent: 0, skipped: "disabled" as const };
  const { data: client } = await supabaseAdmin
    .from("social_projects")
    .select("name, calendar_name, account_manager_ids, social_media_specialist_ids, content_approver_ids, creative_team_lead_ids, creative_ids, content_creator_ids, videographer_ids, performance_marketer_ids, company:companies(name)")
    .eq("id", opts.projectId)
    .maybeSingle();
  if (!client) return { sent: 0, error: "Client not found" };
  const company = (Array.isArray(client.company) ? client.company[0] : client.company) as { name?: string } | null;
  const clientName = (client.calendar_name as string | null)?.trim() || company?.name || (client.name as string) || "Client";
  const fromRoles = setting.roles.flatMap((role) => ((client as Record<string, unknown>)[role] as string[] | null) ?? []);
  const publisher = setting.audiences.includes("generator") && opts.publisherId ? [opts.publisherId] : [];
  const recipients = await onlyActive([...fromRoles, ...setting.user_ids, ...publisher]);
  const [y, m] = opts.month.split("-").map(Number);
  const monthName = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const sent = await notifyUsers(recipients, {
    name: `Social Media Report for ${clientName} for ${monthName} is live`,
    content: `${opts.title || `The ${monthName} social media report for ${clientName}`} has been published to the client.`,
    source: "social_workflow",
    link: `/social-media/${opts.projectId}/report/${opts.month}`,
    priority: "medium",
  });
  return { sent };
}
