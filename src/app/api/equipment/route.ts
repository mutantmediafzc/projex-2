import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { EQUIPMENT_NOUNS, isEquipmentType } from "@/lib/equipment";
import { getEquipmentUser, isEquipmentAdmin, notifyEquipmentDecision } from "@/lib/equipmentServer";

const ITEM_SELECT = "*, user:users!equipment_items_user_id_fkey(id, full_name)";

function text(value: unknown, max = 200) {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
}

function date(value: unknown) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

/** GET: your equipment, or everyone's with ?scope=all (Admins and Super Admins). */
export async function GET(request: NextRequest) {
  const user = await getEquipmentUser(request);
  if (!user) return NextResponse.json({ error: "You must be signed in." }, { status: 401 });

  const isAdmin = await isEquipmentAdmin(user);
  const all = request.nextUrl.searchParams.get("scope") === "all";
  if (all && !isAdmin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });

  let query = supabaseAdmin.from("equipment_items").select(ITEM_SELECT).order("issued_on", { ascending: false, nullsFirst: false });
  if (!all) query = query.eq("user_id", user.id);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ items: data ?? [], isAdmin });
}

/** POST: issue equipment to someone (Admins and Super Admins). With requestId, it also closes that request. */
export async function POST(request: NextRequest) {
  const user = await getEquipmentUser(request);
  if (!user) return NextResponse.json({ error: "You must be signed in." }, { status: 401 });
  if (!(await isEquipmentAdmin(user))) return NextResponse.json({ error: "Admin access required." }, { status: 403 });

  const body = await request.json().catch(() => ({}));
  const name = text(body.name);
  if (!isEquipmentType(body.itemType)) return NextResponse.json({ error: "Choose laptop, mobile or SIM card." }, { status: 400 });
  if (!name) return NextResponse.json({ error: "Add the make and model." }, { status: 400 });
  if (typeof body.userId !== "string" || !body.userId) return NextResponse.json({ error: "Choose who it is issued to." }, { status: 400 });

  const { data, error } = await supabaseAdmin
    .from("equipment_items")
    .insert({
      item_type: body.itemType,
      name,
      serial_number: text(body.serialNumber),
      phone_number: text(body.phoneNumber, 40),
      user_id: body.userId,
      issued_on: date(body.issuedOn) ?? new Date().toISOString().slice(0, 10),
      notes: text(body.notes, 500),
      request_id: typeof body.requestId === "string" ? body.requestId : null,
      created_by: user.id,
    })
    .select(ITEM_SELECT)
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Issued from a request: close it and tell the person who asked.
  if (typeof body.requestId === "string" && body.requestId) {
    const { data: closed } = await supabaseAdmin
      .from("equipment_requests")
      .update({ status: "issued", reviewed_by: user.id, reviewed_at: new Date().toISOString() })
      .eq("id", body.requestId)
      .eq("status", "pending")
      .select("user_id, item_type")
      .maybeSingle();
    if (closed) {
      await notifyEquipmentDecision(closed.user_id as string, {
        name: "Equipment request issued",
        detail: `${EQUIPMENT_NOUNS[closed.item_type as keyof typeof EQUIPMENT_NOUNS]} request was approved: ${name} has been issued.`,
        reviewerId: user.id,
      });
    }
  }

  return NextResponse.json({ item: data }, { status: 201 });
}

/** PATCH: edit an item, or { action: "return" } to mark it returned (Admins and Super Admins). */
export async function PATCH(request: NextRequest) {
  const user = await getEquipmentUser(request);
  if (!user) return NextResponse.json({ error: "You must be signed in." }, { status: 401 });
  if (!(await isEquipmentAdmin(user))) return NextResponse.json({ error: "Admin access required." }, { status: 403 });

  const body = await request.json().catch(() => ({}));
  if (typeof body.id !== "string") return NextResponse.json({ error: "Missing item." }, { status: 400 });

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.action === "return") {
    update.status = "returned";
    update.returned_on = date(body.returnedOn) ?? new Date().toISOString().slice(0, 10);
  } else if (body.action === "reissue") {
    update.status = "issued";
    update.returned_on = null;
  } else {
    if (body.itemType !== undefined) {
      if (!isEquipmentType(body.itemType)) return NextResponse.json({ error: "Choose laptop, mobile or SIM card." }, { status: 400 });
      update.item_type = body.itemType;
    }
    if (body.name !== undefined) {
      const name = text(body.name);
      if (!name) return NextResponse.json({ error: "Add the make and model." }, { status: 400 });
      update.name = name;
    }
    if (body.serialNumber !== undefined) update.serial_number = text(body.serialNumber);
    if (body.phoneNumber !== undefined) update.phone_number = text(body.phoneNumber, 40);
    if (body.userId !== undefined) update.user_id = body.userId || null;
    if (body.issuedOn !== undefined) update.issued_on = date(body.issuedOn);
    if (body.notes !== undefined) update.notes = text(body.notes, 500);
  }

  const { data, error } = await supabaseAdmin.from("equipment_items").update(update).eq("id", body.id).select(ITEM_SELECT).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ item: data });
}

/** DELETE ?id=: remove an item entered by mistake (Admins and Super Admins). */
export async function DELETE(request: NextRequest) {
  const user = await getEquipmentUser(request);
  if (!user) return NextResponse.json({ error: "You must be signed in." }, { status: 401 });
  if (!(await isEquipmentAdmin(user))) return NextResponse.json({ error: "Admin access required." }, { status: 403 });

  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing item." }, { status: 400 });
  const { error } = await supabaseAdmin.from("equipment_items").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deleted: true });
}
