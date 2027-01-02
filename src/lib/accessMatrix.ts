import { NAV_GROUPS, isNavLinkActive, type NavLink } from "@/lib/navConfig";
import type { AppRole } from "@/lib/roles";

/**
 * User Management > Access: which roles can open each page in the sidebar.
 * Stored in public.role_access (page href x role); a page with no saved row uses its default below,
 * taken from the sidebar's own rules. Owners always have every page.
 */
export type EditableRole = Exclude<AppRole, "owner">;
export const EDITABLE_ROLES: EditableRole[] = ["staff", "admin", "super_admin"];

export type AccessRow = { page: string; role: string; allowed: boolean };

/** Pages that are always open to everyone signed in (you can't lock yourself out of these). */
const ALWAYS_OPEN = new Set(["/", "/dashboard", "/profile", "/settings"]);

export function defaultAllowed(link: NavLink, role: AppRole) {
  if (role === "owner" || ALWAYS_OPEN.has(link.href)) return true;
  if (link.ownerOnly) return false;
  if (link.superAdminOnly) return role === "super_admin";
  if (link.adminOnly) return role === "admin" || role === "super_admin";
  return true;
}

export function isLockedPage(href: string) {
  return ALWAYS_OPEN.has(href);
}

export type AccessMap = Map<string, boolean>; // `${href}|${role}` -> allowed

export function accessMap(rows: AccessRow[]): AccessMap {
  return new Map(rows.map((row) => [`${row.page}|${row.role}`, row.allowed]));
}

export function linkAllowed(link: NavLink, role: AppRole, map: AccessMap) {
  if (role === "owner" || ALWAYS_OPEN.has(link.href)) return true;
  return map.get(`${link.href}|${role}`) ?? defaultAllowed(link, role);
}

/** The sidebar page a path belongs to (the most specific match), if any. */
export function linkForPath(pathname: string): NavLink | null {
  let best: NavLink | null = null;
  for (const group of NAV_GROUPS) {
    for (const link of group.items) {
      const matches = link.exact ? pathname === link.href : isNavLinkActive(link, pathname);
      if (matches && (!best || link.href.length > best.href.length)) best = link;
    }
  }
  return best;
}
