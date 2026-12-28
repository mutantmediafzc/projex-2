"use client";

import { useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import { accessMap, linkAllowed, linkForPath, type AccessMap, type AccessRow } from "@/lib/accessMatrix";
import type { NavLink } from "@/lib/navConfig";
import type { AppRole } from "@/lib/userRoleAccess";

// One load per session, shared by the sidebar and page guards; the Access tab refreshes it after a change.
let cache: Promise<AccessRow[]> | null = null;
const listeners = new Set<() => void>();

function loadRows() {
  cache ??= Promise.resolve(supabaseClient.from("role_access").select("page, role, allowed")).then(({ data }) => (data ?? []) as AccessRow[]);
  return cache;
}

/** Called by the Access tab after saving, so every open page picks up the new rules. */
export function refreshAccess() {
  cache = null;
  listeners.forEach((listener) => listener());
}

/** The signed-in person's role and what the Access tab allows for it. */
export function useAccess() {
  const { role: legacyRole, isSuperAdmin, isOwner, hasExpenseAccess, loading: roleLoading } = useUserRole();
  const [map, setMap] = useState<AccessMap | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const listener = () => setVersion((v) => v + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    void loadRows().then((rows) => {
      if (alive) setMap(accessMap(rows));
    });
    return () => {
      alive = false;
    };
  }, [version]);

  const role: AppRole = isOwner ? "owner" : isSuperAdmin ? "super_admin" : legacyRole === "admin" ? "admin" : "staff";
  const loading = roleLoading || map === null;
  const canOpen = (link: NavLink) => (map ? linkAllowed(link, role, map) : false);
  /** null when the path isn't a sidebar page (other rules apply there). */
  const canOpenPath = (pathname: string) => {
    const link = linkForPath(pathname);
    return link ? canOpen(link) : null;
  };
  return { role, loading, canOpen, canOpenPath, hasExpenseAccess };
}
