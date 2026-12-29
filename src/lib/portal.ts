import { supabaseAdmin } from "@/lib/supabaseAdmin";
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
export type PortalInvoice = { number: string; type: "invoice" | "quote"; status: string; issueDate: string | null; dueDate: string | null; total: number; currency: string; token: string };
export type PortalOverview = {
  company: PortalCompany;
  calendars: PortalCalendar[];
  ads: { id: string; name: string }[];
  websites: PortalProject[];
  invoices: PortalInvoice[];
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
async function calendarToken(projectId: string) {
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
      .select("id, name, calendar_name, service, status, brand_color")
      .eq("company_id", company.id)
      .in("status", ["active", "paused"])
      .order("created_at", { ascending: true }),
    supabaseAdmin
      .from("projects")
      .select("id, name, calendar_name, status, project_type, project_types, is_archived")
      .eq("company_id", company.id)
      .eq("is_archived", false),
  ]);

  const cal = (calendars ?? []) as { id: string; name: string; calendar_name: string | null; service: string | null; status: string; brand_color: string | null }[];
  const ids = (service: PortalService) => cal.filter((c) => (c.service ?? "social") === service).map((c) => c.id);
  const [socialWaiting, seoWaiting, emailWaiting] = await Promise.all([
    ids("social").length ? supabaseAdmin.from("social_posts").select("project_id").in("project_id", ids("social")).eq("workflow_status", "final_approval") : { data: [] },
    ids("seo").length ? supabaseAdmin.from("website_blogs").select("project_id").in("project_id", ids("seo")).eq("status", "client_approval") : { data: [] },
    ids("email").length ? supabaseAdmin.from("email_campaigns").select("project_id").in("project_id", ids("email")).eq("status", "client_approval") : { data: [] },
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

  const proj = ((projects ?? []) as { id: string; name: string; calendar_name: string | null; status: string | null; project_type: string | null; project_types: string[] | null }[]).filter(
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
        .select("invoice_number, invoice_type, status, issue_date, due_date, total, currency, share_token")
        .in("project_id", proj.map((p) => p.id))
        .neq("status", "draft")
        .neq("status", "cancelled")
        .order("issue_date", { ascending: false })
    : { data: [] };

  return {
    company,
    calendars: calendarList,
    ads,
    websites,
    invoices: ((invoices ?? []) as { invoice_number: string; invoice_type: string; status: string; issue_date: string | null; due_date: string | null; total: number | null; currency: string | null; share_token: string }[]).map((i) => ({
      number: i.invoice_number,
      type: i.invoice_type === "quote" ? "quote" : "invoice",
      status: i.status,
      issueDate: i.issue_date,
      dueDate: i.due_date,
      total: Number(i.total) || 0,
      currency: i.currency || "AED",
      token: i.share_token,
    })),
  };
}
