import type { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * Cream roles, lowest to highest:
 *   staff        everyday access
 *   admin        plus CRM, finance and team pages
 *   super_admin  everything except salaries (Revenue Tracker)
 *   owner        everything (Jeano, Shenna, Carlo)
 * Pages per role can be narrowed or widened in User Management > Access.
 */
export type AppRole = "staff" | "admin" | "super_admin" | "owner";

export const ROLE_RANK: Record<AppRole, number> = { staff: 0, admin: 1, super_admin: 2, owner: 3 };
export const ROLE_LABEL: Record<AppRole, string> = { staff: "Staff", admin: "Admin", super_admin: "Super Admin", owner: "Owner" };

export function normaliseRole(value: unknown): AppRole {
  const role = String(value || "").toLowerCase();
  if (role === "owner" || role === "super_admin" || role === "admin") return role;
  if (role === "expense" || role === "hr") return "admin";
  return "staff";
}

/** Super Admin or Owner: the old "super admin" powers (settings, integrations, approvals on the client's behalf...). */
export function isSuperRole(value: unknown) {
  const role = normaliseRole(value);
  return role === "super_admin" || role === "owner";
}

/** Admin, Super Admin or Owner. */
export function isAdminRole(value: unknown) {
  return ROLE_RANK[normaliseRole(value)] >= ROLE_RANK.admin;
}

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

/**
 * Who may give which role: Admins can make someone Staff or Admin; Super Admins can also make Super Admins;
 * only Owners can make, change or remove an Owner. Returns an error message, or null when allowed.
 */
export function roleChangeError(callerRole: AppRole, newRole: string, currentTargetRole?: string | null) {
  if (!["staff", "admin", "super_admin", "owner"].includes(newRole)) return "Unknown role.";
  if (callerRole === "staff") return "Only Admins can change roles.";
  const current = normaliseRole(currentTargetRole);
  if ((newRole === "owner" || current === "owner") && callerRole !== "owner") return "Only an Owner can make or change an Owner.";
  if ((newRole === "super_admin" || current === "super_admin") && ROLE_RANK[callerRole] < ROLE_RANK.super_admin) {
    return "Only a Super Admin or Owner can make or change a Super Admin.";
  }
  return null;
}

/** Whether the caller may change this person's sign-in details (email, password): never someone above them. */
export function canManagePerson(callerRole: AppRole, targetRole: AppRole) {
  if (callerRole === "staff") return false;
  if (targetRole === "owner") return callerRole === "owner";
  return ROLE_RANK[callerRole] >= ROLE_RANK[targetRole];
}
