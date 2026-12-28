import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { callerWithRole, isSuperRole } from "@/lib/userRoleAccess";
import { EDITABLE_ROLES, isLockedPage } from "@/lib/accessMatrix";
import { NAV_GROUPS } from "@/lib/navConfig";

const PAGES = new Set(NAV_GROUPS.flatMap((group) => group.items.map((item) => item.href)));

/**
 * User Management > Access: PUT { page, role, allowed }.
 * Super Admins and Owners can change Staff and Admin; only Owners can change what Super Admins can open
 * (so nobody widens their own access). Owners always have every page.
 */
export async function PUT(request: NextRequest) {
  const caller = await callerWithRole(request);
  if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (!isSuperRole(caller.role)) return NextResponse.json({ error: "Only Super Admins and Owners can change access." }, { status: 403 });

  const body = (await request.json().catch(() => ({}))) as { page?: unknown; role?: unknown; allowed?: unknown };
  const page = String(body.page ?? "");
  const role = String(body.role ?? "");
  if (!PAGES.has(page) || isLockedPage(page)) return NextResponse.json({ error: "That page can't be changed." }, { status: 400 });
  if (!(EDITABLE_ROLES as string[]).includes(role)) return NextResponse.json({ error: "Owners always have every page." }, { status: 400 });
  if (role === "super_admin" && caller.role !== "owner") return NextResponse.json({ error: "Only Owners can change what Super Admins can open." }, { status: 403 });

  const { error } = await supabaseAdmin
    .from("role_access")
    .upsert({ page, role, allowed: body.allowed === true, updated_by: caller.id, updated_at: new Date().toISOString() });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
