import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/notify";
import { getNotificationSetting, onlyActive } from "@/lib/notificationSettingsServer";
import { autoMonthlyDone, isCreatedReport } from "@/lib/seoTechnicalChecks";

/**
 * Monthly (Dubai): for every active SEO & GEO client, for the month just ended (both items tick themselves in
 * Technical Checks > Monthly):
 *  - "Next month's content plan and priorities agreed" (this month's strategy not created yet) -> on the 1st, remind SEO Content Writing;
 *  - "Monthly SEO & GEO report sent to the client" (the month's report not created yet) -> on the 4th, once Google's figures
 *    for the month have settled, remind Technical SEO & GEO to create the report.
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
      `Google's figures for ${month} have settled. Create the ${month} SEO & GEO report for ${client} (Reports > Add report > Generate report) and send it. Technical Checks ticks itself once it's created.`,
  },
  {
    day: "01",
    tab: "articles",
    setting: "seo.content_plan_due",
    itemKey: "next-month-plan",
    name: (client: string) => `Create the Content Plan (Articles): ${client}`,
    content: (client: string, month: string) =>
      `This month's strategy for ${client} hasn't been created yet. Create it (Strategy) and plan this month's articles. Technical Checks ticks itself once the strategy exists.`,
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

  // Both items tick themselves: the month's report created, and the next month's strategy created.
  const ids = (clients ?? []).map((c) => c.id as string);
  const [reports, strategies] = ids.length
    ? await Promise.all([
        supabaseAdmin.from("social_reports").select("project_id, report_month, kpi_data").in("project_id", ids),
        supabaseAdmin.from("seo_strategies").select("project_id, month").in("project_id", ids),
      ])
    : [{ data: [] }, { data: [] }];
  const createdFor = (clientId: string) => ({
    reports: new Set(
      ((reports.data ?? []) as { project_id: string; report_month: string; kpi_data: unknown }[])
        .filter((r) => r.project_id === clientId && isCreatedReport(r.kpi_data))
        .map((r) => r.report_month.slice(0, 7)),
    ),
    strategies: new Set(((strategies.data ?? []) as { project_id: string; month: string }[]).filter((r) => r.project_id === clientId).map((r) => r.month.slice(0, 7))),
  });

  let sent = 0;
  const details: { client: string; reminder: string; recipients: number }[] = [];
  for (const reminder of due) {
    const setting = await getNotificationSetting(reminder.setting);
    if (!setting.enabled) continue;
    for (const client of clients ?? []) {
      if (autoMonthlyDone(reminder.itemKey, month, createdFor(client.id as string))) continue;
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
