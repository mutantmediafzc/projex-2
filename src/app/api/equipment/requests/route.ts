import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { EQUIPMENT_NOUNS, isEquipmentType } from "@/lib/equipment";
import { createEquipmentNotifications, getEquipmentUser, isEquipmentAdmin, notifyEquipmentDecision } from "@/lib/equipmentServer";
import { getNotificationSetting, onlyActive } from "@/lib/notificationSettingsServer";

const REQUEST_SELECT = "*, user:users!equipment_requests_user_id_fkey(id, full_name)";

/** GET: your requests, or everyone's with ?scope=all (Admins and Super Admins). */
export async function GET(request: NextRequest) {
  const user = await getEquipmentUser(request);
  if (!user) return NextResponse.json({ error: "You must be signed in." }, { status: 401 });

  const all = request.nextUrl.searchParams.get("scope") === "all";
  if (all && !(await isEquipmentAdmin(user))) return NextResponse.json({ error: "Admin access required." }, { status: 403 });

  let query = supabaseAdmin.from("equipment_requests").select(REQUEST_SELECT).order("created_at", { ascending: false });
  if (!all) query = query.eq("user_id", user.id);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ requests: data ?? [] });
}

/** POST: ask for a laptop, mobile or SIM card. Notifies Settings > Notification settings > Technology > New equipment request (Majd by default). */
export async function POST(request: NextRequest) {
  const user = await getEquipmentUser(request);
  if (!user) return NextResponse.json({ error: "You must be signed in." }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  if (!isEquipmentType(body.itemType)) return NextResponse.json({ error: "Choose laptop, mobile or SIM card." }, { status: 400 });
  const reason = typeof body.reason === "string" && body.reason.trim() ? body.reason.trim().slice(0, 500) : null;
  if (!reason) return NextResponse.json({ error: "Tell us what you need it for." }, { status: 400 });

  const { data, error } = await supabaseAdmin
    .from("equipment_requests")
    .insert({ user_id: user.id, item_type: body.itemType, reason })
    .select(REQUEST_SELECT)
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const setting = await getNotificationSetting("equipment.request");
  const recipientIds = setting.enabled ? await onlyActive(setting.user_ids) : [];
  if (recipientIds.length) {
    const [{ data: people }, { data: requester }] = await Promise.all([
      supabaseAdmin.from("users").select("id, full_name").in("id", recipientIds),
      supabaseAdmin.from("users").select("full_name").eq("id", user.id).maybeSingle(),
    ]);
    const requesterName = (requester?.full_name as string | null) || user.email || "A team member";
    await createEquipmentNotifications((people ?? []) as { id: string; full_name: string | null }[], {
      name: "New equipment request",
      content: `${requesterName} requested a ${EQUIPMENT_NOUNS[body.itemType as keyof typeof EQUIPMENT_NOUNS]}: ${reason}`,
      createdById: user.id,
      createdByName: requesterName,
    });
  }

  return NextResponse.json({ request: data }, { status: 201 });
}

/** PATCH: reject a pending request with a reason (Admins and Super Admins). Issuing happens by adding the item with its requestId. */
export async function PATCH(request: NextRequest) {
  const user = await getEquipmentUser(request);
  if (!user) return NextResponse.json({ error: "You must be signed in." }, { status: 401 });
  if (!(await isEquipmentAdmin(user))) return NextResponse.json({ error: "Admin access required." }, { status: 403 });

  const body = await request.json().catch(() => ({}));
  const reviewNotes = typeof body.reviewNotes === "string" ? body.reviewNotes.trim().slice(0, 500) : "";
  if (typeof body.id !== "string") return NextResponse.json({ error: "Missing request." }, { status: 400 });
  if (body.status !== "rejected") return NextResponse.json({ error: "Requests are issued by adding the equipment." }, { status: 400 });
  if (!reviewNotes) return NextResponse.json({ error: "A reason is required when rejecting." }, { status: 400 });

  const { data, error } = await supabaseAdmin
    .from("equipment_requests")
    .update({ status: "rejected", review_notes: reviewNotes, reviewed_by: user.id, reviewed_at: new Date().toISOString() })
    .eq("id", body.id)
    .eq("status", "pending")
    .select(REQUEST_SELECT)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Only pending requests can be rejected." }, { status: 400 });

  await notifyEquipmentDecision(data.user_id as string, {
    name: "Equipment request rejected",
    detail: `${EQUIPMENT_NOUNS[data.item_type as keyof typeof EQUIPMENT_NOUNS]} request was rejected. Reason: ${reviewNotes}`,
    reviewerId: user.id,
  });

  return NextResponse.json({ request: data });
}
