import { isSuperRole } from "@/lib/userRoleAccess";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { dueAt } from "@/lib/social/publisher";

/**
 * Server-only: approval of social posts for publishing.
 *
 * A post publishes automatically only once it is approved: by the client on the shared calendar, or internally by
 * a Super Admin in Cream. If its date and time have already passed when it is approved, it is moved to 5 minutes
 * after the approval so it still goes out (and the team has a moment to stop it).
 */

const pad = (n: number) => String(n).padStart(2, "0");

/** Dubai date (YYYY-MM-DD) and time (HH:MM) `minutes` from now. Dubai is UTC+4 all year. */
export function dubaiIn(minutes: number) {
  const d = new Date(Date.now() + minutes * 60_000 + 4 * 3_600_000);
  return { date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` };
}

/** If the post's date and time have passed, move it to 5 minutes from now. Returns the new slot, or null. */
export async function rescheduleIfPast(postId: string) {
  const { data: post } = await supabaseAdmin.from("social_posts").select("scheduled_date, scheduled_time").eq("id", postId).maybeSingle();
  if (!post) return null;
  const due = dueAt(post as { scheduled_date: string | null; scheduled_time: string | null });
  if (due && due.getTime() > Date.now()) return null;
  const slot = dubaiIn(5);
  await supabaseAdmin.from("social_posts").update({ scheduled_date: slot.date, scheduled_time: slot.time }).eq("id", postId);
  return slot;
}

/** The posts among `ids` that have been approved (client approval on the shared calendar, or a Super Admin in Cream). */
export async function approvedPostIds(ids: string[]) {
  if (!ids.length) return new Set<string>();
  const [client, internal] = await Promise.all([
    supabaseAdmin.from("social_content_feedback").select("post_id").in("post_id", ids).eq("action", "approved"),
    supabaseAdmin.from("social_post_history").select("post_id").in("post_id", ids).eq("event", "approved_internally"),
  ]);
  return new Set([...(client.data ?? []), ...(internal.data ?? [])].map((r) => r.post_id as string));
}

/**
 * Whether this Cream user may approve on the client's behalf for this client: a Super Admin who is assigned to the
 * client's Client Approval role (Team Management). With nobody assigned, only the client can approve.
 */
export async function clientApprover(userId: string, projectId: string) {
  const [{ data: me }, { data: client }] = await Promise.all([
    supabaseAdmin.from("users").select("full_name, email, role").eq("id", userId).maybeSingle(),
    supabaseAdmin.from("social_projects").select("client_approver_ids").eq("id", projectId).maybeSingle(),
  ]);
  const name = (me?.full_name as string | null) || (me?.email as string | null) || "A team member";
  const inRole = ((client?.client_approver_ids as string[] | null) ?? []).includes(userId);
  return { allowed: inRole && isSuperRole(me?.role), name, viaRole: inRole };
}
