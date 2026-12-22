import type { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isLeaveAdmin } from "@/lib/leaveAdminAccess";
import { getNotificationSetting } from "@/lib/notificationSettingsServer";

/** Signed-in user from the Bearer token. */
export async function getEquipmentUser(request: NextRequest) {
  const authorization = request.headers.get("authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : null;
  if (!token) return null;
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  return error ? null : data.user;
}

/** Admins and Super Admins see and manage all equipment. */
export async function isEquipmentAdmin(user: Parameters<typeof isLeaveAdmin>[1]) {
  return isLeaveAdmin(supabaseAdmin, user);
}

export async function createEquipmentNotifications(
  recipients: Array<{ id: string; full_name: string | null }>,
  notification: { name: string; content: string; createdById: string; createdByName: string | null },
) {
  if (recipients.length === 0) return;
  const { error } = await supabaseAdmin.from("tasks").insert(recipients.map((recipient) => ({
    name: notification.name,
    content: notification.content,
    status: "not_started",
    priority: "medium",
    type: "other",
    activity_date: new Date().toISOString(),
    assigned_user_id: recipient.id,
    assigned_user_name: recipient.full_name,
    created_by_user_id: notification.createdById,
    created_by_name: notification.createdByName,
    source: "equipment",
  })));
  // A notification failure must not undo the request.
  if (error) console.error("Failed to create equipment notifications:", error.message);
}

/** Settings > Notification settings > Technology > Equipment request issued or rejected (the person who asked by default). */
export async function notifyEquipmentDecision(requesterId: string, decision: { name: string; detail: string; reviewerId: string }) {
  const setting = await getNotificationSetting("equipment.decision");
  if (!setting.enabled) return;
  const ids = new Set<string>(setting.user_ids);
  if (setting.audiences.includes("requester")) ids.add(requesterId);
  if (!ids.size) return;
  const [{ data: people }, { data: reviewer }, { data: requester }] = await Promise.all([
    supabaseAdmin.from("users").select("id, full_name, is_active").in("id", Array.from(ids)),
    supabaseAdmin.from("users").select("full_name").eq("id", decision.reviewerId).maybeSingle(),
    supabaseAdmin.from("users").select("full_name").eq("id", requesterId).maybeSingle(),
  ]);
  const active = (people ?? []).filter((person) => person.is_active !== false);
  const from = { createdById: decision.reviewerId, createdByName: (reviewer?.full_name as string | null) ?? "Equipment" };
  const own = active.filter((person) => person.id === requesterId);
  const others = active.filter((person) => person.id !== requesterId);
  await createEquipmentNotifications(own.map((p) => ({ id: p.id as string, full_name: p.full_name as string | null })), { name: decision.name, content: `Your ${decision.detail}`, ...from });
  await createEquipmentNotifications(others.map((p) => ({ id: p.id as string, full_name: p.full_name as string | null })), { name: decision.name, content: `${(requester?.full_name as string | null) ?? "A team member"}'s ${decision.detail}`, ...from });
}
