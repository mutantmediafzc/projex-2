import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/notify";
import { getNotificationSetting, onlyActive } from "@/lib/notificationSettingsServer";
import { monthlyItemKey } from "@/lib/seoTechnicalChecks";

/**
 * Monthly (Dubai): for every active SEO & GEO client, if the month just ended is missing a tick in
 * Technical Checks > Monthly for
 *  - "Next month's content plan and priorities agreed" -> on the 1st, remind SEO Content Writing to create the content plan;
 *  - "Monthly SEO & GEO report sent to the client" -> on the 4th, once Google's figures for the month have settled,
 *    remind Technical SEO & GEO to create the report.
 * Recipients come from Settings > Notification settings (seo.monthly_report_due, seo.content_plan_due).
 */

const REMINDERS = [
  {
    day: "04",
    setting: "seo.monthly_report_due",
    itemKey: "monthly-report",
    tab: "quarterly",
    name: (client: string) => `Create the SEO & GEO Monthly Report: ${client}`,
    content: (client: string, month: string) =>
      `Google's figures for ${month} have settled. Create the ${month} SEO & GEO report for ${client} (Reports > Add report > Generate report), send it, and tick it in Technical Checks > Monthly.`,
  },
  {
    day: "01",
    tab: "articles",
    setting: "seo.content_plan_due",
    itemKey: "next-month-plan",
    name: (client: string) => `Create the Content Plan (Articles): ${client}`,
    content: (client: string, month: string) =>
      `The content plan for ${client} has not been ticked as agreed in ${month}. Create this month's articles plan and tick it in Technical Checks > Monthly.`,
  },
] as const;

const monthLabel = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
};

/** today: YYYY-MM-DD in Dubai. Sends the reminders due on this day of the month (the 1st and the 4th). */
export async function sendSeoMonthlyReminders(today: string, options: { force?: boolean } = {}) {
  const due = REMINDERS.filter((r) => options.force || today.endsWith(`-${r.day}`));
  if (!due.length) return { skipped: "no reminders due today", sent: 0 };

  const [y, m] = today.split("-").map(Number);
  const prev = new Date(Date.UTC(y, m - 2, 1));
  const month = `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, "0")}`;

  const { data: clients, error } = await supabaseAdmin
    .from("social_projects")
    .select("id, name, project_manager_ids, website_blogs_specialist_ids, content_creator_ids, account_manager_ids, content_approver_ids, company:companies(name)")
    .eq("service", "seo")
    .eq("status", "active");
  if (error) throw new Error(error.message);

  const ids = (clients ?? []).map((c) => c.id as string);
  const keys = due.map((r) => monthlyItemKey(r.itemKey, month));
  const { data: ticks } = ids.length
    ? await supabaseAdmin.from("seo_technical_checks").select("client_id, item_key").in("client_id", ids).in("item_key", keys)
    : { data: [] };
  const done = new Set((ticks ?? []).map((t) => `${t.client_id}|${t.item_key}`));

  let sent = 0;
  const details: { client: string; reminder: string; recipients: number }[] = [];
  for (const reminder of due) {
    const setting = await getNotificationSetting(reminder.setting);
    if (!setting.enabled) continue;
    for (const client of clients ?? []) {
      if (done.has(`${client.id}|${monthlyItemKey(reminder.itemKey, month)}`)) continue;
      const company = (Array.isArray(client.company) ? client.company[0] : client.company) as { name?: string } | null;
      const clientName = company?.name || (client.name as string) || "Client";
      const fromRoles = setting.roles.flatMap((role) => ((client as Record<string, unknown>)[role] as string[] | null) ?? []);
      const recipients = await onlyActive([...fromRoles, ...setting.user_ids]);
      if (!recipients.length) continue;
      const count = await notifyUsers(recipients, {
        name: reminder.name(clientName),
        content: reminder.content(clientName, monthLabel(month)),
        source: "seo_workflow",
        link: `/seo/${client.id}?tab=${reminder.tab}`,
        priority: "high",
      });
      sent += count;
      details.push({ client: clientName, reminder: reminder.setting, recipients: count });
    }
  }
  return { month, sent, details };
}
