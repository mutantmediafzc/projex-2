import type { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export type AppRole = "staff" | "admin" | "super_admin";

const RANK: Record<AppRole, number> = { staff: 0, admin: 1, super_admin: 2 };

function normalise(value: unknown): AppRole {
  const role = String(value || "").toLowerCase();
  return role === "super_admin" || role === "admin" ? role : "staff";
}

/** Server-only: the signed-in caller (Bearer token) and their role, taking the higher of the profile and sign-in records. */
export async function callerWithRole(request: Request | NextRequest) {
  const header = request.headers.get("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return null;
  const { data } = await supabaseAdmin.auth.getUser(token);
  if (!data.user) return null;
  const { data: row } = await supabaseAdmin.from("users").select("role").eq("id", data.user.id).maybeSingle();
  const metaRole = normalise(data.user.user_metadata?.role);
  const dbRole = normalise(row?.role);
  return { id: data.user.id, role: RANK[dbRole] > RANK[metaRole] ? dbRole : metaRole };
}

/**
 * Who may give which role: Admins can make someone Staff or Admin; only Super Admins can make
 * (or change) a Super Admin. Returns an error message, or null when allowed.
 */
export function roleChangeError(callerRole: AppRole, newRole: string, currentTargetRole?: string | null) {
  if (!["staff", "admin", "super_admin"].includes(newRole)) return "Unknown role.";
  if (callerRole === "staff") return "Only Admins can change roles.";
  if (callerRole !== "super_admin" && (newRole === "super_admin" || normalise(currentTargetRole) === "super_admin")) {
    return "Only a Super Admin can make or change a Super Admin.";
  }
  return null;
}
