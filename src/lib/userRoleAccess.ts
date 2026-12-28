import type { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export * from "@/lib/roles";
import { normaliseRole, ROLE_RANK, type AppRole } from "@/lib/roles";

/** Server-only: the signed-in caller (Bearer token) and their role, taking the higher of the profile and sign-in records. */
export async function callerWithRole(request: Request | NextRequest) {
  const header = request.headers.get("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return null;
  const { data } = await supabaseAdmin.auth.getUser(token);
  if (!data.user) return null;
  const { data: row } = await supabaseAdmin.from("users").select("role").eq("id", data.user.id).maybeSingle();
  const metaRole = normaliseRole(data.user.user_metadata?.role);
  const dbRole = normaliseRole(row?.role);
  return { id: data.user.id, role: ROLE_RANK[dbRole] > ROLE_RANK[metaRole] ? dbRole : metaRole };
}

/** A person's current role (higher of the profile and sign-in records). */
export async function roleOf(userId: string): Promise<AppRole> {
  const [{ data: row }, { data: auth }] = await Promise.all([
    supabaseAdmin.from("users").select("role").eq("id", userId).maybeSingle(),
    supabaseAdmin.auth.admin.getUserById(userId),
  ]);
  const dbRole = normaliseRole(row?.role);
  const metaRole = normaliseRole(auth.user?.user_metadata?.role);
  return ROLE_RANK[dbRole] > ROLE_RANK[metaRole] ? dbRole : metaRole;
}

