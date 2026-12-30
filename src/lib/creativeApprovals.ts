import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getNotificationSetting, onlyActive } from "@/lib/notificationSettingsServer";
import { approverRole, creativeTypeMeta, type CreativeType } from "@/lib/creatives";

/**
 * Creative request approvals (server side).
 * Approvers come from the request's project team in Team Management: Content Creation for Performance Marketing,
 * the Creative Team Lead for Branding, Website Assets and App Assets. "Traffic" is the project's Production & Traffic
 * Coordination people plus the people in Settings > Notification settings > Creative requests (Raven by default).
 */

export type RequestRow = {
  id: string;
  title: string;
  status: string;
  company_id: string;
  project_id: string;
  created_by: string | null;
  owner_id: string | null;
  request_type?: string | null;
  company: { name?: string } | { name?: string }[] | null;
};

export const requestTable = (kind: "ad" | "branding") => (kind === "ad" ? "ad_creatives" : "branding_requests");

export async function loadRequest(kind: "ad" | "branding", id: string) {
  const { data } = await supabaseAdmin
    .from(requestTable(kind))
    .select(`id, title, status, company_id, project_id, created_by, owner_id${kind === "branding" ? ", request_type" : ""}, company:companies(name)`)
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const row = data as unknown as RequestRow;
  const company = Array.isArray(row.company) ? row.company[0] : row.company;
  const type: CreativeType = kind === "ad" ? "performance_marketing" : ((row.request_type as CreativeType | null) ?? "branding");
  return { row, type, client: company?.name ?? "the client", noun: creativeTypeMeta(type).noun };
}

async function projectTeam(projectId: string) {
  const { data } = await supabaseAdmin.from("projects").select("team").eq("id", projectId).maybeSingle();
  return ((data?.team as Record<string, string[] | undefined> | null) ?? {}) as Record<string, string[] | undefined>;
}

/** The people who approve or reject a request of this type on this project. */
export async function approversFor(projectId: string, type: CreativeType) {
  const team = await projectTeam(projectId);
  return onlyActive(team[approverRole(type)] ?? []);
}

/** The project's Creative people: who is assigned by default when a request is approved. */
export async function defaultCreatives(projectId: string) {
  const team = await projectTeam(projectId);
  return onlyActive(team.creative_ids ?? []);
}

/** Traffic: the project's Production & Traffic Coordination people and the Creative requests notification people. */
export async function trafficFor(projectId: string) {
  const [team, setting] = await Promise.all([projectTeam(projectId), getNotificationSetting("creative.request")]);
  const ids = [...(team.production_traffic_coordinator_ids ?? []), ...(setting.enabled ? setting.user_ids : [])];
  return onlyActive([...new Set(ids)]);
}

export async function isSuperAdmin(userId: string) {
  const { data } = await supabaseAdmin.from("users").select("role").eq("id", userId).maybeSingle();
  return data?.role === "super_admin" || data?.role === "owner";
}
