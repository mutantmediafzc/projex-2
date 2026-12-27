import type { NextRequest } from "next/server";
import { creamUser } from "@/lib/social/auth";
import { resolveAccess } from "@/lib/claudeTools";

/** The signed-in Cream user if they are a Super Admin, else null. */
export async function superAdminUser(request: NextRequest) {
  const user = await creamUser(request);
  if (!user) return null;
  const access = await resolveAccess(user);
  return access.isSuperAdmin ? user : null;
}
