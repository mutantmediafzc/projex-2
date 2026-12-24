import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/notify";
import { getNotificationSetting, onlyActive } from "@/lib/notificationSettingsServer";
import { pendingDomains } from "@/lib/authorityIndex";

/** Tells the client's team (Notification settings > seo.report_generated) that a report is ready to review. */
export async function sendReportGenerated(opts: { projectId: string; month: string; title?: string; issues?: number; origin: string; generatorId?: string | null }) {
  const setting = await getNotificationSetting("seo.report_generated");
  if (!setting.enabled) return { sent: 0, skipped: "disabled" as const };
  const { data: client } = await supabaseAdmin
    .from("social_projects")
    .select("name, project_manager_ids, website_blogs_specialist_ids, content_creator_ids, account_manager_ids, content_approver_ids, company:companies(name)")
    .eq("id", opts.projectId)
    .maybeSingle();
  if (!client) return { sent: 0, error: "Client not found" };
  const company = (Array.isArray(client.company) ? client.company[0] : client.company) as { name?: string } | null;
  const clientName = company?.name || (client.name as string) || "Client";
  const fromRoles = setting.roles.flatMap((role) => ((client as Record<string, unknown>)[role] as string[] | null) ?? []);
  const generator = setting.audiences.includes("generator") && opts.generatorId ? [opts.generatorId] : [];
  const recipients = await onlyActive([...fromRoles, ...setting.user_ids, ...generator]);
  const [y, m] = opts.month.split("-").map(Number);
  const monthName = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  // The client's own link (Settings > Share): the report opens under its Reports tab, no login needed.
  const { data: links } = await supabaseAdmin.from("social_public_links").select("token, expires_at").eq("project_id", opts.projectId).order("created_at", { ascending: false });
  const live = (links ?? []).find((l) => !l.expires_at || new Date(l.expires_at as string) > new Date());
  const clientLink = live ? `${opts.origin}/seo/view/${live.token}/report/${opts.month}` : null;
  const next = clientLink ? `Review it, then send the client this link: ${clientLink}` : "Review it, then create the client link in Settings > Share and send it to the client.";
  const sent = await notifyUsers(recipients, {
    name: `SEO & GEO Report for ${clientName} for ${monthName}`,
    content: `${opts.title || `The ${monthName} SEO & GEO report for ${clientName}`} has been generated.${opts.issues ? ` ${opts.issues} number${opts.issues === 1 ? "" : "s"} to check ${opts.issues === 1 ? "is" : "are"} listed at the top of the report.` : ""} ${next}`,
    source: "seo_workflow",
    link: `/seo/${opts.projectId}/report/${opts.month}`,
    priority: "medium",
  });
  return { sent };
}

/** After a score or link job import: notifies reports that were only waiting on those jobs, once nothing is left pending. */
export async function notifyWaitingReports(origin: string) {
  const { data: rows } = await supabaseAdmin.from("social_reports").select("id, project_id, report_month, kpi_data").not("kpi_data->waiting", "is", null);
  let sent = 0;
  for (const row of rows ?? []) {
    const kpi = (row.kpi_data ?? {}) as Record<string, unknown>;
    const waiting = Array.isArray(kpi.waiting) ? (kpi.waiting as string[]) : [];
    if (!waiting.length || kpi.notified === true) continue;
    if ((await pendingDomains(waiting)).length) continue;
    const month = String(row.report_month).slice(0, 7);
    await sendReportGenerated({ projectId: row.project_id as string, month, title: kpi.notify_title as string | undefined, issues: Number(kpi.notify_issues ?? 0), origin });
    await supabaseAdmin.from("social_reports").update({ kpi_data: { ...kpi, waiting: null, notified: true } }).eq("id", row.id);
    sent++;
  }
  return sent;
}
