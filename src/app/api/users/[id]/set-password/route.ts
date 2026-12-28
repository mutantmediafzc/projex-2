import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { callerWithRole } from "@/lib/userRoleAccess";

/** An Admin sets a team member's password (Team > Edit team member). Only a Super Admin can set a Super Admin's. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const caller = await callerWithRole(request);
  if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (caller.role === "staff") return NextResponse.json({ error: "Only Admins can set passwords." }, { status: 403 });
  if (caller.id === id) return NextResponse.json({ error: "Change your own password from your profile." }, { status: 400 });

  const body = (await request.json().catch(() => ({}))) as { password?: unknown };
  const password = typeof body.password === "string" ? body.password : "";
  if (password.length < 8) return NextResponse.json({ error: "Use at least 8 characters." }, { status: 400 });

  const [{ data: target }, { data: targetAuth }] = await Promise.all([
    supabaseAdmin.from("users").select("role").eq("id", id).maybeSingle(),
    supabaseAdmin.auth.admin.getUserById(id),
  ]);
  if (!targetAuth.user) return NextResponse.json({ error: "User not found" }, { status: 404 });
  const targetIsSuper = target?.role === "super_admin" || targetAuth.user.user_metadata?.role === "super_admin";
  if (targetIsSuper && caller.role !== "super_admin") return NextResponse.json({ error: "Only a Super Admin can set a Super Admin's password." }, { status: 403 });

  const { error } = await supabaseAdmin.auth.admin.updateUserById(id, { password });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ success: true });
}
