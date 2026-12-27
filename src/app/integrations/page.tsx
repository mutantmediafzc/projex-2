"use client";

import Integrations from "./Integrations";
import { useUserRole } from "@/app/profile/hooks/useUserRole";

/** Company Settings > Integrations: company-wide connections, Super Admins only. */
export default function IntegrationsPage() {
  const { isSuperAdmin, loading } = useUserRole();
  if (loading) return <div className="h-32 animate-pulse rounded-2xl bg-slate-100" />;
  if (!isSuperAdmin) return <p className="text-sm text-slate-500">Only Super Admins can manage integrations.</p>;
  return <Integrations />;
}
