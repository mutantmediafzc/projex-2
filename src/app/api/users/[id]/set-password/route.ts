import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { callerWithRole, canManagePerson, roleOf } from "@/lib/userRoleAccess";

/** An Admin sets a team member's password (Team > Edit team member). Never for someone with a higher role; Owners only by Owners. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const caller = await callerWithRole(request);
  if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (caller.role === "staff") return NextResponse.json({ error: "Only Admins can set passwords." }, { status: 403 });
  if (caller.id === id) return NextResponse.json({ error: "Change your own password from your profile." }, { status: 400 });

  const body = (await request.json().catch(() => ({}))) as { password?: unknown };
  const password = typeof body.password === "string" ? body.password : "";
  if (password.length < 8) return NextResponse.json({ error: "Use at least 8 characters." }, { status: 400 });

  const { data: targetAuth } = await supabaseAdmin.auth.admin.getUserById(id);
  if (!targetAuth.user) return NextResponse.json({ error: "User not found" }, { status: 404 });
  if (!canManagePerson(caller.role, await roleOf(id))) return NextResponse.json({ error: "You can't set the password of someone with a higher role." }, { status: 403 });

  const { error } = await supabaseAdmin.auth.admin.updateUserById(id, { password });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ success: true });
}
