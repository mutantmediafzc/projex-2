import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/notify";
import { getNotificationSetting, onlyActive } from "@/lib/notificationSettingsServer";
import { checkScheduledLive } from "@/lib/sitePublish";
import { dubaiDate } from "@/lib/dubaiDate";

/**
 * Daily at 08:00 Dubai (vercel.json): the website live check for connected clients, then
 *   seo.article_not_live     an article due today or earlier isn't live on the site
 *   seo.distribution_due     an article went live: what is left to post by hand (LinkedIn Article, Google Business
 *                            Profile, EIN Presswire), with the link, so the team can do it straight away
 */
export async function runSiteLiveCheck() {
  const today = dubaiDate();
  const result = await checkScheduledLive(today);
  const projectIds = [...new Set([...result.live, ...result.missing].map((item) => item.projectId))];
  if (!projectIds.length) return { today, live: 0, missing: 0, sent: 0 };

  const { data: clients } = await supabaseAdmin
    .from("social_projects")
    .select("id, name, project_manager_ids, website_blogs_specialist_ids, content_creator_ids, account_manager_ids, content_approver_ids, company:companies(name)")
    .in("id", projectIds);
  const byId = new Map((clients ?? []).map((client) => [client.id as string, client as Record<string, unknown>]));
  const clientName = (projectId: string) => {
    const client = byId.get(projectId);
    const company = (Array.isArray(client?.company) ? client?.company[0] : client?.company) as { name?: string } | null;
    return company?.name || (client?.name as string) || "Client";
  };
  const people = async (key: string, projectId: string) => {
    const setting = await getNotificationSetting(key);
    if (!setting.enabled) return [];
    const client = byId.get(projectId) ?? {};
    return onlyActive([...setting.roles.flatMap((role) => (client[role] as string[] | null) ?? []), ...setting.user_ids]);
  };

  let sent = 0;
  for (const item of result.missing) {
    const name = clientName(item.projectId);
    sent += await notifyUsers(await people("seo.article_not_live", item.projectId), {
      name: `Not live: ${name} article`,
      content: `"${item.title}" was scheduled for ${name}'s website and isn't live. ${item.reason} Check it in SEO & GEO > Articles.`,
      source: "seo_workflow",
      link: `/seo/${item.projectId}?tab=articles&open=${item.articleId}`,
      priority: "high",
    });
  }

  for (const item of result.live) {
    const name = clientName(item.projectId);
    const todo = [
      item.platforms.includes("linkedin") && "LinkedIn: publish it as a native Article from the client's page, then share it to the page feed",
      item.platforms.includes("google_business_profile") && "Google Business Profile: post the text from the article's GBP tab, with the cover image and a Learn more button to the article",
      item.platforms.includes("press_distribution") && "EIN Presswire: submit the release with its primary image",
    ].filter(Boolean);
    if (!todo.length) continue;
    sent += await notifyUsers(await people("seo.distribution_due", item.projectId), {
      name: `Live on the website: share ${name}'s article`,
      content: `"${item.title}" is live${item.url ? ` at ${item.url}` : ""}. Still to do: ${todo.join(". ")}. Then tick them on the article in SEO & GEO > Articles.`,
      source: "seo_workflow",
      link: `/seo/${item.projectId}?tab=articles&open=${item.articleId}`,
      priority: "medium",
    });
    await supabaseAdmin.from("website_blogs").update({ distribution_reminded_at: new Date().toISOString() }).eq("id", item.articleId);
  }

  return { today, live: result.live.length, missing: result.missing.length, sent, details: result };
}
