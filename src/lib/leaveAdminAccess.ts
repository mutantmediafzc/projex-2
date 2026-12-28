import type { SupabaseClient, User } from "@supabase/supabase-js";

/** Holiday Tracker management (approvals, employee leaves, settings, lieu days): Admins and Super Admins. */
export async function isLeaveAdmin(supabaseAdmin: SupabaseClient, user: Pick<User, "id" | "user_metadata"> | null | undefined) {
  if (!user) return false;
  const metaRole = String(user.user_metadata?.role || "").toLowerCase();
  if (metaRole === "admin" || metaRole === "super_admin" || metaRole === "owner") return true;
  const { data } = await supabaseAdmin.from("users").select("role").eq("id", user.id).maybeSingle();
  const role = String(data?.role || "").toLowerCase();
  return role === "admin" || role === "super_admin" || role === "owner";
}
