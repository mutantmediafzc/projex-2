import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { formatMoney } from "@/lib/money";
import { dubaiDay, invoiceStage } from "@/lib/invoiceStage";
import { projectTypeList } from "@/lib/projectTypes";

/**
 * Server-only: the client portal (/portal/<token>). One link per client company; it reuses the existing
 * client links underneath (calendar share links, project timeline links, invoice tokens), creating them
 * when a project doesn't have one yet, so every approval still goes through the same routes.
 */

export type PortalCompany = { id: string; name: string; logoUrl: string | null };
export type PortalService = "social" | "seo" | "email";
export type PortalCalendar = { id: string; service: PortalService; name: string; token: string; waiting: number; brandColor: string | null };
export type PortalProject = { id: string; name: string; status: string | null; token: string | null; done: number; total: number };
/** A receipt's number as the client sees it; older payments stored a long id, so those show as REC-<invoice number>. */
export function receiptNumber(stored: string | null | undefined, invoiceNumber: string) {
  return !stored || /[0-9a-f]{8}-[0-9a-f]{4}-/i.test(stored) ? `REC-${invoiceNumber}` : stored;
}

/** A payment received against one of the client's invoices, shown as a receipt. */
export type PortalReceipt = { id: string; number: string; invoiceNumber: string; invoiceToken: string; amount: number; currency: string; date: string | null; method: string | null };
export type PortalInvoice = { number: string; type: "invoice" | "quote"; status: string; issueDate: string | null; dueDate: string | null; total: number; currency: string; token: string };
export type PortalNotification = {
  id: string;
  kind: "approval" | "invoice" | "payment" | "report" | "strategy";
  title: string;
  detail: string;
  /** Path inside the portal, after /portal/<token>. */
  href: string;
  at: string;
};
/** Where a piece of content is: being made, waiting for the client, booked in, or live. */
export type PortalStage = "production" | "waiting" | "scheduled" | "live";
export type PortalContentItem = { id: string; service: PortalService; title: string; date: string; time: string | null; stage: PortalStage; href: string; thumb: string | null; url: string | null };
/** Something waiting for the client's approval, with a picture when there is one. */
export type PortalApproval = { id: string; service: PortalService; noun: string; title: string; date: string | null; calendar: string; calendarId: string; thumb: string | null; href: string };
export type PortalPerson = { name: string; title: string | null; avatar: string | null; email: string | null };
/** The people working on one of the client's services, with what each does on it. */
export type PortalServiceTeam = { service: string; label: string; people: (PortalPerson & { role: string })[] };
export type PortalContent = {
  /** The last 12 months, oldest first: items that went live, and everything planned, per month. */
  months: { month: string; live: number; planned: number; social: number; seo: number; email: number }[];
  /** This month and last month, per service: live and planned. */
  services: Record<PortalService, { live: number; planned: number; lastLive: number }>;
  /** This month's items by stage. */
  stages: Record<PortalStage, number>;
  /** Booked in or waiting for the client, from today, soonest first. */
  upcoming: PortalContentItem[];
  /** Most recently live. */
  recent: PortalContentItem[];
};
export type PortalOverview = {
  company: PortalCompany;
  content: PortalContent;
  approvals: PortalApproval[];
  team: PortalPerson[];
  serviceTeams: PortalServiceTeam[];
  notifications: PortalNotification[];
  calendars: PortalCalendar[];
  ads: { id: string; name: string }[];
  websites: PortalProject[];
  invoices: PortalInvoice[];
  receipts: PortalReceipt[];
};

const WEB_TYPES = ["web_design", "app_design"];

/** The company a portal token belongs to, or why it can't be opened. */
export async function findPortal(token: string): Promise<{ company: PortalCompany | null; error: string | null; status: number }> {
  if (!token || token.length < 20) return { company: null, error: "This link isn't valid.", status: 404 };
  const { data } = await supabaseAdmin.from("client_portals").select("company_id, enabled, company:companies(id, name, logo_url)").eq("token", token).maybeSingle();
  if (!data) return { company: null, error: "This link isn't valid. Ask your account manager for a new one.", status: 404 };
  if (!data.enabled) return { company: null, error: "This link has been turned off. Ask your account manager for a new one.", status: 410 };
  const c = (Array.isArray(data.company) ? data.company[0] : data.company) as { id: string; name: string; logo_url: string | null } | null;
  if (!c) return { company: null, error: "This client is no longer available.", status: 404 };
  return { company: { id: c.id, name: c.name, logoUrl: c.logo_url }, error: null, status: 200 };
}

/** A calendar's client link: the oldest one that still works, or a new one. */
export async function calendarToken(projectId: string) {
  const now = new Date().toISOString();
  const { data } = await supabaseAdmin
    .from("social_public_links")
    .select("token, expires_at, link_type")
    .eq("project_id", projectId)
    .order("created_at", { ascending: true });
  const live = (data ?? []).find((l) => (l.link_type ?? "content_review") === "content_review" && (!l.expires_at || l.expires_at > now));
  if (live) return live.token as string;
  const { data: created } = await supabaseAdmin.from("social_public_links").insert({ project_id: projectId, link_type: "content_review", expires_at: null }).select("token").single();
  return (created?.token as string | undefined) ?? null;
}

/** A project's timeline link: the oldest one that still works, or a new one. */
async function timelineToken(projectId: string) {
  const now = new Date().toISOString();
  const { data } = await supabaseAdmin.from("project_share_links").select("token, expires_at").eq("project_id", projectId).order("created_at", { ascending: true });
  const live = (data ?? []).find((l) => !l.expires_at || l.expires_at > now);
  if (live) return live.token as string;
  const { data: created } = await supabaseAdmin.from("project_share_links").insert({ project_id: projectId }).select("token").single();
  return (created?.token as string | undefined) ?? null;
}

export async function portalOverview(company: PortalCompany): Promise<PortalOverview> {
  const [{ data: calendars }, { data: projects }] = await Promise.all([
    supabaseAdmin
      .from("social_projects")
      .select("id, name, calendar_name, service, status, brand_color, account_manager_ids, social_media_specialist_ids, content_creator_ids, website_blogs_specialist_ids, email_whatsapp_specialist_ids")
      .eq("company_id", company.id)
      .in("status", ["active", "paused"])
      .order("created_at", { ascending: true }),
    supabaseAdmin
      .from("projects")
      .select("id, name, calendar_name, status, project_type, project_types, is_archived, team")
      .eq("company_id", company.id)
      .eq("is_archived", false),
  ]);

  const cal = (calendars ?? []) as ({ id: string; name: string; calendar_name: string | null; service: string | null; status: string; brand_color: string | null; account_manager_ids: string[] | null } & Partial<Record<string, string[] | null>>)[];
  const ids = (service: PortalService) => cal.filter((c) => (c.service ?? "social") === service).map((c) => c.id);
  const [socialWaiting, seoWaiting, emailWaiting] = await Promise.all([
    ids("social").length
      ? supabaseAdmin.from("social_posts").select("id, project_id, subject, caption, scheduled_date, updated_at, image_asset_url, media_urls").in("project_id", ids("social")).eq("workflow_status", "final_approval")
      : { data: [] },
    ids("seo").length
      ? supabaseAdmin.from("website_blogs").select("id, project_id, title, scheduled_date, updated_at, image_url").in("project_id", ids("seo")).eq("status", "client_approval")
      : { data: [] },
    ids("email").length
      ? supabaseAdmin.from("email_campaigns").select("id, project_id, title, scheduled_date, updated_at, image_url").in("project_id", ids("email")).eq("status", "client_approval")
      : { data: [] },
  ]);
  const waiting = new Map<string, number>();
  for (const row of [...(socialWaiting.data ?? []), ...(seoWaiting.data ?? []), ...(emailWaiting.data ?? [])] as { project_id: string }[])
    waiting.set(row.project_id, (waiting.get(row.project_id) ?? 0) + 1);

  const calendarList: PortalCalendar[] = [];
  for (const c of cal) {
    const token = await calendarToken(c.id);
    if (!token) continue;
    calendarList.push({
      id: c.id,
      service: ((c.service as PortalService | null) ?? "social") as PortalService,
      name: c.calendar_name?.trim() || c.name,
      token,
      waiting: waiting.get(c.id) ?? 0,
      brandColor: c.brand_color,
    });
  }

  type Waiting = {
    id: string;
    project_id: string;
    subject?: string | null;
    caption?: string | null;
    title?: string | null;
    scheduled_date: string | null;
    updated_at: string | null;
    image_asset_url?: string | null;
    image_url?: string | null;
    media_urls?: { url: string; type: string }[] | null;
  };
  const approvalList: PortalApproval[] = [];
  const calName = (id: string) => calendarList.find((c) => c.id === id)?.name ?? "";
  const shortDate = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "No date yet");
  const notifications: PortalNotification[] = [];
  const approvals: [PortalService, string, Waiting[]][] = [
    ["social", "Post", (socialWaiting.data ?? []) as Waiting[]],
    ["seo", "Article", (seoWaiting.data ?? []) as Waiting[]],
    ["email", "Campaign", (emailWaiting.data ?? []) as Waiting[]],
  ];
  for (const [service, noun, rows] of approvals) {
    for (const r of rows) {
      const name = (r.title || r.subject || (r.caption ?? "").split("\n")[0] || noun).trim();
      approvalList.push({
        id: r.id,
        service,
        noun,
        title: name.length > 90 ? `${name.slice(0, 87)}…` : name,
        date: r.scheduled_date,
        calendar: calName(r.project_id),
        calendarId: r.project_id,
        thumb: r.image_asset_url || r.image_url || (Array.isArray(r.media_urls) ? r.media_urls.find((m) => m?.type === "image")?.url : null) || null,
        href: `/${service}?calendar=${r.project_id}${r.scheduled_date ? `&month=${r.scheduled_date.slice(0, 7)}` : ""}&open=${r.id}`,
      });
      notifications.push({
        id: `approval:${r.id}`,
        kind: "approval",
        title: `${noun} to approve: ${name.length > 70 ? `${name.slice(0, 67)}…` : name}`,
        detail: `${calName(r.project_id)} · ${shortDate(r.scheduled_date)}`,
        href: `/${service}?calendar=${r.project_id}${r.scheduled_date ? `&month=${r.scheduled_date.slice(0, 7)}` : ""}&open=${r.id}`,
        at: r.updated_at ?? new Date().toISOString(),
      });
    }
  }

  const proj = ((projects ?? []) as { id: string; name: string; calendar_name: string | null; status: string | null; project_type: string | null; project_types: string[] | null; team: Record<string, unknown> | null }[]).filter(
    (p) => p.status !== "cancelled",
  );
  const ads = proj.filter((p) => projectTypeList(p).includes("performance_marketing")).map((p) => ({ id: p.id, name: p.calendar_name?.trim() || p.name }));
  const webProjects = proj.filter((p) => projectTypeList(p).some((t) => WEB_TYPES.includes(t)));
  const { data: tasks } = webProjects.length
    ? await supabaseAdmin.from("tasks").select("project_id, status").in("project_id", webProjects.map((p) => p.id)).in("source", ["operations", "admin"]).limit(5000)
    : { data: [] };
  const websites: PortalProject[] = [];
  for (const p of webProjects) {
    const own = ((tasks ?? []) as { project_id: string; status: string | null }[]).filter((t) => t.project_id === p.id);
    websites.push({ id: p.id, name: p.calendar_name?.trim() || p.name, status: p.status, token: await timelineToken(p.id), done: own.filter((t) => t.status === "completed").length, total: own.length });
  }

  const { data: invoices } = proj.length
    ? await supabaseAdmin
        .from("invoices")
        .select("id, invoice_number, invoice_type, status, issue_date, due_date, paid_date, total, currency, share_token")
        .in("project_id", proj.map((p) => p.id))
        .neq("status", "draft")
        .neq("status", "cancelled")
        .order("issue_date", { ascending: false })
    : { data: [] };

  const invoiceList: PortalInvoice[] = ((invoices ?? []) as { invoice_number: string; invoice_type: string; status: string; issue_date: string | null; due_date: string | null; total: number | null; currency: string | null; share_token: string }[]).map((i) => ({
    number: i.invoice_number,
    type: i.invoice_type === "quote" ? "quote" : "invoice",
    status: i.status,
    issueDate: i.issue_date,
    dueDate: i.due_date,
    total: Number(i.total) || 0,
    currency: i.currency || "AED",
    token: i.share_token,
  }));
  // Receipts: every payment recorded against the client's invoices, newest first.
  const invoiceRows = (invoices ?? []) as { id: string; invoice_number: string; invoice_type: string; share_token: string; currency: string | null }[];
  const billed = invoiceRows.filter((r) => r.invoice_type !== "quote");
  const { data: paymentRows } = billed.length
    ? await supabaseAdmin
        .from("invoice_payments")
        .select("id, invoice_id, receipt_number, amount, payment_date, payment_method")
        .in("invoice_id", billed.map((r) => r.id))
        .order("payment_date", { ascending: false })
    : { data: [] };
  const receiptList: PortalReceipt[] = [];
  for (const p of (paymentRows ?? []) as { id: string; invoice_id: string; receipt_number: string | null; amount: number | null; payment_date: string | null; payment_method: string | null }[]) {
    const inv = billed.find((r) => r.id === p.invoice_id);
    if (!inv) continue;
    receiptList.push({ id: p.id, number: receiptNumber(p.receipt_number, inv.invoice_number), invoiceNumber: inv.invoice_number, invoiceToken: inv.share_token, amount: Number(p.amount) || 0, currency: inv.currency || "AED", date: p.payment_date, method: p.payment_method });
  }

  // Payment received: a thank-you once finance marks an invoice paid (for 30 days after the payment).
  const paidRows = ((invoices ?? []) as { id: string; invoice_number: string; invoice_type: string; status: string; paid_date: string | null; share_token: string; total: number | null; currency: string | null }[]).filter(
    (r) => r.invoice_type !== "quote" && r.status === "paid",
  );
  const { data: lastPayments } = paidRows.length
    ? await supabaseAdmin.from("invoice_payments").select("invoice_id, payment_date").in("invoice_id", paidRows.map((r) => r.id)).order("payment_date", { ascending: false })
    : { data: [] };
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString();
  for (const r of paidRows) {
    const day = r.paid_date ?? ((lastPayments ?? []) as { invoice_id: string; payment_date: string | null }[]).find((p) => p.invoice_id === r.id)?.payment_date ?? null;
    const at = day ? `${day.slice(0, 10)}T09:00:00Z` : null;
    if (!at || at < monthAgo) continue;
    notifications.push({
      id: `payment:${r.share_token}`,
      kind: "payment",
      title: `Payment received for ${r.invoice_number}. Thank you!`,
      detail: `${formatMoney(Number(r.total) || 0, r.currency || "AED")} paid`,
      href: `/invoices/${r.share_token}`,
      at,
    });
  }

  // Invoice reminders: two days before the due date, on the day, and once it's overdue. Each stage is a new alert.
  const today = dubaiDay();
  const shiftDay = (d: string, by: number) => new Date(Date.parse(`${d}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
  for (const i of invoiceList) {
    const { stage, days } = invoiceStage(i, today);
    if (stage === "done" || stage === "upcoming") continue;
    const due = i.dueDate?.slice(0, 10) ?? null;
    notifications.push({
      id: `invoice:${i.token}:${stage}`,
      kind: "invoice",
      title: stage === "overdue" ? `Invoice ${i.number} is overdue` : stage === "due" ? `Invoice ${i.number} is due` : `Invoice ${i.number} is due ${days === 1 ? "tomorrow" : `in ${days} days`}`,
      detail: due ? `Due ${shortDate(due)}` : "Payment due",
      href: `/invoices/${i.token}`,
      at: `${due ? (stage === "soon" ? shiftDay(due, -2) : stage === "overdue" ? shiftDay(due, 1) : due) : today}T00:00:00Z`,
    });
  }

  // Reports ready: monthly SEO & GEO reports and strategies, and Performance Marketing reports.
  const seoIds = ids("seo");
  const [{ data: seoReports }, { data: strategies }, { data: adReports }] = await Promise.all([
    seoIds.length ? supabaseAdmin.from("social_reports").select("project_id, report_month, kpi_data").in("project_id", seoIds) : { data: [] },
    seoIds.length ? supabaseAdmin.from("seo_strategies").select("project_id, month, title").in("project_id", seoIds).eq("status", "published") : { data: [] },
    ads.length ? supabaseAdmin.from("client_ad_reports").select("id, month, title, saved_at").in("project_id", ads.map((a) => a.id)) : { data: [] },
  ]);
  const monthName = (m: string) => new Date(`${m.slice(0, 7)}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  for (const r of (seoReports ?? []) as { project_id: string; report_month: string; kpi_data: Record<string, unknown> | null }[]) {
    const kpi = r.kpi_data ?? {};
    if (!kpi.generated || kpi.draft) continue;
    notifications.push({
      id: `report:seo:${r.project_id}:${r.report_month}`,
      kind: "report",
      title: `${monthName(r.report_month)} SEO & GEO report is ready`,
      detail: calName(r.project_id),
      href: `/seo?calendar=${r.project_id}&tab=reports`,
      at: (kpi.generated_at as string | undefined) ?? `${r.report_month.slice(0, 7)}-28T00:00:00Z`,
    });
  }
  for (const r of (strategies ?? []) as { project_id: string; month: string; title: string | null }[]) {
    notifications.push({
      id: `report:strategy:${r.project_id}:${r.month}`,
      kind: "strategy",
      title: `${monthName(r.month)} SEO & GEO strategy is ready`,
      detail: r.title || calName(r.project_id),
      href: `/seo?calendar=${r.project_id}&tab=strategy`,
      at: `${r.month.slice(0, 7)}-01T00:00:00Z`,
    });
  }
  for (const r of (adReports ?? []) as { id: string; month: string; title: string | null; saved_at: string | null }[]) {
    notifications.push({
      id: `report:ads:${r.id}`,
      kind: "report",
      title: `${monthName(r.month)} Performance Marketing report is ready`,
      detail: r.title || "Spend, leads and next steps",
      href: "/ads?tab=reports",
      at: r.saved_at ?? `${r.month.slice(0, 7)}-28T00:00:00Z`,
    });
  }
  // The account managers on the client's calendars, as the client's contacts.
  const managerIds = [...new Set(cal.flatMap((c) => c.account_manager_ids ?? []))];
  const { data: managers } = managerIds.length
    ? await supabaseAdmin.from("users").select("id, full_name, job_title, avatar_url, email, is_active").in("id", managerIds)
    : { data: [] };
  const team: PortalPerson[] = ((managers ?? []) as { full_name: string | null; job_title: string | null; avatar_url: string | null; email: string | null; is_active: boolean | null }[])
    .filter((m) => m.is_active !== false && m.full_name)
    .map((m) => ({ name: m.full_name as string, title: m.job_title, avatar: m.avatar_url, email: m.email }));
  // Everyone working on each service the client has, besides the account manager.
  const SERVICE_ROLES: { service: string; label: string; from: "calendar" | "project"; match: (row: { service?: string | null; types?: string[] }) => boolean; roles: [string, string][] }[] = [
    { service: "social", label: "Social Media", from: "calendar", match: (r) => (r.service ?? "social") === "social", roles: [["social_media_specialist_ids", "Social Media"], ["content_creator_ids", "Content Creation"]] },
    { service: "seo", label: "SEO & GEO", from: "calendar", match: (r) => r.service === "seo", roles: [["website_blogs_specialist_ids", "Technical SEO & GEO"], ["content_creator_ids", "SEO Content Writing"]] },
    { service: "email", label: "Email & WhatsApp", from: "calendar", match: (r) => r.service === "email", roles: [["email_whatsapp_specialist_ids", "Email & WhatsApp Marketing"], ["content_creator_ids", "Email Content Writing"]] },
    { service: "ads", label: "Performance Marketing", from: "project", match: (r) => (r.types ?? []).includes("performance_marketing"), roles: [["performance_marketer_ids", "Performance Marketing"]] },
    { service: "web", label: "Website & App", from: "project", match: (r) => (r.types ?? []).some((t) => WEB_TYPES.includes(t)), roles: [["ui_ux_designer_ids", "UI/UX Design"], ["frontend_developer_ids", "Front End Development"], ["backend_developer_ids", "Back End Development"]] },
  ];
  const idList = (value: unknown) => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []);
  const assigned = SERVICE_ROLES.map((group) => {
    const rows: Record<string, unknown>[] =
      group.from === "calendar"
        ? cal.filter((c) => group.match({ service: c.service })).map((c) => c as Record<string, unknown>)
        : proj.filter((p) => group.match({ types: projectTypeList(p) })).map((p) => p.team ?? {});
    const roles = new Map<string, string[]>();
    for (const row of rows)
      for (const [column, label] of group.roles)
        for (const id of idList(row[column])) if (!(roles.get(id) ?? []).includes(label)) roles.set(id, [...(roles.get(id) ?? []), label]);
    return { group, roles };
  });
  const staffIds = [...new Set(assigned.flatMap((a) => [...a.roles.keys()]))];
  const { data: staff } = staffIds.length ? await supabaseAdmin.from("users").select("id, full_name, avatar_url, email, is_active").in("id", staffIds) : { data: [] };
  const staffById = new Map(((staff ?? []) as { id: string; full_name: string | null; avatar_url: string | null; email: string | null; is_active: boolean | null }[]).filter((u) => u.is_active !== false && u.full_name).map((u) => [u.id, u]));
  const serviceTeams: PortalServiceTeam[] = assigned
    .map(({ group, roles }) => ({
      service: group.service,
      label: group.label,
      people: [...roles.entries()]
        .filter(([id]) => staffById.has(id))
        .map(([id, labels]) => {
          const u = staffById.get(id)!;
          return { name: u.full_name as string, title: labels.join(" · "), role: labels.join(" · "), avatar: u.avatar_url, email: u.email };
        }),
    }))
    .filter((t) => t.people.length);
  approvalList.sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));

  const content = await portalContent(cal.map((c) => ({ id: c.id, service: ((c.service as PortalService | null) ?? "social") as PortalService })));

  notifications.sort((a, b) => (a.kind === "approval" ? 0 : 1) - (b.kind === "approval" ? 0 : 1) || b.at.localeCompare(a.at));

  return {
    company,
    content,
    approvals: approvalList,
    team,
    serviceTeams,
    notifications: notifications.slice(0, 40),
    calendars: calendarList,
    ads,
    websites,
    invoices: invoiceList,
    receipts: receiptList,
  };
}

const SOCIAL_STAGE: Record<string, PortalStage> = { final_approval: "waiting", for_publishing: "scheduled", published: "live" };
const ARTICLE_STAGE: Record<string, PortalStage> = { client_approval: "waiting", scheduled: "scheduled", live: "live" };

/** Content across the client's calendars: monthly delivery, this month's stages, what's coming and what went live. */
async function portalContent(calendars: { id: string; service: PortalService }[]): Promise<PortalContent> {
  const now = new Date();
  const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const iso = (d: Date) => `${ym(d)}-${String(d.getDate()).padStart(2, "0")}`;
  const months = Array.from({ length: 12 }, (_, i) => ym(new Date(now.getFullYear(), now.getMonth() - 11 + i, 1)));
  const from = `${months[0]}-01`;
  const until = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 60));
  const today = iso(now);
  const thisMonth = months[11];
  const lastMonth = months[10];
  const ids = (service: PortalService) => calendars.filter((c) => c.service === service).map((c) => c.id);

  const [social, seo, email] = await Promise.all([
    ids("social").length
      ? supabaseAdmin.from("social_posts").select("id, project_id, subject, caption, scheduled_date, scheduled_time, workflow_status, image_asset_url, media_urls, publish_results").in("project_id", ids("social")).gte("scheduled_date", from).lte("scheduled_date", until).limit(3000)
      : { data: [] },
    ids("seo").length
      ? supabaseAdmin.from("website_blogs").select("id, project_id, title, scheduled_date, status, image_url, live_url").in("project_id", ids("seo")).gte("scheduled_date", from).lte("scheduled_date", until).limit(3000)
      : { data: [] },
    ids("email").length
      ? supabaseAdmin.from("email_campaigns").select("id, project_id, title, scheduled_date, scheduled_time, status, image_url").in("project_id", ids("email")).gte("scheduled_date", from).lte("scheduled_date", until).limit(3000)
      : { data: [] },
  ]);

  type Row = {
    id: string;
    project_id: string;
    subject?: string | null;
    caption?: string | null;
    title?: string | null;
    scheduled_date: string;
    scheduled_time?: string | null;
    workflow_status?: string | null;
    status?: string | null;
    image_asset_url?: string | null;
    image_url?: string | null;
    media_urls?: { url: string; type: string }[] | null;
    publish_results?: Record<string, { status?: string; url?: string | null }> | null;
    live_url?: string | null;
  };
  const items: PortalContentItem[] = [];
  const add = (service: PortalService, rows: Row[], noun: string, stageOf: (r: Row) => PortalStage) => {
    for (const r of rows) {
      if (!r.scheduled_date) continue;
      const name = (r.title || r.subject || (r.caption ?? "").split("\n")[0] || noun).trim();
      items.push({
        id: r.id,
        service,
        title: name.length > 80 ? `${name.slice(0, 77)}…` : name,
        date: r.scheduled_date.slice(0, 10),
        time: r.scheduled_time ? r.scheduled_time.slice(0, 5) : null,
        stage: stageOf(r),
        href: `/${service}?calendar=${r.project_id}&month=${r.scheduled_date.slice(0, 7)}&open=${r.id}`,
        thumb: r.image_asset_url || r.image_url || (Array.isArray(r.media_urls) ? r.media_urls.find((m) => m?.type === "image")?.url : null) || null,
        // Where it lives: the published post (Instagram first), or the article on the client's site.
        url:
          r.live_url ||
          (r.publish_results ? (["instagram", "facebook", "linkedin", "tiktok", "youtube"].map((p) => r.publish_results?.[p]).find((x) => x?.status === "published" && x.url)?.url ?? null) : null),
      });
    }
  };
  add("social", (social.data ?? []) as Row[], "Post", (r) => SOCIAL_STAGE[r.workflow_status ?? ""] ?? "production");
  add("seo", (seo.data ?? []) as Row[], "Article", (r) => ARTICLE_STAGE[r.status ?? ""] ?? "production");
  add("email", (email.data ?? []) as Row[], "Campaign", (r) => ARTICLE_STAGE[r.status ?? ""] ?? "production");

  const blank = () => ({ live: 0, planned: 0, lastLive: 0 });
  const services: PortalContent["services"] = { social: blank(), seo: blank(), email: blank() };
  const stages: PortalContent["stages"] = { production: 0, waiting: 0, scheduled: 0, live: 0 };
  const monthRows = months.map((month) => ({ month, live: 0, planned: 0, social: 0, seo: 0, email: 0 }));
  for (const it of items) {
    const m = it.date.slice(0, 7);
    const row = monthRows.find((r) => r.month === m);
    if (row) {
      row.planned += 1;
      if (it.stage === "live") {
        row.live += 1;
        row[it.service] += 1;
      }
    }
    if (m === thisMonth) {
      services[it.service].planned += 1;
      if (it.stage === "live") services[it.service].live += 1;
      stages[it.stage] += 1;
    }
    if (m === lastMonth && it.stage === "live") services[it.service].lastLive += 1;
  }
  const upcoming = items
    .filter((it) => it.date >= today && (it.stage === "scheduled" || it.stage === "waiting"))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""))
    .slice(0, 6);
  const recent = items
    .filter((it) => it.stage === "live" && it.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? "").localeCompare(a.time ?? ""))
    // Up to 10 per service, so each row on Home has enough to swipe through.
    .filter((it, _i, all) => all.filter((o) => o.service === it.service).indexOf(it) < 10);
  return { months: monthRows, services, stages, upcoming, recent };
}
