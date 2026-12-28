import { supabaseAdmin } from "@/lib/supabaseAdmin";

/** Server-only: notifications are tasks assigned to each recipient (they show in the bell and on Notifications). */

export type NotificationSource = "social_workflow" | "seo_workflow" | "email_workflow" | "client_feedback" | "brand_briefing" | "document" | "creative" | "invoice" | "expense" | "deal" | "meeting";

export type ClientService = "social" | "seo" | "email";

export async function notifyUsers(
  userIds: (string | null | undefined)[],
  notification: {
    name: string;
    content: string;
    source: NotificationSource;
    link?: string | null;
    createdByName?: string | null;
    imageUrl?: string | null;
    priority?: "low" | "medium" | "high";
  },
  options: { exclude?: string | null } = {},
) {
  const ids = [...new Set(userIds.filter((id): id is string => Boolean(id) && id !== options.exclude))];
  if (!ids.length) return 0;
  const { data: users } = await supabaseAdmin.from("users").select("id, full_name").in("id", ids);
  const names = new Map((users ?? []).map((user) => [user.id as string, (user.full_name as string | null) ?? null]));
  const today = new Date().toISOString().slice(0, 10);
  const { error } = await supabaseAdmin.from("tasks").insert(
    ids.map((id) => ({
      assigned_user_id: id,
      assigned_user_name: names.get(id) ?? null,
      name: notification.name,
      content: notification.content,
      status: "not_started",
      priority: notification.priority ?? "medium",
      type: "todo",
      source: notification.source,
      created_by_name: notification.createdByName ?? null,
      activity_date: today,
      link: notification.link ?? null,
      image_url: notification.imageUrl ?? null,
    })),
  );
  if (error) {
    console.error("[notify] could not create notifications:", error.message);
    return 0;
  }
  return ids.length;
}

/** The team member columns on a client (social_projects). */
export async function clientTeam(clientId: string) {
  const { data } = await supabaseAdmin
    .from("social_projects")
    .select("id, name, service, content_approver_ids, client_approver_ids, social_media_specialist_ids, website_blogs_specialist_ids, email_whatsapp_specialist_ids, company:companies(name)")
    .eq("id", clientId)
    .maybeSingle();
  if (!data) return null;
  const company = Array.isArray(data.company) ? data.company[0] : data.company;
  const service = (data.service as ClientService | null) ?? "social";
  const owners =
    service === "seo"
      ? (data.website_blogs_specialist_ids as string[] | null)
      : service === "email"
        ? (data.email_whatsapp_specialist_ids as string[] | null)
        : (data.social_media_specialist_ids as string[] | null);
  return {
    id: data.id as string,
    name: ((company as { name?: string } | null)?.name || (data.name as string)) ?? "Client",
    service,
    approvers: (data.content_approver_ids as string[] | null) ?? [],
    clientApprovers: (data.client_approver_ids as string[] | null) ?? [],
    owners: owners ?? [],
  };
}

export const SERVICE_PATH: Record<ClientService, string> = { social: "/social-media", seo: "/seo", email: "/email-whatsapp" };
export const SERVICE_LABEL: Record<ClientService, string> = { social: "Social Media", seo: "SEO & GEO", email: "Email & WhatsApp" };
