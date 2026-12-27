import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/notify";
import { getNotificationSetting, onlyActive } from "@/lib/notificationSettingsServer";
import { statusMeta } from "@/lib/seoArticles";

/**
 * Daily (Dubai): every press release scheduled to publish today that is not Live yet gets a reminder to the client's
 * SEO Content Writing team and the press release's author. Recipients: Settings > Notification settings (seo.press_release_due).
 */
export async function sendPressReleaseReminders(today: string) {
  const setting = await getNotificationSetting("seo.press_release_due");
  if (!setting.enabled) return { skipped: "disabled", sent: 0 };

  const { data: releases, error } = await supabaseAdmin
    .from("website_blogs")
    .select("id, project_id, title, status, scheduled_time, author_id")
    .eq("content_type", "press_release")
    .eq("scheduled_date", today)
    .neq("status", "live");
  if (error) throw new Error(error.message);
  if (!releases?.length) return { today, sent: 0, releases: 0 };

  const projectIds = [...new Set(releases.map((r) => r.project_id as string))];
  const { data: clients } = await supabaseAdmin
    .from("social_projects")
    .select("id, name, project_manager_ids, website_blogs_specialist_ids, content_creator_ids, account_manager_ids, content_approver_ids, company:companies(name)")
    .in("id", projectIds);
  const byId = new Map((clients ?? []).map((c) => [c.id as string, c]));

  let sent = 0;
  const details: { client: string; title: string; recipients: number }[] = [];
  for (const release of releases) {
    const client = byId.get(release.project_id as string);
    if (!client) continue;
    const company = (Array.isArray(client.company) ? client.company[0] : client.company) as { name?: string } | null;
    const clientName = company?.name || (client.name as string) || "Client";
    const fromRoles = setting.roles.flatMap((role) => ((client as Record<string, unknown>)[role] as string[] | null) ?? []);
    const author = setting.audiences.includes("author") ? [release.author_id as string | null] : [];
    const recipients = await onlyActive([...fromRoles, ...author, ...setting.user_ids]);
    if (!recipients.length) continue;
    const title = (release.title as string | null)?.trim() || "Untitled press release";
    const time = (release.scheduled_time as string | null)?.slice(0, 5);
    const count = await notifyUsers(recipients, {
      name: `Publish today: ${clientName} press release`,
      content: `"${title}" for ${clientName} is scheduled to publish today${time ? ` at ${time}` : ""} and is still ${statusMeta(release.status as string).label}. Publish it on the press distribution and the website, then mark it Live in SEO & GEO > Articles.`,
      source: "seo_workflow",
      link: `/seo/${release.project_id}?tab=articles`,
      priority: "high",
    });
    sent += count;
    details.push({ client: clientName, title, recipients: count });
  }
  return { today, sent, releases: releases.length, details };
}
