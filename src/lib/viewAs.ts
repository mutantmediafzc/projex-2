"use client";

import { useSyncExternalStore } from "react";
import { normaliseRole, type AppRole } from "@/lib/roles";

/**
 * "View as": an Owner previews Cream with another person's role, to see the pages and features
 * that person gets (User Management > Access decides those per role).
 *
 * It is a preview of access, not a sign-in as them: the Owner stays signed in as themselves, so
 * anything saved is saved as the Owner, and lists filtered to "my" items still show the Owner's.
 * Kept per browser tab (sessionStorage) and only honoured while the real signed-in person is an Owner.
 */

export type ViewAs = { id: string; name: string; role: AppRole; expenseAccess: boolean };

const KEY = "cream-view-as";
const listeners = new Set<() => void>();
let cached: { raw: string | null; value: ViewAs | null } = { raw: null, value: null };

function read(): ViewAs | null {
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
  if (raw === cached.raw) return cached.value;
  let value: ViewAs | null = null;
  try {
    const parsed = raw ? (JSON.parse(raw) as Partial<ViewAs>) : null;
    if (parsed?.id && parsed.name) value = { id: parsed.id, name: parsed.name, role: normaliseRole(parsed.role), expenseAccess: Boolean(parsed.expenseAccess) };
  } catch {
    value = null;
  }
  cached = { raw, value };
  return value;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The person being previewed in this tab, or null. Only meaningful for Owners (see useUserRole). */
export function useViewAs(): ViewAs | null {
  return useSyncExternalStore(subscribe, read, () => null);
}

/** Starts previewing as someone. Every screen re-renders with their access straight away. */
export function startViewAs(person: { id: string; name: string; role: string | null; expenseAccess?: boolean }) {
  try {
    window.sessionStorage.setItem(
      KEY,
      JSON.stringify({ id: person.id, name: person.name, role: normaliseRole(person.role), expenseAccess: Boolean(person.expenseAccess) || person.role === "expense" }),
    );
  } catch {
    return;
  }
  listeners.forEach((listener) => listener());
}

export function stopViewAs() {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing stored.
  }
  listeners.forEach((listener) => listener());
}

/** For screens that read the role straight from the users table: the previewed role when an Owner is previewing. */
export function previewedRole(realRole: string | null | undefined): string | null | undefined {
  if (typeof window === "undefined" || normaliseRole(realRole) !== "owner") return realRole;
  return read()?.role ?? realRole;
}
